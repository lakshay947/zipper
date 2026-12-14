import { useEffect, useRef, useState } from 'react';
import {
  deleteCloudData,
  getLastSyncTimestamp,
  getStoredCloudSession,
  resendSignupConfirmation,
  signInWithPassword,
  signOutCloud,
  signUpWithPassword,
  syncWithCloud,
  type CloudSession
} from '../services/syncClient';

interface CloudSyncSectionProps {
  onSynced: () => Promise<void>;
  onNotify: (msg: string) => void;
}

interface AuthFeedback {
  kind: 'info' | 'error';
  text: string;
  canResend?: boolean;
}

export function CloudSyncSection({ onSynced, onNotify }: CloudSyncSectionProps) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [session, setSession] = useState<CloudSession | null>(() => getStoredCloudSession());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busyMode, setBusyMode] = useState<
    null | 'signin' | 'signup' | 'sync' | 'delete' | 'resend'
  >(null);
  const [lastSync, setLastSync] = useState<string | null>(() => getLastSyncTimestamp());
  const [confirmDeleteCloud, setConfirmDeleteCloud] = useState(false);
  const [feedback, setFeedback] = useState<AuthFeedback | null>(null);

  useEffect(() => {
    const syncState = () => {
      setSession(getStoredCloudSession());
      setLastSync(getLastSyncTimestamp());
    };
    window.addEventListener('focus', syncState);
    return () => {
      window.removeEventListener('focus', syncState);
    };
  }, []);

  const runInitialSync = async (activeSession: CloudSession, verb: string) => {
    try {
      const res = await syncWithCloud(activeSession);
      setSession(getStoredCloudSession() ?? activeSession);
      setLastSync(getLastSyncTimestamp());
      await onSynced();
      const msg = `${verb} (${String(res.pulled)} pulled, ${String(res.pushed)} pushed).`;
      setFeedback({ kind: 'info', text: msg });
      onNotify(msg);
    } catch {
      const msg = `${verb}. Tap Sync Now when online to finish syncing.`;
      setFeedback({ kind: 'info', text: msg });
      onNotify(msg);
    }
  };

  const handleAuth = async (mode: 'signin' | 'signup') => {
    if (formRef.current && !formRef.current.reportValidity()) {
      return;
    }
    const cleanEmail = email.trim();
    if (!cleanEmail || password.length < 6) {
      const msg = 'Enter a valid email address and a password of at least 6 characters.';
      setFeedback({ kind: 'error', text: msg });
      onNotify(msg);
      return;
    }

    setBusyMode(mode);
    setFeedback(null);
    try {
      if (mode === 'signin') {
        const next = await signInWithPassword(cleanEmail, password);
        setSession(next);
        await runInitialSync(next, `Signed in as ${next.email}`);
      } else {
        const res = await signUpWithPassword(cleanEmail, password);
        if (res.alreadyExists) {
          const msg =
            'An account with this email already exists. Tap Sign In, or resend your confirmation link if you have not verified yet.';
          setFeedback({ kind: 'info', text: msg, canResend: true });
          onNotify(msg);
        } else if (res.confirmationRequired) {
          const msg = `Confirmation email sent to ${cleanEmail}. Check your inbox (and spam), click the verification link, then tap Sign In.`;
          setFeedback({ kind: 'info', text: msg, canResend: true });
          onNotify('Check your email to confirm your account, then sign in.');
        } else if (res.session) {
          setSession(res.session);
          await runInitialSync(res.session, `Account created: ${res.session.email}`);
        }
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Authentication failed.';
      const lower = raw.toLowerCase();
      const friendly = lower.includes('email not confirmed')
        ? `Email not confirmed for ${cleanEmail}. Open the confirmation link in your email first (or resend below).`
        : lower.includes('rate limit')
          ? 'Email send rate limit reached on Supabase Free plan. Wait a few minutes before requesting another confirmation email.'
          : raw;
      setFeedback({
        kind: 'error',
        text: friendly,
        canResend: lower.includes('not confirmed')
      });
      onNotify(friendly);
    } finally {
      setBusyMode(null);
    }
  };

  const busy = busyMode !== null;

  return (
    <div className="surface-card form-stack">
      <h2 style={{ margin: 0, fontSize: '16px' }}>Account &amp; Cloud Sync (Optional)</h2>
      <p className="item-submeta" style={{ margin: 0 }}>
        Signed-in devices auto-sync links, notes, collections, and uploaded files (up to 25 MB).
      </p>
      {session ? (
        <>
          <div className="item-submeta">
            Signed in as <strong>{session.email}</strong>
            {lastSync ? ` · Last synced: ${new Date(lastSync).toLocaleString()}` : ''}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              className="btn btn--primary"
              disabled={busy}
              onClick={() => {
                setBusyMode('sync');
                setFeedback(null);
                void syncWithCloud(session)
                  .then(async (res) => {
                    setSession(getStoredCloudSession() ?? session);
                    setLastSync(getLastSyncTimestamp());
                    await onSynced();
                    const msg = `Synced (${String(res.pulled)} pulled, ${String(res.pushed)} pushed).`;
                    setFeedback({ kind: 'info', text: msg });
                    onNotify(msg);
                  })
                  .catch((err: unknown) => {
                    setSession(getStoredCloudSession());
                    const msg = err instanceof Error ? err.message : 'Sync failed.';
                    setFeedback({ kind: 'error', text: msg });
                    onNotify(msg);
                  })
                  .finally(() => {
                    setBusyMode(null);
                  });
              }}
            >
              {busyMode === 'sync' ? 'Syncing...' : 'Sync Now'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                void signOutCloud(session).then(() => {
                  setSession(null);
                  setFeedback(null);
                  onNotify('Signed out.');
                });
              }}
            >
              Sign Out
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                setConfirmDeleteCloud(true);
              }}
            >
              Delete Cloud Data
            </button>
          </div>

          {confirmDeleteCloud && (
            <div className="banner" style={{ marginBottom: 0 }}>
              <span>Permanently delete your synced cloud records? Local library remains intact.</span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setConfirmDeleteCloud(false);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn--danger-final"
                  disabled={busy}
                  onClick={() => {
                    setConfirmDeleteCloud(false);
                    setBusyMode('delete');
                    void deleteCloudData(session)
                      .then(() => {
                        setSession(null);
                        setLastSync(null);
                        setFeedback(null);
                        onNotify('Cloud data deleted and signed out.');
                      })
                      .catch((err: unknown) => {
                        const msg = err instanceof Error ? err.message : 'Failed to delete cloud data.';
                        setFeedback({ kind: 'error', text: msg });
                        onNotify(msg);
                      })
                      .finally(() => {
                        setBusyMode(null);
                      });
                  }}
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <form
          ref={formRef}
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void handleAuth('signin');
          }}
        >
          <div className="field-row">
            <div className="field">
              <label className="field-label" htmlFor="sync-email">
                Email
              </label>
              <input
                id="sync-email"
                name="email"
                type="email"
                autoComplete="email"
                className="input"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (feedback) setFeedback(null);
                }}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sync-pass">
                Password
              </label>
              <input
                id="sync-pass"
                name="password"
                type="password"
                autoComplete="current-password"
                className="input"
                required
                minLength={6}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (feedback) setFeedback(null);
                }}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busyMode === 'signin' ? 'Signing In...' : 'Sign In'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                void handleAuth('signup');
              }}
            >
              {busyMode === 'signup' ? 'Creating Account...' : 'Create Account'}
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <div
          className="banner"
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          style={{ marginBottom: 0, flexWrap: 'wrap' }}
        >
          <span>{feedback.text}</span>
          {feedback.canResend && email.trim() && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                const clean = email.trim();
                setBusyMode('resend');
                void resendSignupConfirmation(clean)
                  .then(() => {
                    const msg = `Confirmation email resent to ${clean}.`;
                    setFeedback({ kind: 'info', text: msg, canResend: false });
                    onNotify(msg);
                  })
                  .catch((err: unknown) => {
                    const msg =
                      err instanceof Error ? err.message : 'Could not resend confirmation email.';
                    setFeedback({ kind: 'error', text: msg });
                    onNotify(msg);
                  })
                  .finally(() => {
                    setBusyMode(null);
                  });
              }}
            >
              {busyMode === 'resend' ? 'Sending...' : 'Resend Confirmation'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
