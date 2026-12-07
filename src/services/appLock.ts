const LOCK_STORAGE_KEY = 'zipper-applock';

export interface StoredLockConfig {
  pinHash: string;
  salt: string;
  webAuthnCredentialId?: string;
}

export function isAppLockEnabled(): boolean {
  try {
    return Boolean(localStorage.getItem(LOCK_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function getStoredLockConfig(): StoredLockConfig | null {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredLockConfig;
  } catch {
    return null;
  }
}

export function clearAppLock(): void {
  try {
    localStorage.removeItem(LOCK_STORAGE_KEY);
  } catch {
    // Ignore storage error.
  }
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return toHex(digest);
}

export async function enablePinLock(pin: string): Promise<StoredLockConfig> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = toHex(saltBytes.buffer);
  const pinHash = await hashPin(pin, salt);
  const cfg: StoredLockConfig = { pinHash, salt };
  localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(cfg));
  return cfg;
}

export async function verifyPin(pin: string, cfg: StoredLockConfig): Promise<boolean> {
  const candidate = await hashPin(pin, cfg.salt);
  return candidate === cfg.pinHash;
}

export async function registerBiometricLock(cfg: StoredLockConfig): Promise<StoredLockConfig | null> {
  if (
    typeof navigator === 'undefined' ||
    !('credentials' in navigator) ||
    typeof PublicKeyCredential === 'undefined'
  ) {
    return null;
  }
  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userId = new Uint8Array(16);
    crypto.getRandomValues(userId);
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'ZIPPER' },
        user: {
          id: userId,
          name: 'zipper-local-user',
          displayName: 'ZIPPER Library'
        },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required'
        },
        timeout: 30_000
      }
    })) as PublicKeyCredential | null;

    if (!cred) return null;
    const credId = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
    const next: StoredLockConfig = { ...cfg, webAuthnCredentialId: credId };
    localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

export async function verifyBiometricLock(cfg: StoredLockConfig): Promise<boolean> {
  if (!cfg.webAuthnCredentialId || !('credentials' in navigator)) return false;
  try {
    const rawStr = atob(cfg.webAuthnCredentialId);
    const idBytes = Uint8Array.from(rawStr, (c) => c.charCodeAt(0));
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ type: 'public-key', id: idBytes }],
        userVerification: 'required',
        timeout: 30_000
      }
    });
    return assertion !== null;
  } catch {
    return false;
  }
}
