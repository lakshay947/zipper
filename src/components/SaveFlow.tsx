import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CORE_PLATFORMS, getPlatformMeta } from '../config/platforms';
import type { PlatformId } from '../config/platforms';
import { db } from '../db/database';
import {
  createSavedItem,
  deletePendingShare,
  findDuplicateByUrl,
  generateUuid,
  getPendingShare,
  getSettings,
  listAllTags,
  listCollections,
  StorageQuotaError,
  updateSavedItem
} from '../db/repository';
import type { Collection, PendingShare, SavedItem, SaveSource, SharedFileRef } from '../db/schema';
import { formatBytes, validateSharedFiles } from '../lib/files';
import {
  detectPlatform,
  extractDomain,
  extractShareUrls,
  extractYouTubeVideoId,
  validateHttpUrl
} from '../lib/url';
import { readClipboardTextOnGesture, readClipboardUrlIfGranted } from '../services/clipboard';
import { Icon } from './Icons';

export interface SaveFlowProps {
  pendingId?: string;
  shareError?: string;
  initialUrl?: string;
  initialTitle?: string;
  initialText?: string;
  initialFiles?: SharedFileRef[];
  initialErrors?: string[];
  source?: SaveSource;
  isModal?: boolean;
  onSaved: (items: SavedItem[], options: { quickSaved: boolean }) => void;
  onOpenExisting?: (item: SavedItem) => void;
  onCancel?: () => void;
}

