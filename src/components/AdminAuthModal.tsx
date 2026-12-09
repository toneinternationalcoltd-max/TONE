import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { loginAdmin, setupAdminPassword } from '../services/adminApiService';

interface AdminAuthModalProps {
  open: boolean;
  needsSetup: boolean;
  managedByEnv: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, expiresAt: number) => void;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  needsSetup,
  managedByEnv,
  onClose,
  onAuthenticated,
}) => {
  const [username, setUsername] = useState('TONE');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const isSetupMode = needsSetup && !managedByEnv;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (isSetupMode) {
      if (password.trim().length < 6) {
        setError('Administrator password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setBusy(true);
      try {
        const res = await setupAdminPassword(password.trim());
        setPassword('');
        setConfirmPassword('');
        onAuthenticated(res.token, res.expiresAt);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to complete admin setup.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!username.trim()) {
      setError('Enter username (TONE).');
      return;
    }
    if (!password) {
      setError('Enter the administrator password to continue.');
      return;
    }

    setBusy(true);
    try {
      const res = await loginAdmin(username.trim(), password);
      setPassword('');
      onAuthenticated(res.token, res.expiresAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="liquid-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
    >
      <div className="liquid-glass-modal liquid-modal-enter w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/60 pb-4 dark:border-slate-700/60">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-sky-200 bg-sky-500/15 text-sky-700 dark:border-sky-400/30 dark:text-sky-300">
              {isSetupMode ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <div>
              <h2 id="admin-auth-title" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {isSetupMode ? 'Configure Administrator Password' : 'Administrator Authentication'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isSetupMode
                  ? 'First-run setup: create a secure password to lock Admin Mode.'
                  : 'Enter your administrator password to unlock editing and system settings.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="liquid-drop-icon p-1.5 text-slate-500 dark:text-slate-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {!isSetupMode && (
            <div>
              <label htmlFor="admin-username-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Username *
              </label>
              <input
                id="admin-username-input"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="TONE"
                className="liquid-input mt-1 w-full px-3.5 py-2.5 text-xs font-semibold uppercase"
              />
            </div>
          )}

          <div>
            <label htmlFor="admin-password-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {isSetupMode ? 'New Administrator Password *' : 'Administrator Password *'}
            </label>
            <div className="relative mt-1">
              <input
                id="admin-password-input"
                type={showPassword ? 'text' : 'password'}
                autoFocus
                autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="liquid-input w-full py-2.5 pl-3.5 pr-10 text-xs"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {isSetupMode && (
            <div>
              <label htmlFor="admin-password-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Confirm Administrator Password *
              </label>
              <input
                id="admin-password-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="liquid-input mt-1 w-full px-3.5 py-2.5 text-xs"
              />
            </div>
          )}

          <div className="liquid-glass-subsurface flex items-center gap-2 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Sessions are verified server-side with automatic inactivity lock back to View Mode.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="liquid-drop-glass px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              Stay in View Mode
            </button>
            <button
              type="submit"
              disabled={busy}
              className="liquid-drop-primary px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              {busy
                ? 'Verifying...'
                : isSetupMode
                ? 'Save Password & Enter Admin'
                : 'Unlock Admin Mode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
