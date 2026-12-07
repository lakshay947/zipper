import { extractShareUrls } from '../lib/url';

export async function readClipboardUrlIfGranted(): Promise<string | null> {
  if (typeof navigator === 'undefined') return null;
  const clip = navigator.clipboard as Clipboard | undefined;
  const perms = navigator.permissions as Permissions | undefined;
  if (!clip || typeof clip.readText !== 'function' || !perms || typeof perms.query !== 'function') {
    return null;
  }

  try {
    const status = await perms.query({ name: 'clipboard-read' as PermissionName });
    if (status.state !== 'granted') return null;
    const text = (await clip.readText()).trim();
    if (!text) return null;
    const extracted = extractShareUrls({ text });
    return extracted.primaryUrl;
  } catch {
    return null;
  }
}

export async function readClipboardTextOnGesture(): Promise<string | null> {
  if (typeof navigator === 'undefined') return null;
  const clip = navigator.clipboard as Clipboard | undefined;
  if (!clip || typeof clip.readText !== 'function') return null;
  try {
    const text = (await clip.readText()).trim();
    return text || null;
  } catch {
    return null;
  }
}
