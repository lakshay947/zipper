import { useState } from 'react';
import { BRAND } from '../config/brand';
import {
  getStoredLockConfig,
  verifyBiometricLock,
  verifyPin
} from '../services/appLock';
import { Watermark } from './Watermark';

interface AppLockGateProps {
  onUnlocked: () => void;
}

export function AppLockGate({ onUnlocked }: AppLockGateProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const cfg = getStoredLockConfig();

  if (!cfg) {
    onUnlocked();
    return null;
  }

  return (
    <div className="splash-screen" role="dialog" aria-modal="true" aria-label="Unlock ZIPPER">
      <div />
      <div className="modal-panel" style={{ maxWidth: '360px', textAlign: 'center' }}>
        <img
          src="/logo.webp"
          alt="ZIPPER logo"
          width={64}
          height={64}
          style={{ margin: '0 auto 12px', borderRadius: '14px' }}
        />
        <h1 style={{ margin: '0 0 6px', fontSize: '20px' }}>Unlock {BRAND.name}</h1>
        <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--text-muted)' }}>
          Enter your PIN or use device biometrics to access your library.
        </p>

        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void verifyPin(pin, cfg).then((ok) => {
              if (ok) {
                onUnlocked();
              } else {
                setError('Incorrect PIN.');
                setPin('');
              }
            });
          }}
        >
          <input
            type="password"
            inputMode="numeric"
            className="input"
            aria-label="Enter PIN"
            placeholder="Enter PIN"
            value={pin}
            autoFocus
            onChange={(e) => {
              setPin(e.target.value);
              setError('');
            }}
          />
          {error && (
            <div style={{ fontSize: '13px', color: 'var(--danger)' }} role="alert">
              {error}
            </div>
          )}
          <button type="submit" className="btn btn--primary">
            Unlock
          </button>
          {cfg.webAuthnCredentialId && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                void verifyBiometricLock(cfg).then((ok) => {
                  if (ok) onUnlocked();
                  else setError('Biometric verification canceled or failed.');
                });
              }}
            >
              Use Biometric Unlock
            </button>
          )}
        </form>
      </div>
      <Watermark />
    </div>
  );
}
