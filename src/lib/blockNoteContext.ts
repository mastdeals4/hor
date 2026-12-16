import type { BlogFaqItem } from '../types/blog';

export interface ExtractedBlockContext {
  index: number;
  id: string;
  type: string;
  level?: number;
  text: string;
  links: { text: string; href: string }[];
  imageUrl?: string;
  imageCaption?: string;
}

export interface ExtractedArticleContext {
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  tags: string[];
  siteSlug: string;
  blocks: ExtractedBlockContext[];
  seo: {
    seoTitle: string;
    metaDescription: string;
    focusKeywords: string[];
    canonicalUrl: string;
    ogTitle: string;
    ogDescription: string;
  };
  faqs: BlogFaqItem[];
  plainText: string;
}

interface RawInlineNode {
  type?: string;
  text?: string;
  href?: string;
  content?: RawInlineNode[];
}

interface RawBlockNode {
  id?: string;
  type?: string;
  props?: Record<string, unknown>;
  content?: RawInlineNode[] | { type?: string; rows?: { cells?: RawInlineNode[][][] }[] };
  children?: RawBlockNode[];
}

function extractInlineTextAndLinks(nodes: unknown): {
  text: string;
  links: { text: string; href: string }[];
} {
  if (!Array.isArray(nodes)) return { text: '', links: [] };
  const parts: string[] = [];
  const links: { text: string; href: string }[] = [];

  for (const node of nodes as RawInlineNode[]) {
    if (!node) continue;
    if (node.type === 'link' && node.href) {
      const inner = extractInlineTextAndLinks(node.content || []);
      parts.push(inner.text);
      links.push({ text: inner.text, href: node.href });
    } else if (typeof node.text === 'string') {
      parts.push(node.text);
    } else if (Array.isArray(node.content)) {
      const inner = extractInlineTextAndLinks(node.content);
      parts.push(inner.text);
      links.push(...inner.links);
    }
  }
  return { text: parts.join(''), links };
}

function extractTableText(content: unknown): string {
  if (!content || typeof content !== 'object') return '';
  const rows = (content as { rows?: { cells?: unknown[][] }[] }).rows;
  if (!Array.isArray(rows)) return '';
  return rows
    .map((row) =>
      (row.cells || [])
        .map((cell) => extractInlineTextAndLinks(cell).text)
        .join(' | ')
    )
    .join('\n');
}

export function extractArticleContext(params: {
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  tags: string[];
  siteSlug: string;
  contentJson: unknown[];
  seoTitle: string;
  metaDescription: string;
  focusKeywords: string[];
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  faqs: BlogFaqItem[];
}): ExtractedArticleContext {
  const blocks: ExtractedBlockContext[] = [];
  const plainParts: string[] = [];

  const walk = (nodes: RawBlockNode[]) => {
    for (const b of nodes) {
      if (!b || typeof b !== 'object') continue;
      const type = b.type || 'paragraph';
      const id = b.id || `block-${blocks.length}`;
      const props = b.props || {};

      if (type === 'image') {
        const imageUrl = typeof props.url === 'string' ? props.url : '';
        const imageCaption = typeof props.caption === 'string' ? props.caption : '';
        blocks.push({
          index: blocks.length,
          id,
          type,
          text: imageCaption,
          links: [],
          imageUrl,
          imageCaption,
        });
      } else if (type === 'table') {
        const text = extractTableText(b.content);
        blocks.push({ index: blocks.length, id, type, text, links: [] });
        if (text) plainParts.push(text);
      } else {
        const { text, links } = extractInlineTextAndLinks(b.content);
        const level =
          type === 'heading' && typeof props.level === 'number' ? props.level : undefined;
        blocks.push({
          index: blocks.length,
          id,
          type,
          level,
          text,
          links,
        });
        if (text.trim()) plainParts.push(text.trim());
      }

      if (Array.isArray(b.children) && b.children.length > 0) {
        walk(b.children);
      }
    }
  };

  if (Array.isArray(params.contentJson)) {
    walk(params.contentJson as RawBlockNode[]);
  }

  return {
    title: params.title,
    slug: params.slug,
    excerpt: params.excerpt,
    category: params.category,
    tags: params.tags,
    siteSlug: params.siteSlug,
    blocks,
    seo: {
      seoTitle: params.seoTitle,
      metaDescription: params.metaDescription,
      focusKeywords: params.focusKeywords,
      canonicalUrl: params.canonicalUrl,
      ogTitle: params.ogTitle,
      ogDescription: params.ogDescription,
    },
    faqs: params.faqs,
    plainText: plainParts.join('\n\n').slice(0, 11000),
  };
}
