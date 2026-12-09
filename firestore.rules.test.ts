import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesContent = fs.readFileSync(rulesPath, 'utf8');

test('firestore.rules enforces Eight Pillars and Dirty Dozen defenses', () => {
  assert.match(rulesContent, /rules_version = '2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /ToneInternationalcoltd@gmail\.com/);
  assert.match(rulesContent, /function isValidId\(id\)/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesContent, /keys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /existing\(\)\.status != 'Completed'/);
  assert.match(rulesContent, /get\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\)\.data\.ownerId == request\.auth\.uid/);
  assert.match(rulesContent, /function isValidUserSystemSettings\(data\)/);
  assert.match(rulesContent, /match \/userSettings\/\{userId\}/);
  // Must never allow blanket list reads
  assert.doesNotMatch(rulesContent, /allow (read|list): if isSignedIn\(\);/);
});
