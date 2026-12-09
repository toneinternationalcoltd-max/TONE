import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_COMPANY_A_STATE, INITIAL_COMPANY_B_STATE } from '../data/multiCompanySeed';
import { DEFAULT_SYSTEM_SETTINGS } from './defaultSettings';
import {
  SUPABASE_IDEMPOTENT_SQL,
  areSettingsEquivalent,
  isStateMatchingCompany,
  mergeSystemSettings,
  normalizeCompanyState,
  pickFresherCompanyState,
  pickFresherSettings,
} from './stateSync';

test('isStateMatchingCompany blocks cross-company leakage during company switches', () => {
  assert.equal(isStateMatchingCompany(INITIAL_COMPANY_A_STATE, 'tone-intl'), true);
  assert.equal(isStateMatchingCompany(INITIAL_COMPANY_A_STATE, 'tone-2-intl'), false);
  assert.equal(isStateMatchingCompany(INITIAL_COMPANY_B_STATE, 'tone-2-intl'), true);
  assert.equal(isStateMatchingCompany(INITIAL_COMPANY_B_STATE, 'tone-intl'), false);
});

test('pickFresherCompanyState prefers newer updatedAt across databases and rejects mismatched companies', () => {
  const olderServer = normalizeCompanyState(
    { ...INITIAL_COMPANY_A_STATE, updatedAt: '2026-12-08T10:00:00.000Z' },
    'tone-intl'
  );
  const newerRemote = normalizeCompanyState(
    {
      ...INITIAL_COMPANY_A_STATE,
      updatedAt: '2026-12-08T10:05:00.000Z',
      expenses: [
        {
          id: 'exp-new',
          refNumber: 'EXP-0099',
          date: '2026-12-08',
          category: 'Transport',
          description: 'Truck dispatch',
          amount: 2500,
          paymentMethod: 'Cash',
          status: 'Paid',
        },
      ],
    },
    'tone-intl'
  );

  const picked = pickFresherCompanyState(olderServer, newerRemote, 'tone-intl');
  assert.equal(picked?.expenses.length, 1);
  assert.equal(picked?.expenses[0].refNumber, 'EXP-0099');

  // If remote carries wrong companyId, keep server copy
  const leakedRemote = { ...newerRemote, companyId: 'tone-2-intl' };
  const safePick = pickFresherCompanyState(olderServer, leakedRemote, 'tone-intl');
  assert.equal(safePick?.expenses.length, 0);
});

test('pickFresherSettings merges defaults cleanly and ignores timestamp-only diffs', () => {
  const s1 = mergeSystemSettings({
    general: { ...DEFAULT_SYSTEM_SETTINGS.general, systemTitle: 'T-ONE Custom' },
    updatedAt: '2026-12-08T08:00:00.000Z',
  });
  const s2 = mergeSystemSettings({
    general: { ...DEFAULT_SYSTEM_SETTINGS.general, systemTitle: 'T-ONE Custom' },
    updatedAt: '2026-12-08T09:00:00.000Z',
  });
  assert.equal(areSettingsEquivalent(s1, s2), true);

  const sNewer = mergeSystemSettings({
    general: {
      ...DEFAULT_SYSTEM_SETTINGS.general,
      systemTitle: 'T-ONE Latest Synced',
      marketingPersonnel: ['Officer Alpha', 'Officer Beta'],
    },
    appearance: { ...DEFAULT_SYSTEM_SETTINGS.appearance, themeMode: 'dark' },
    updatedAt: '2026-12-08T11:00:00.000Z',
  });

  const picked = pickFresherSettings(s1, sNewer);
  assert.equal(picked.general.systemTitle, 'T-ONE Latest Synced');
  assert.equal(picked.appearance.themeMode, 'dark');
  assert.deepEqual(picked.general.marketingPersonnel, ['Officer Alpha', 'Officer Beta']);
});

test('SUPABASE_IDEMPOTENT_SQL safely drops existing policy before creating it', () => {
  assert.match(SUPABASE_IDEMPOTENT_SQL, /CREATE TABLE IF NOT EXISTS public\.erp_workspaces/);
  assert.match(SUPABASE_IDEMPOTENT_SQL, /DROP POLICY IF EXISTS "Allow public access to erp_workspaces" ON public\.erp_workspaces;/);
  assert.match(SUPABASE_IDEMPOTENT_SQL, /NOTIFY pgrst, 'reload schema';/);
});
