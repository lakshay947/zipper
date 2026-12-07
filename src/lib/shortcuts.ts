export function buildDesktopBookmarklet(origin: string): string {
  const safeOrigin = origin.replace(/\/+$/, '');
  const code = `javascript:(()=>{var u=encodeURIComponent(location.href);var t=encodeURIComponent(document.title||'');window.open('${safeOrigin}/save?url='+u+'&title='+t,'_blank','noopener');})();`;
  return code;
}

export function buildAppleShortcutDeepLinkTemplate(origin: string): string {
  const safeOrigin = origin.replace(/\/+$/, '');
  return `${safeOrigin}/save?url=[Shortcut Input URL]&title=[Page Title]`;
}

export function isIosSafariBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  const isStandalone =
    'standalone' in navigator &&
    Boolean((navigator as { standalone?: boolean }).standalone);
  return isIos && !isStandalone;
}
