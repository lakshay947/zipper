import { useEffect, useState } from 'react';
import { CORE_PLATFORMS, getPlatformMeta } from '../config/platforms';
import type { PlatformId } from '../config/platforms';
import { db } from '../db/database';
import { listAllTags } from '../db/repository';
import type { Collection, SavedItem } from '../db/schema';
import { formatExactLocalDateTime } from '../lib/dates';
import { formatBytes } from '../lib/files';
import { Icon } from './Icons';

interface ItemDetailSheetProps {
  item: SavedItem;
  collections: Collection[];
  onClose: () => void;
  onUpdate: (id: string, patch: Partial<SavedItem>) => Promise<void>;
  onRefreshMetadata: (item: SavedItem) => Promise<void> | void;
  onDelete: (item: SavedItem) => Promise<void> | void;
}

interface ResolvedBlobUrl {
  blobId: string;
  name: string;
  mimeType: string;
  size: number;
  objectUrl: string;
}

export function ItemDetailSheet({
  item,
  collections,
  onClose,
  onUpdate,
  onRefreshMetadata,
  onDelete
}: ItemDetailSheetProps) {
  const [nickname, setNickname] = useState(item.nickname);
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);
  const [tags, setTags] = useState<string[]>(item.tags);
  const [tagDraft, setTagDraft] = useState('');
  const [allTags, setAllTags] = useState<string[]>([]);
  const [collectionId, setCollectionId] = useState(item.collectionId ?? '');
  const [platform, setPlatform] = useState<PlatformId>(item.platform);
  const [saving, setSaving] = useState(false);
  const [fileUrls, setFileUrls] = useState<ResolvedBlobUrl[]>([]);
  const [failedThumb, setFailedThumb] = useState(false);

  useEffect(() => {
    void listAllTags().then(setAllTags);
  }, []);

  useEffect(() => {
    const createdUrls: string[] = [];
    const controller = new AbortController();
    const isAborted = () => controller.signal.aborted;

    void (async () => {
      if (item.sharedFiles.length === 0) return;
      const loaded: ResolvedBlobUrl[] = [];
      for (const ref of item.sharedFiles) {
        const record = await db.fileBlobs.get(ref.blobId);
        if (record && !isAborted()) {
          const objectUrl = URL.createObjectURL(record.blob);
          createdUrls.push(objectUrl);
          loaded.push({ ...ref, objectUrl });
        }
      }
      if (!isAborted()) setFileUrls(loaded);
    })();

    return () => {
      controller.abort();
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, [item.sharedFiles]);

  const meta = getPlatformMeta(platform);

  const addTag = () => {
    const clean = tagDraft.trim().toLowerCase();
    if (!clean || tags.includes(clean)) {
      setTagDraft('');
      return;
    }
    setTags((prev) => [...prev, clean]);
    setTagDraft('');
  };

  const handleSave = async () => {
    setSaving(true);
    const platformChanged = platform !== item.platform;
    await onUpdate(item.id, {
      nickname: nickname.trim(),
      title: title.trim() || item.title,
      note: note.trim(),
      tags,
      collectionId: collectionId || null,
      platform,
      platformOverridden: item.platformOverridden || platformChanged
    });
    setSaving(false);
    onClose();
  };

  return (
    <div
      className="overlay-backdrop overlay-backdrop--sheet"
      role="dialog"
      aria-modal="true"
      aria-label="Item details"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: '580px' }}>
        <div className="page-header" style={{ marginBottom: '12px' }}>
          <div className="badge">
            <Icon name={meta.icon} size={14} />
            <span>{meta.label}</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close item details"
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="item-thumb-16x9" style={{ borderRadius: '10px', marginBottom: '14px' }}>
          {item.thumbnailUrl && !failedThumb ? (
            <img
              src={item.thumbnailUrl}
              alt=""
              onError={() => {
                setFailedThumb(true);
              }}
            />
          ) : (
            <div className="item-fallback-surface">
              <Icon name={meta.icon} size={32} />
              <span className="item-fallback-domain">{item.domain}</span>
            </div>
          )}
        </div>

        <div className="form-stack">
          <div className="field">
            <label className="field-label" htmlFor="detail-nickname">
              Nickname
            </label>
            <input
              id="detail-nickname"
              className="input"
              value={nickname}
              placeholder="Give this item a memorable name"
              onChange={(e) => {
                setNickname(e.target.value);
              }}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="detail-title">
              Original Title
            </label>
            <input
              id="detail-title"
              className="input"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
              }}
            />
          </div>

          {item.url && (
            <div className="field">
              <span className="field-label">Original Link</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn"
                  style={{
                    flex: 1,
                    justifyContent: 'flex-start',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <Icon name="external" size={16} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.url}</span>
                </a>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Refresh metadata"
                  title="Refresh metadata"
                  onClick={() => {
                    void onRefreshMetadata(item);
                  }}
                >
                  <Icon name="refresh" size={16} />
                </button>
              </div>
            </div>
          )}

          <div className="field">
            <label className="field-label" htmlFor="detail-note">
              Note
            </label>
            <textarea
              id="detail-note"
              className="textarea"
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
              }}
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label className="field-label" htmlFor="detail-collection">
                Collection
              </label>
              <select
                id="detail-collection"
                className="select"
                value={collectionId}
                onChange={(e) => {
                  setCollectionId(e.target.value);
                }}
              >
                <option value="">None</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="detail-platform">
                Category
              </label>
              <select
                id="detail-platform"
                className="select"
                value={platform}
                onChange={(e) => {
                  setPlatform(e.target.value as PlatformId);
                }}
              >
                {CORE_PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="detail-tags">
              Tags
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                id="detail-tags"
                className="input"
                list="detail-tags-list"
                value={tagDraft}
                placeholder="Add tag"
                onChange={(e) => {
                  setTagDraft(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addTag();
                  }
                }}
              />
              <button type="button" className="btn" onClick={addTag}>
                Add
              </button>
            </div>
            <datalist id="detail-tags-list">
              {allTags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            {tags.length > 0 && (
              <div className="tag-list">
                {tags.map((tag) => (
                  <span key={tag} className="tag-chip">
                    <span>#{tag}</span>
                    <button
                      type="button"
                      aria-label={`Remove tag ${tag}`}
                      onClick={() => {
                        setTags((prev) => prev.filter((t) => t !== tag));
                      }}
                    >
                      <Icon name="close" size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {fileUrls.length > 0 && (
            <div className="field">
              <span className="field-label">Attached Files</span>
              <div className="form-stack" style={{ gap: '8px' }}>
                {fileUrls.map((f) => (
                  <div key={f.blobId} className="preview-strip">
                    {f.mimeType.startsWith('image/') && (
                      <img
                        src={f.objectUrl}
                        alt={f.name}
                        style={{ width: '56px', height: '56px', objectFit: 'cover', borderRadius: '6px' }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 600 }}>{f.name}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                        {f.mimeType} · {formatBytes(f.size)}
                      </div>
                    </div>
                    <a className="btn" download={f.name} href={f.objectUrl}>
                      Open
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {item.sharedText && (
            <div className="field">
              <span className="field-label">Original Shared Text</span>
              <div
                style={{
                  padding: '10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  fontSize: '12px',
                  color: 'var(--text-muted)',
                  whiteSpace: 'pre-wrap'
                }}
              >
                {item.sharedText}
              </div>
            </div>
          )}

          <div className="item-submeta">
            Saved: {formatExactLocalDateTime(item.savedAt)} · Updated:{' '}
            {formatExactLocalDateTime(item.updatedAt)} · Source: {item.source} · Metadata:{' '}
            {item.metadataStatus}
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: '8px',
              marginTop: '8px'
            }}
          >
            <button
              type="button"
              className="btn"
              onClick={() => {
                void onDelete(item);
                onClose();
              }}
            >
              <Icon name="trash" size={16} />
              <span>Move to Trash</span>
            </button>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn" onClick={onClose}>
                Close
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={saving}
                onClick={() => {
                  void handleSave();
                }}
              >
                <Icon name="check" size={16} />
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
