export const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
export const MAX_TOTAL_SHARE_BYTES = 50 * 1024 * 1024; // 50 MB total per share

const ALLOWED_EXACT_MIMES = new Set(['text/plain', 'application/pdf']);

const ALLOWED_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.avif',
  '.mp4',
  '.webm',
  '.mov',
  '.m4v',
  '.txt',
  '.pdf'
]);

export function isAllowedMimeOrName(mimeType: string, fileName: string): boolean {
  const mime = mimeType.trim().toLowerCase();
  if (mime.startsWith('image/') || mime.startsWith('video/') || ALLOWED_EXACT_MIMES.has(mime)) {
    return true;
  }
  const lower = fileName.trim().toLowerCase();
  for (const ext of ALLOWED_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

export function inferMimeFromName(fileName: string, fallback = 'application/octet-stream'): string {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  return fallback;
}

export interface ValidatedFileEntry {
  file: File;
  name: string;
  mimeType: string;
  size: number;
}

export interface FileValidationResult {
  valid: ValidatedFileEntry[];
  errors: string[];
}

export function validateSharedFiles(files: readonly File[]): FileValidationResult {
  const valid: ValidatedFileEntry[] = [];
  const errors: string[] = [];
  let totalBytes = 0;

  for (const file of files) {
    const name = file.name.trim() || 'shared-file';
    const mimeType = file.type.trim() || inferMimeFromName(name);

    if (!isAllowedMimeOrName(mimeType, name)) {
      errors.push(`Unsupported file type for "${name}" (${mimeType || 'unknown'}).`);
      continue;
    }

    if (file.size <= 0) {
      errors.push(`File "${name}" is empty.`);
      continue;
    }

    if (file.size > MAX_FILE_BYTES) {
      errors.push(
        `File "${name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 25 MB per-file limit.`
      );
      continue;
    }

    if (totalBytes + file.size > MAX_TOTAL_SHARE_BYTES) {
      errors.push(
        `Total share size exceeds the 50 MB limit; "${name}" was not attached.`
      );
      continue;
    }

    totalBytes += file.size;
    valid.push({ file, name, mimeType, size: file.size });
  }

  return { valid, errors };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
