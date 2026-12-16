import DOMPurify from 'dompurify';

const SAFE_IFRAME_PREFIXES = [
  'https://www.youtube.com/embed/',
  'https://www.youtube-nocookie.com/embed/',
  'https://player.vimeo.com/video/',
];

function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeIframeSrc(src: string): boolean {
  const trimmed = src.trim();
  return SAFE_IFRAME_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

export function sanitizeBlogHtml(html: string): string {
  if (!html) return '';

  const clean = DOMPurify.sanitize(html, {
    ADD_TAGS: ['iframe', 'figure', 'figcaption', 'video', 'source'],
    ADD_ATTR: [
      'allow',
      'allowfullscreen',
      'frameborder',
      'scrolling',
      'controls',
      'data-text-alignment',
      'data-content-type',
      'data-url',
      'data-caption',
      'data-preview-width',
      'style',
      'target',
      'rel',
    ],
    ALLOW_DATA_ATTR: true,
    FORBID_TAGS: ['script', 'style', 'object', 'embed', 'form', 'input'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus'],
  });

  // DOM-based post-pass to strip unsafe URLs (javascript:, data: base64 images, untrusted iframes)
  if (typeof DOMParser === 'undefined') {
    return clean;
  }

  const doc = new DOMParser().parseFromString(clean, 'text/html');

  doc.querySelectorAll('a').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (!isSafeHttpUrl(href) && !href.startsWith('mailto:') && !href.startsWith('tel:') && !href.startsWith('#')) {
      a.removeAttribute('href');
    } else if (a.getAttribute('target') === '_blank') {
      a.setAttribute('rel', 'noopener noreferrer');
    }
  });

  doc.querySelectorAll('img, video, source').forEach((el) => {
    const src = el.getAttribute('src') || '';
    if (!isSafeHttpUrl(src)) {
      el.remove();
    }
  });

  doc.querySelectorAll('iframe').forEach((iframe) => {
    const src = iframe.getAttribute('src') || '';
    if (!isSafeIframeSrc(src)) {
      iframe.remove();
    }
  });

  return doc.body.innerHTML;
}

export function hasBase64Image(contentJson: unknown[], contentHtml: string): boolean {
  const pattern = /data:image\/[a-z0-9.+-]+;base64,/i;
  if (pattern.test(contentHtml)) return true;
  if (pattern.test(JSON.stringify(contentJson || []))) return true;
  return false;
}

export function extractPlainTextFromHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function calculateReadingTimeMinutes(htmlOrText: string): number {
  const plain = extractPlainTextFromHtml(htmlOrText);
  if (!plain) return 1;
  const words = plain.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function hasNonEmptyContent(contentJson: unknown[], contentHtml: string): boolean {
  const plain = extractPlainTextFromHtml(contentHtml);
  if (plain.length > 0) return true;
  if (/<img\b|<video\b|<iframe\b/i.test(contentHtml)) return true;
  const jsonStr = JSON.stringify(contentJson || []);
  return /"type"\s*:\s*"image"|"type"\s*:\s*"video"|"type"\s*:\s*"file"/.test(jsonStr);
}
