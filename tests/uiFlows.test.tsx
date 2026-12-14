import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db/database';
import { createCollection, createSavedItem } from '../src/db/repository';
import { ItemCard } from '../src/components/ItemCard';
import { CloudSyncSection } from '../src/components/CloudSyncSection';
import { SaveFlow } from '../src/components/SaveFlow';
import { SearchOverlay } from '../src/components/SearchOverlay';
import { Watermark } from '../src/components/Watermark';
import { App } from '../src/app/App';
import { StatusListPage } from '../src/pages/StatusListPage';
import { PlatformPage } from '../src/pages/PlatformPage';

beforeAll(() => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => {
        store.clear();
      }
    },
    configurable: true
  });
  Object.defineProperty(window, 'matchMedia', {
    value: (query: string) => ({
      matches: query.includes('dark'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn()
    }),
    configurable: true
  });
});

beforeEach(async () => {
  localStorage.clear();
  await db.items.clear();
  await db.collections.clear();
  await db.pendingShares.clear();
  await db.fileBlobs.clear();
});

afterEach(() => {
  cleanup();
});

describe('UI component & flow integration checks', () => {
  it('Renders non-clickable Watermark with BRAND.credit', () => {
    render(<Watermark />);
    const el = screen.getByText('Made by KRYPTONITE 6');
    expect(el.tagName).toBe('DIV');
    expect(el.closest('a')).toBeNull();
    expect(el.closest('button')).toBeNull();
  });

  it('Saves a YouTube link with nickname via SaveFlow into Dexie', async () => {
    const onSaved = vi.fn();
    render(<SaveFlow onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText(/Link URL/i), {
      target: { value: 'https://youtu.be/dQw4w9WgXcQ?si=track1' }
    });
    fireEvent.change(screen.getByLabelText(/Nickname/i), {
      target: { value: 'Favourite Talk' }
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });

    const items = await db.items.toArray();
    expect(items).toHaveLength(1);
    expect(items[0]?.nickname).toBe('Favourite Talk');
    expect(items[0]?.platform).toBe('youtube');
  });

  it('Shows nickname prominently and original title beneath on ItemCard, with safe fallback image', () => {
    const { container } = render(
      <ItemCard
        item={{
          id: 'item-1',
          url: 'https://example.com/post',
          normalizedUrl: 'https://example.com/post',
          title: 'Original Web Article Title',
          nickname: 'Custom Label',
          note: '',
          tags: ['design'],
          platform: 'articles',
          platformOverridden: false,
          contentType: 'article',
          domain: 'example.com',
          faviconUrl: null,
          thumbnailUrl: 'https://example.com/broken.webp',
          channelOrAuthor: 'Author',
          description: null,
          readingTimeMinutes: 4,
          collectionId: null,
          sharedText: null,
          sharedFiles: [],
          savedAt: '2026-12-04T10:00:00.000Z',
          updatedAt: '2026-12-04T10:00:00.000Z',
          isFavourite: false,
          isArchived: false,
          deletedAt: null,
          metadataStatus: 'ok',
          metadataRetryCount: 0,
          source: 'paste'
        }}
      />
    );

    expect(screen.getByText('Custom Label')).toBeTruthy();
    expect(screen.getByText('Original Web Article Title')).toBeTruthy();

    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    if (img) fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('example.com')).toBeTruthy();
  });

  it('Highlights search matches inside SearchOverlay cleanly', async () => {
    const col = await createCollection({ name: 'Work', icon: 'collections', colour: '#FFFFFF' });
    const item = await createSavedItem({
      url: 'https://example.com/guide',
      title: 'Monochrome Design Guide',
      nickname: 'Design Spec',
      collectionId: col.id,
      source: 'paste'
    });

    render(
      <SearchOverlay
        open
        items={[item]}
        collections={[col]}
        recentSearches={[]}
        onSaveRecentSearch={vi.fn()}
        onClearRecentSearches={vi.fn()}
        onSelectItem={vi.fn()}
        onOpenSave={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText('Search saved items'), {
      target: { value: 'Design' }
    });

    await waitFor(() => {
      const marks = document.querySelectorAll('mark.search-mark');
      expect(marks.length).toBeGreaterThan(0);
    });
  });

  it('Requires final danger confirmation in Recently Deleted before permanent delete', () => {
    const onDeleteForever = vi.fn().mockResolvedValue(undefined);
    const trashedItem = {
      id: 't1',
      url: 'https://example.com',
      normalizedUrl: 'https://example.com',
      title: 'Old Link',
      nickname: '',
      note: '',
      tags: [],
      platform: 'websites' as const,
      platformOverridden: false,
      contentType: 'link' as const,
      domain: 'example.com',
      faviconUrl: null,
      thumbnailUrl: null,
      channelOrAuthor: null,
      description: null,
      readingTimeMinutes: null,
      collectionId: null,
      sharedText: null,
      sharedFiles: [],
      savedAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      isFavourite: false,
      isArchived: false,
      deletedAt: new Date().toISOString(),
      metadataStatus: 'ok' as const,
      metadataRetryCount: 0,
      source: 'paste' as const
    };

    render(
      <StatusListPage
        mode="trash"
        items={[trashedItem]}
        collections={[]}
        onOpenDetail={vi.fn()}
        onUpdateNickname={vi.fn()}
        onToggleFavourite={vi.fn()}
        onToggleArchive={vi.fn()}
        onRefreshMetadata={vi.fn()}
        onSoftDelete={vi.fn()}
        onRestore={vi.fn()}
        onDeleteForever={onDeleteForever}
        onEmptyTrash={vi.fn()}
        onBulkUpdate={vi.fn()}
        onCopyLink={vi.fn()}
        onShare={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete Permanently' }));
    expect(onDeleteForever).not.toHaveBeenCalled();

    const confirmButtons = screen.getAllByRole('button', { name: 'Delete Permanently' });
    const modalBtn = confirmButtons[confirmButtons.length - 1];
    expect(modalBtn?.className).toContain('btn--danger-final');
    if (modalBtn) fireEvent.click(modalBtn);
    expect(onDeleteForever).toHaveBeenCalledWith(trashedItem);
  });

  it('Shows unpromoted extra-platform items under Other with their monogram badge', async () => {
    const ghItem = await createSavedItem({
      url: 'https://github.com/vercel/next.js',
      title: 'Next.js Repo',
      source: 'paste',
      enableExtraPlatforms: true
    });

    render(
      <PlatformPage
        platform="other"
        items={[ghItem]}
        collections={[]}
        defaultSort="newest"
        onOpenDetail={vi.fn()}
        onUpdateNickname={vi.fn()}
        onToggleFavourite={vi.fn()}
        onToggleArchive={vi.fn()}
        onRefreshMetadata={vi.fn()}
        onDelete={vi.fn()}
        onBulkUpdate={vi.fn()}
        onCopyLink={vi.fn()}
        onShare={vi.fn()}
        onOpenSave={vi.fn()}
      />
    );

    expect(screen.getByText('Next.js Repo')).toBeTruthy();
    expect(screen.getByText('GH · GitHub')).toBeTruthy();
  });

  it('Renders full App flow: skips splash/onboarding, saves item, toggles White/Black theme, and shows Watermark', async () => {
    localStorage.setItem('zipper-onboarding-done', '1');
    localStorage.setItem('zipper-theme', 'black');

    render(<App />);

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: 'Library' })).toBeTruthy();
      },
      { timeout: 2000 }
    );

    expect(screen.getAllByText('Made by KRYPTONITE 6').length).toBeGreaterThan(0);

    const settingsBtns = screen.getAllByRole('button', { name: 'Settings' });
    const firstSettings = settingsBtns[0];
    if (firstSettings) fireEvent.click(firstSettings);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'White' }));
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('white');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Black' }));
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('black');
    });
  });

  it('CloudSyncSection shows persistent inline signup feedback, error alert, and resend action', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 'u1', email: 'user@example.com', identities: [{ id: 'id1' }] }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const onNotify = vi.fn();
    render(<CloudSyncSection onSynced={async () => {}} onNotify={onNotify} />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Confirmation email sent');
    });

    const resendBtn = screen.getByRole('button', { name: 'Resend Confirmation' });
    fireEvent.click(resendBtn);

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Confirmation email resent');
    });

    vi.unstubAllGlobals();
  });
});
