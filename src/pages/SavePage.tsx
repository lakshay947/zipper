import { navigateTo } from '../app/router';
import type { SavedItem } from '../db/schema';
import { SaveFlow } from '../components/SaveFlow';

interface SavePageProps {
  pendingId?: string;
  shareError?: string;
  url?: string;
  title?: string;
  text?: string;
  onSaved: (items: SavedItem[], options: { quickSaved: boolean }) => void;
}

export function SavePage({
  pendingId,
  shareError,
  url,
  title,
  text,
  onSaved
}: SavePageProps) {
  return (
    <section aria-labelledby="save-page-heading">
      <header className="page-header">
        <div>
          <h1 id="save-page-heading" className="page-title">
            Save to ZIPPER
          </h1>
          <p className="page-subtitle">
            Instant offline save; metadata enriches in the background.
          </p>
        </div>
      </header>

      <div className="surface-card">
        <SaveFlow
          pendingId={pendingId}
          shareError={shareError}
          initialUrl={url}
          initialTitle={title}
          initialText={text}
          source={pendingId ? 'share' : url ? 'bookmarklet' : 'paste'}
          onSaved={onSaved}
          onOpenExisting={() => {
            navigateTo({ name: 'all' });
          }}
          onCancel={() => {
            navigateTo({ name: 'home' });
          }}
        />
      </div>
    </section>
  );
}
