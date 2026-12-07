export function sanitizeInlineText(input: unknown, maxLength = 300): string {
  if (typeof input !== 'string') return '';
  let cleaned = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      cleaned += input.charAt(i);
    } else {
      cleaned += ' ';
    }
  }
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function sanitizeMultilineText(input: unknown, maxLength = 5000): string {
  if (typeof input !== 'string') return '';
  let cleaned = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code === 10 || code === 13 || code === 9 || (code >= 32 && code !== 127)) {
      cleaned += input.charAt(i);
    }
  }
  return cleaned.replace(/\r\n?/g, '\n').trim().slice(0, maxLength);
}

export function stripHtmlTags(html: string): string {
  const decode = (s: string): string =>
    s
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code > 31 ? String.fromCodePoint(code) : '';
      })
      .replace(/&#(\d+);/gi, (_, dec: string) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code > 31 ? String.fromCodePoint(code) : '';
      });

  const stripTags = (s: string): string => s.replace(/<[^>]*>/g, ' ');
  return stripTags(decode(stripTags(html)));
}
