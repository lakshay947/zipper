import { useEffect, useState } from 'react';
import {
  deleteCloudData,
  getLastSyncTimestamp,
  getStoredCloudSession,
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

export function CloudSyncSection({ onSynced, onNotify }: CloudSyncSectionProps) {
  const [session, setSession] = useState<CloudSession | null>(() => getStoredCloudSession());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(() => getLastSyncTimestamp());
  const [confirmDeleteCloud, setConfirmDeleteCloud] = useState(false);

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
      onNotify(
        `${verb} (${String(res.pulled)} pulled, ${String(res.pushed)} pushed).`
      );
    } catch {
      onNotify(`${verb}. Tap Sync Now when online to finish syncing.`);
    }
  };

  const handleAuth = async (mode: 'signin' | 'signup') => {
    setBusy(true);
    try {
      if (mode === 'signin') {
        const next = await signInWithPassword(email.trim(), password);
        setSession(next);
        await runInitialSync(next, `Signed in as ${next.email}`);
      } else {
        const res = await signUpWithPassword(email.trim(), password);
        if (res.confirmationRequired) {
          onNotify('Check your email to confirm your account, then sign in.');
        } else if (res.session) {
          setSession(res.session);
          await runInitialSync(res.session, `Account created: ${res.session.email}`);
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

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
                setBusy(true);
                void syncWithCloud(session)
                  .then(async (res) => {
                    setSession(getStoredCloudSession() ?? session);
                    setLastSync(getLastSyncTimestamp());
                    await onSynced();
                    onNotify(
                      `Synced (${String(res.pulled)} pulled, ${String(res.pushed)} pushed).`
                    );
                  })
                  .catch((err: unknown) => {
                    setSession(getStoredCloudSession());
                    onNotify(err instanceof Error ? err.message : 'Sync failed.');
                  })
                  .finally(() => {
                    setBusy(false);
                  });
              }}
            >
              {busy ? 'Syncing...' : 'Sync Now'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void signOutCloud(session).then(() => {
                  setSession(null);
                  onNotify('Signed out.');
                });
              }}
            >
              Sign Out
            </button>
            <button
              type="button"
              className="btn"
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
                  onClick={() => {
                    setConfirmDeleteCloud(false);
                    setBusy(true);
                    void deleteCloudData(session)
                      .then(() => {
                        setSession(null);
                        setLastSync(null);
                        onNotify('Cloud data deleted and signed out.');
                      })
                      .catch((err: unknown) => {
                        onNotify(err instanceof Error ? err.message : 'Failed to delete cloud data.');
                      })
                      .finally(() => {
                        setBusy(false);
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
                type="email"
                className="input"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                }}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sync-pass">
                Password
              </label>
              <input
                id="sync-pass"
                type="password"
                className="input"
                required
                minLength={6}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              Sign In
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                void handleAuth('signup');
              }}
            >
              Create Account
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