export function SaveFlow({
  pendingId,
  shareError,
  initialUrl,
  initialTitle,
  initialText,
  initialFiles,
  initialErrors,
  source = 'paste',
  onSaved,
  onOpenExisting,
  onCancel
}: SaveFlowProps) {
  const [urlInput, setUrlInput] = useState(initialUrl ?? '');
  const [candidateUrls, setCandidateUrls] = useState<string[]>([]);
  const [titleInput, setTitleInput] = useState(initialTitle ?? '');
  const [nicknameInput, setNicknameInput] = useState('');
  const [noteInput, setNoteInput] = useState(initialText ?? '');
  const [sharedText, setSharedText] = useState<string | null>(initialText ?? null);
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [allTags, setAllTags] = useState<string[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collectionId, setCollectionId] = useState<string>('');
  const [platformOverride, setPlatformOverride] = useState<PlatformId | null>(null);
  const [fileRefs, setFileRefs] = useState<SharedFileRef[]>(initialFiles ?? []);
  const [errors, setErrors] = useState<string[]>(() => {
    const out: string[] = [...(initialErrors ?? [])];
    if (shareError === 'quota') {
      out.push('Storage quota exceeded while receiving this share. Free up space and retry.');
    }
    if (shareError === 'share-failed') {
      out.push('Could not process incoming share payload. You can still paste or save manually below.');
    }
    return out;
  });
  const [duplicate, setDuplicate] = useState<{ forUrl: string; item: SavedItem } | null>(null);
  const [failedThumbUrl, setFailedThumbUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [stripTracking, setStripTracking] = useState(true);
  const [extraPlatforms, setExtraPlatforms] = useState(false);
  const [pendingRecord, setPendingRecord] = useState<PendingShare | null>(null);
  const quickSaveTriggeredRef = useRef(false);

  const extracted = useMemo(
    () => extractShareUrls({ url: urlInput, text: noteInput, title: titleInput }),
    [urlInput, noteInput, titleInput]
  );

  const activeUrl = useMemo(() => {
    const direct = validateHttpUrl(urlInput);
    if (direct) return direct;
    return extracted.primaryUrl;
  }, [urlInput, extracted.primaryUrl]);

  const effectivePlatform = useMemo<PlatformId>(() => {
    if (platformOverride) return platformOverride;
    return detectPlatform(activeUrl, {
      hasFiles: fileRefs.length > 0,
      hasTextOnly: !activeUrl && noteInput.trim().length > 0,
      enableExtraPlatforms: extraPlatforms
    });
  }, [platformOverride, activeUrl, fileRefs.length, noteInput, extraPlatforms]);

  const platformMeta = useMemo(() => getPlatformMeta(effectivePlatform), [effectivePlatform]);

  const candidateThumb = useMemo(() => {
    if (!activeUrl || effectivePlatform !== 'youtube') return null;
    const ytId = extractYouTubeVideoId(activeUrl);
    return ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null;
  }, [activeUrl, effectivePlatform]);

  const fallbackThumb = candidateThumb && candidateThumb !== failedThumbUrl ? candidateThumb : null;
  const activeDuplicate =
    activeUrl && duplicate && duplicate.forUrl === activeUrl ? duplicate.item : null;

  const commitSave = useCallback(
    async (opts: { saveAll?: boolean; ignoreDuplicate?: boolean; quickSave?: boolean } = {}) => {
      setSaving(true);
      try {
        const urlsToSave =
          opts.saveAll && candidateUrls.length > 1
            ? candidateUrls
            : [activeUrl].filter((u): u is string => u !== null);

        if (urlsToSave.length === 0 && !noteInput.trim() && fileRefs.length === 0) {
          setErrors(['Enter a valid http(s) URL, a note, or attach a file before saving.']);
          setSaving(false);
          return;
        }

        if (!opts.ignoreDuplicate && urlsToSave.length === 1 && urlsToSave[0]) {
          const dup = await findDuplicateByUrl(urlsToSave[0], stripTracking);
          if (dup) {
            setDuplicate({ forUrl: urlsToSave[0], item: dup });
            setSaving(false);
            return;
          }
        }

        const savedItems: SavedItem[] = [];
        if (urlsToSave.length === 0) {
          const item = await createSavedItem({
            url: null,
            title: titleInput || undefined,
            nickname: nicknameInput,
            note: noteInput,
            tags,
            platform: platformOverride ?? undefined,
            platformOverridden: platformOverride !== null,
            collectionId: collectionId || null,
            sharedText,
            sharedFiles: fileRefs,
            source: opts.quickSave ? 'quick-save' : source,
            stripTrackingParams: stripTracking,
            enableExtraPlatforms: extraPlatforms
          });
          savedItems.push(item);
        } else {
          for (const [idx, targetUrl] of urlsToSave.entries()) {
            const item = await createSavedItem({
              url: targetUrl,
              title: idx === 0 ? titleInput || undefined : undefined,
              nickname: idx === 0 ? nicknameInput : '',
              note: noteInput,
              tags,
              platform: idx === 0 && platformOverride ? platformOverride : undefined,
              platformOverridden: idx === 0 && platformOverride !== null,
              collectionId: collectionId || null,
              sharedText,
              sharedFiles: idx === 0 ? fileRefs : [],
              source: opts.quickSave ? 'quick-save' : source,
              stripTrackingParams: stripTracking,
              enableExtraPlatforms: extraPlatforms
            });
            savedItems.push(item);
          }
        }

        if (pendingRecord) {
          await deletePendingShare(pendingRecord.id, false);
        }

        onSaved(savedItems, { quickSaved: Boolean(opts.quickSave) });
      } catch (err) {
        if (err instanceof StorageQuotaError) {
          setErrors([err.message]);
        } else {
          setErrors([err instanceof Error ? err.message : 'Unable to save item.']);
        }
      } finally {
        setSaving(false);
      }
    },
    [
      activeUrl,
      candidateUrls,
      collectionId,
      extraPlatforms,
      fileRefs,
      nicknameInput,
      noteInput,
      onSaved,
      pendingRecord,
      platformOverride,
      sharedText,
      source,
      stripTracking,
      tags,
      titleInput
    ]
  );

  useEffect(() => {
    const controller = new AbortController();
    const isAborted = () => controller.signal.aborted;
    void (async () => {
      const [settings, loadedCollections, loadedTags] = await Promise.all([
        getSettings(),
        listCollections(),
        listAllTags()
      ]);
      if (isAborted()) return;

      setStripTracking(settings.stripTrackingParams);
      setExtraPlatforms(settings.enableExtraPlatforms);
      setCollections(loadedCollections);
      setAllTags(loadedTags);
      if (settings.defaultCollectionId) {
        setCollectionId(settings.defaultCollectionId);
      }

      if (pendingId) {
        const pending = await getPendingShare(pendingId);
        if (isAborted()) return;
        if (!pending) {
          setErrors((prev) => [
            ...prev,
            'This pending share was already saved or expired after 24 hours.'
          ]);
          return;
        }
        setPendingRecord(pending);
        const parsed = extractShareUrls({
          url: pending.url,
          text: pending.text,
          title: pending.title
        });
        setCandidateUrls(parsed.urls);
        setUrlInput(parsed.primaryUrl ?? '');
        setTitleInput(pending.title || '');
        setSharedText(parsed.sharedText);
        if (!parsed.primaryUrl && pending.text) {
          setNoteInput(pending.text);
        }
        setFileRefs(pending.fileRefs);
        if (pending.errors.length > 0) {
          setErrors(pending.errors);
        }

        const canAutoQuickSave =
          settings.quickSaveMode &&
          !quickSaveTriggeredRef.current &&
          pending.errors.length === 0 &&
          parsed.urls.length <= 1 &&
          (Boolean(parsed.primaryUrl) || Boolean(pending.text.trim()) || pending.fileRefs.length > 0);

        if (canAutoQuickSave) {
          const dup = parsed.primaryUrl
            ? await findDuplicateByUrl(parsed.primaryUrl, settings.stripTrackingParams)
            : null;
          if (!dup && !isAborted()) {
            quickSaveTriggeredRef.current = true;
            const autoItem = await createSavedItem({
              url: parsed.primaryUrl,
              title: pending.title || undefined,
              note: !parsed.primaryUrl ? pending.text : '',
              collectionId: settings.defaultCollectionId,
              sharedText: parsed.sharedText,
              sharedFiles: pending.fileRefs,
              source: 'quick-save',
              stripTrackingParams: settings.stripTrackingParams,
              enableExtraPlatforms: settings.enableExtraPlatforms
            });
            await deletePendingShare(pending.id, false);
            onSaved([autoItem], { quickSaved: true });
          } else if (dup && !isAborted() && parsed.primaryUrl) {
            setDuplicate({ forUrl: parsed.primaryUrl, item: dup });
          }
        }
      } else if (initialUrl || initialText || initialTitle) {
        const parsed = extractShareUrls({
          url: initialUrl,
          text: initialText,
          title: initialTitle
        });
        setCandidateUrls(parsed.urls);
        setUrlInput(parsed.primaryUrl ?? '');
        setTitleInput(initialTitle ?? '');
        setSharedText(parsed.sharedText);
        if (!parsed.primaryUrl && initialText) {
          setNoteInput(initialText);
        }
      } else if (settings.autoDetectClipboard && !initialFiles?.length) {
        const clipUrl = await readClipboardUrlIfGranted();
        if (clipUrl && !isAborted()) {
          setUrlInput(clipUrl);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [initialFiles, initialText, initialTitle, initialUrl, onSaved, pendingId]);

  useEffect(() => {
    if (!activeUrl) return;
    let active = true;
    void findDuplicateByUrl(activeUrl, stripTracking).then((dup) => {
      if (active) {
        setDuplicate(dup ? { forUrl: activeUrl, item: dup } : null);
      }
    });
    return () => {
      active = false;
    };
  }, [activeUrl, stripTracking]);

  const handleFileAttach = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const validation = validateSharedFiles(Array.from(fileList));
    if (validation.errors.length > 0) {
      setErrors(validation.errors);
    }
    const createdRefs: SharedFileRef[] = [];
    const now = new Date().toISOString();
    try {
      for (const entry of validation.valid) {
        const blobId = generateUuid();
        await db.fileBlobs.put({
          id: blobId,
          blob: entry.file,
          name: entry.name,
          mimeType: entry.mimeType,
          size: entry.size,
          createdAt: now
        });
        createdRefs.push({
          blobId,
          name: entry.name,
          mimeType: entry.mimeType,
          size: entry.size
        });
      }
      if (createdRefs.length > 0) {
        setFileRefs((prev) => [...prev, ...createdRefs]);
      }
    } catch {
      setErrors(['Storage quota exceeded while storing attached files.']);
    }
  };

  const addTag = () => {
    const clean = tagDraft.trim().toLowerCase();
    if (!clean || tags.includes(clean)) {
      setTagDraft('');
      return;
    }
    setTags((prev) => [...prev, clean]);
    setTagDraft('');
  };

  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        void commitSave();
      }}
    >
      {errors.length > 0 && (
        <div className="banner" role="alert">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {errors.map((err) => (
              <span key={err}>{err}</span>
            ))}
          </div>
          <button
            type="button"
            className="btn"
            style={{ minHeight: '36px' }}
            onClick={() => {
              setErrors([]);
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {activeDuplicate && (
        <div className="banner" role="status">
          <div>
            <strong>Already saved:</strong>{' '}
            <span>{activeDuplicate.nickname || activeDuplicate.title || activeDuplicate.domain}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {onOpenExisting && (
              <button
                type="button"
                className="btn"
                style={{ minHeight: '36px' }}
                onClick={() => {
                  onOpenExisting(activeDuplicate);
                }}
              >
                Open Existing
              </button>
            )}
            <button
              type="button"
              className="btn"
              style={{ minHeight: '36px' }}
              onClick={() => {
                void (async () => {
                  const mergedNote = [activeDuplicate.note, noteInput].filter(Boolean).join('\n');
                  const updated = await updateSavedItem(activeDuplicate.id, {
                    note: mergedNote,
                    nickname: nicknameInput || activeDuplicate.nickname
                  });
                  if (pendingRecord) {
                    await deletePendingShare(pendingRecord.id, true);
                  }
                  if (updated) {
                    onSaved([updated], { quickSaved: false });
                  }
                })();
              }}
            >
              Update Note
            </button>
            <button
              type="button"
              className="btn btn--primary"
              style={{ minHeight: '36px' }}
              onClick={() => {
                void commitSave({ ignoreDuplicate: true });
              }}
            >
              Save Anyway
            </button>
          </div>
        </div>
      )}

      {candidateUrls.length > 1 && (
        <div className="surface-card">
          <div className="field-label" style={{ marginBottom: '8px' }}>
            Multiple URLs detected ({candidateUrls.length})
          </div>
          <div className="form-stack" style={{ gap: '6px' }}>
            {candidateUrls.map((candidate) => (
              <label
                key={candidate}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '13px',
                  wordBreak: 'break-all'
                }}
              >
                <input
                  type="radio"
                  name="candidate-url"
                  checked={urlInput === candidate}
                  onChange={() => {
                    setUrlInput(candidate);
                  }}
                />
                <span>{candidate}</span>
              </label>
            ))}
          </div>
          <button
            type="button"
            className="btn"
            style={{ marginTop: '10px' }}
            disabled={saving}
            onClick={() => {
              void commitSave({ saveAll: true, ignoreDuplicate: true });
            }}
          >
            Save all {candidateUrls.length} as separate items
          </button>
        </div>
      )}

      <div className="preview-strip">
        <div className="preview-thumb">
          {fallbackThumb ? (
            <img
              src={fallbackThumb}
              alt="Link preview"
              loading="lazy"
              onError={() => {
                setFailedThumbUrl(fallbackThumb);
              }}
            />
          ) : (
            <Icon name={platformMeta.icon} size={24} />
          )}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="badge">
            <Icon name={platformMeta.icon} size={14} />
            <span>{platformMeta.label}</span>
          </div>
          <div
            style={{
              marginTop: '4px',
              fontSize: '13px',
              color: 'var(--text-muted)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {activeUrl ? extractDomain(activeUrl) : fileRefs.length > 0 ? 'Attached files' : 'Text note'}
          </div>
        </div>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="save-url">
          Link URL (http/https, optional for notes/files)
        </label>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            id="save-url"
            className="input"
            type="text"
            inputMode="url"
            placeholder="https://... or paste text containing a link"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => {
              void readClipboardTextOnGesture().then((txt) => {
                if (!txt) {
                  setErrors(['Clipboard is empty or blocked by browser permissions.']);
                  return;
                }
                const parsed = extractShareUrls({ text: txt });
                if (parsed.primaryUrl) {
                  setCandidateUrls(parsed.urls);
                  setUrlInput(parsed.primaryUrl);
                  setSharedText(parsed.sharedText);
                } else {
                  setNoteInput(txt);
                }
              });
            }}
          >
            <Icon name="copy" size={16} />
            <span>Paste</span>
          </button>
        </div>
      </div>

      <div className="field-row">
        <div className="field">
          <label className="field-label" htmlFor="save-nickname">
            Nickname (Primary Title)
          </label>
          <input
            id="save-nickname"
            className="input"
            type="text"
            placeholder="Custom short name"
            value={nicknameInput}
            onChange={(e) => {
              setNicknameInput(e.target.value);
            }}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="save-title">
            Original Title
          </label>
          <input
            id="save-title"
            className="input"
            type="text"
            placeholder="Auto-filled from page or domain"
            value={titleInput}
            onChange={(e) => {
              setTitleInput(e.target.value);
            }}
          />
        </div>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="save-note">
          Note
        </label>
        <textarea
          id="save-note"
          className="textarea"
          placeholder="Add context, quote, or reminder..."
          value={noteInput}
          onChange={(e) => {
            setNoteInput(e.target.value);
          }}
        />
      </div>

      <div className="field-row">
        <div className="field">
          <label className="field-label" htmlFor="save-collection">
            Collection
          </label>
          <select
            id="save-collection"
            className="select"
            value={collectionId}
            onChange={(e) => {
              setCollectionId(e.target.value);
            }}
          >
            <option value="">None</option>
            {collections.map((col) => (
              <option key={col.id} value={col.id}>
                {col.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="save-platform">
            Category Override
          </label>
          <select
            id="save-platform"
            className="select"
            value={effectivePlatform}
            onChange={(e) => {
              setPlatformOverride(e.target.value as PlatformId);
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
        <label className="field-label" htmlFor="save-tags">
          Tags
        </label>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            id="save-tags"
            className="input"
            list="zipper-tags-datalist"
            placeholder="Add tag and press Enter"
            value={tagDraft}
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
        <datalist id="zipper-tags-datalist">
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

      <div className="field">
        <label className="field-label" htmlFor="save-files">
          Attach Files (images, video, txt, pdf — max 25 MB/file)
        </label>
        <input
          id="save-files"
          type="file"
          multiple
          accept="image/*,video/*,text/plain,application/pdf"
          onChange={(e) => {
            void handleFileAttach(e.target.files);
          }}
        />
        {fileRefs.length > 0 && (
          <div className="tag-list">
            {fileRefs.map((ref) => (
              <span key={ref.blobId} className="tag-chip">
                {ref.name} ({formatBytes(ref.size)})
              </span>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Keep in Inbox & Close
          </button>
        )}
        <button type="submit" className="btn btn--primary" disabled={saving}>
          <Icon name="check" size={16} />
          <span>{saving ? 'Saving...' : 'Save'}</span>
        </button>
      </div>
    </form>
  );
}
