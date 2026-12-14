import { useState } from 'react';
import {
  clearAppLock,
  enablePinLock,
  getStoredLockConfig,
  registerBiometricLock
} from '../services/appLock';

export function AppLockSettings({ onNotify }: { onNotify: (msg: string) => void }) {
  const [config, setConfig] = useState(() => getStoredLockConfig());
  const [pinDraft, setPinDraft] = useState('');

  return (
    <div className="surface-card form-stack">
      <h2 style={{ margin: 0, fontSize: '16px' }}>App Lock (Optional)</h2>
      <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)' }}>
        Protect ZIPPER on this device with a local PIN and optional WebAuthn biometric unlock.
      </p>

      {config ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <span className="badge">PIN Active</span>
          {config.webAuthnCredentialId && <span className="badge">Biometric Enrolled</span>}
          {!config.webAuthnCredentialId && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                void registerBiometricLock(config).then((next) => {
                  if (next) {
                    setConfig(next);
                    onNotify('Device biometric unlock enrolled.');
                  } else {
                    onNotify('WebAuthn biometric authenticator unavailable on this browser.');
                  }
                });
              }}
            >
              Add Biometric Unlock
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => {
              clearAppLock();
              setConfig(null);
              onNotify('App Lock disabled.');
            }}
          >
            Disable App Lock
          </button>
        </div>
      ) : (
        <form
          style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}
          onSubmit={(e) => {
            e.preventDefault();
            if (pinDraft.trim().length < 4) {
              onNotify('Choose a PIN with at least 4 digits.');
              return;
            }
            void enablePinLock(pinDraft.trim()).then((cfg) => {
              setConfig(cfg);
              setPinDraft('');
              onNotify('App Lock enabled.');
            });
          }}
        >
          <input
            id="app-lock-pin"
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            minLength={4}
            maxLength={12}
            className="input"
            style={{ maxWidth: '200px' }}
            aria-label="New PIN"
            placeholder="4-12 digit PIN"
            value={pinDraft}
            onChange={(e) => {
              setPinDraft(e.target.value);
            }}
          />
          <button type="submit" className="btn">
            Enable PIN Lock
          </button>
        </form>
      )}
    </div>
  );
}
