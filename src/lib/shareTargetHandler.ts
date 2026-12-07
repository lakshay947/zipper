import { db, type ZipperDatabase } from '../db/database';
import { StorageQuotaError, storePendingShare } from '../db/repository';
import { validateSharedFiles } from './files';

export const SHARE_CHANNEL_NAME = 'zipper-share';

export function broadcastPendingShare(id: string): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(SHARE_CHANNEL_NAME);
    channel.postMessage({ type: 'pending-share', id });
    channel.close();
  } catch {
    // BroadcastChannel can fail in restricted worker contexts; focus polling covers fallback.
  }
}

export async function handleShareTargetRequest(
  request: Request,
  database: ZipperDatabase = db
): Promise<Response> {
  try {
    const formData = await request.formData();
    const titleRaw = formData.get('title');
    const textRaw = formData.get('text');
    const urlRaw = formData.get('url');

    const title = typeof titleRaw === 'string' ? titleRaw : '';
    const text = typeof textRaw === 'string' ? textRaw : '';
    const url = typeof urlRaw === 'string' ? urlRaw : '';

    const rawEntries = formData.getAll('files');
    const files: File[] = [];
    for (const entry of rawEntries) {
      if (typeof entry !== 'string' && 'size' in entry) {
        if (entry.size > 0 || entry.name.trim().length > 0) {
          files.push(entry);
        }
      }
    }

    const validation = validateSharedFiles(files);
    const pending = await storePendingShare(
      {
        title,
        text,
        url,
        files: validation.valid,
        errors: validation.errors
      },
      database
    );

    broadcastPendingShare(pending.id);

    return new Response(null, {
      status: 303,
      headers: {
        Location: `/save?pending=${encodeURIComponent(pending.id)}`,
        'Cache-Control': 'no-store'
      }
    });
  } catch (err) {
    const code = err instanceof StorageQuotaError ? 'quota' : 'share-failed';
    return new Response(null, {
      status: 303,
      headers: {
        Location: `/save?shareError=${code}`,
        'Cache-Control': 'no-store'
      }
    });
  }
}
