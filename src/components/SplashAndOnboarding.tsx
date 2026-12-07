import { useEffect, useState } from 'react';
import { BRAND } from '../config/brand';
import { Watermark } from './Watermark';

const ONBOARDING_KEY = 'zipper-onboarding-done';

function detectClientPlatform(): 'android' | 'ios' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function SplashScreen({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay = prefersReduced ? 80 : 380;
    const timer = window.setTimeout(onDone, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [onDone]);

  return (
    <div className="splash-screen" role="status" aria-label="Loading ZIPPER">
      <div />
      <div className="splash-center">
        <img
          src="/logo.webp"
          alt="ZIPPER logo"
          className="splash-logo"
          width={88}
          height={88}
        />
        <h1 style={{ margin: 0, fontSize: '26px', letterSpacing: '0.06em' }}>{BRAND.name}</h1>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '14px' }}>{BRAND.tagline}</p>
      </div>
      <Watermark />
    </div>
  );
}

export function shouldShowOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) !== '1';
  } catch {
    return false;
  }
}

export function markOnboardingDone(): void {
  try {
    localStorage.setItem(ONBOARDING_KEY, '1');
  } catch {
    // Ignore storage errors.
  }
}

export function OnboardingModal({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState(0);
  const clientPlatform = detectClientPlatform();

  const finish = () => {
    markOnboardingDone();
    onComplete();
  };

  const slides = [
    {
      title: 'Save anything. Find everything.',
      body: 'ZIPPER keeps your saved links, videos, posts, articles, images, and notes in one monochrome offline-first library on this device.'
    },
    {
      title:
        clientPlatform === 'android'
          ? 'Share from any Android app'
          : clientPlatform === 'ios'
            ? 'Saving on iPhone & iPad'
            : 'Fast saving on Desktop',
      body:
        clientPlatform === 'android'
          ? 'Install ZIPPER from Chrome ("Install app") so ZIPPER appears directly in your Android system Share menu for 2-tap saving.'
          : clientPlatform === 'ios'
            ? 'iOS Safari does not let web apps register in the system Share Sheet. Use the Paste Link button inside ZIPPER or install the ZIPPER Apple Shortcut from Settings.'
            : 'Press Ctrl/Cmd+V on Home to paste and save, drag links or files onto the window, or use Ctrl/Cmd+Shift+S for Quick Save.'
    },
    {
      title: 'Chronological & instant to search',
      body: 'Items are grouped by local day in All Saved, organized by platform and collections, and searchable offline with zero tracking.'
    }
  ];

  const current = slides[step] ?? slides[0];
  if (!current) return null;

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="modal-panel" style={{ textAlign: 'center' }}>
        <img
          src="/logo.webp"
          alt="ZIPPER logo"
          width={56}
          height={56}
          style={{ margin: '0 auto 12px', borderRadius: '12px' }}
        />
        <h2 id="onboarding-title" style={{ margin: '0 0 8px', fontSize: '20px' }}>
          {current.title}
        </h2>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '14px' }}>{current.body}</p>

        <div className="onboarding-steps" aria-hidden="true">
          {slides.map((s, idx) => (
            <span
              key={s.title}
              className={idx === step ? 'onboarding-dot onboarding-dot--active' : 'onboarding-dot'}
            />
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginTop: '20px' }}>
          <button type="button" className="btn" onClick={finish}>
            Skip
          </button>
          {step < slides.length - 1 ? (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                setStep((s) => s + 1);
              }}
            >
              Next
            </button>
          ) : (
            <button type="button" className="btn btn--primary" onClick={finish}>
              Start using ZIPPER
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
