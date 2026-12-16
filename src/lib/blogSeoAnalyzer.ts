import { calculateReadingTimeMinutes, extractPlainTextFromHtml } from './blogSanitize';
import { buildArticleSchemaJson, buildFaqSchemaJson, slugify } from '../services/blogService';
import type { BlogFaqItem } from '../types/blog';

export type SeoAssessmentGroup = 'technical' | 'content' | 'intent' | 'aeo';

export interface SeoCheckItem {
  id: string;
  group: SeoAssessmentGroup;
  category: 'technical' | 'editorial';
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface SeoAnalysisReport {
  score: number;
  grade: 'Strong' | 'Needs Improvement' | 'Incomplete';
  wordCount: number;
  readingTimeMinutes: number;
  primaryKeyword: string;
  secondaryKeywords: string[];
  searchIntent: string;
  suggestedSlug: string;
  suggestedSeoTitle: string;
  suggestedMetaDescription: string;
  checks: SeoCheckItem[];
  articleSchema: Record<string, unknown>;
  faqSchema: Record<string, unknown> | null;
  schemaValid: boolean;
}

export interface SeoAnalysisInput {
  title: string;
  slug: string;
  excerpt: string;
  contentHtml: string;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  seoTitle: string;
  metaDescription: string;
  focusKeywords: string[];
  tags: string[];
  faqs: BlogFaqItem[];
  siteDomain?: string;
  authorName?: string;
  existingTitles?: string[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'into', 'how',
  'what', 'when', 'where', 'which', 'about', 'best', 'guide', 'tips', 'are',
  'can', 'you', 'use', 'using', 'why', 'its', 'their', 'have', 'will', 'more',
]);

function detectSearchIntent(title: string): string {
  const t = title.toLowerCase();
  if (/^(how|steps|guide|way|ways|tips)\b|\bhow to\b/.test(t)) return 'Informational / How-To Guide';
  if (/\b(vs|versus|compare|comparison|difference|best)\b/.test(t)) return 'Commercial Investigation / Comparison';
  if (/\b(buy|price|shop|order|store|benefits of)\b/.test(t)) return 'Commercial / Product Education';
  return 'Informational / Educational';
}

function extractTopKeywords(text: string, limit = 5): string[] {
  const counts = new Map<string, number>();
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w));
  for (const w of words) {
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([w]) => w);
}

export function analyzeBlogContent(input: SeoAnalysisInput): SeoAnalysisReport {
  const plainText = extractPlainTextFromHtml(input.contentHtml);
  const words = plainText ? plainText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const readingTimeMinutes = calculateReadingTimeMinutes(plainText);

  const primaryKeyword =
    input.focusKeywords[0]?.trim() ||
    extractTopKeywords(input.title, 1)[0] ||
    '';
  const secondaryKeywords = Array.from(
    new Set([
      ...input.focusKeywords.slice(1),
      ...input.tags,
      ...extractTopKeywords(plainText, 5),
    ])
  )
    .filter((k) => k && k.toLowerCase() !== primaryKeyword.toLowerCase())
    .slice(0, 6);

  const checks: SeoCheckItem[] = [];

  // 1. SEO Title
  const effectiveSeoTitle = (input.seoTitle || input.title).trim();
  if (!effectiveSeoTitle) {
    checks.push({
      id: 'seo-title',
      group: 'technical',
      category: 'technical',
      label: 'SEO Title',
      status: 'fail',
      detail: 'Missing title. Add a clear 50–60 character SEO title.',
    });
  } else if (effectiveSeoTitle.length < 30 || effectiveSeoTitle.length > 65) {
    checks.push({
      id: 'seo-title',
      group: 'technical',
      category: 'technical',
      label: 'SEO Title Length',
      status: 'warn',
      detail: `${effectiveSeoTitle.length} chars (recommended 50–60 chars to avoid search truncation).`,
    });
  } else {
    checks.push({
      id: 'seo-title',
      group: 'technical',
      category: 'technical',
      label: 'SEO Title Length',
      status: 'pass',
      detail: `${effectiveSeoTitle.length} chars — optimal length.`,
    });
  }

  // 2. Meta Description
  const effectiveMeta = (input.metaDescription || input.excerpt).trim();
  if (!effectiveMeta) {
    checks.push({
      id: 'meta-desc',
      group: 'technical',
      category: 'technical',
      label: 'Meta Description',
      status: 'fail',
      detail: 'Missing meta description or excerpt. Add 120–155 characters summarizing the article.',
    });
  } else if (effectiveMeta.length < 90 || effectiveMeta.length > 160) {
    checks.push({
      id: 'meta-desc',
      group: 'technical',
      category: 'technical',
      label: 'Meta Description Length',
      status: 'warn',
      detail: `${effectiveMeta.length} chars (recommended 120–155 chars).`,
    });
  } else {
    checks.push({
      id: 'meta-desc',
      group: 'technical',
      category: 'technical',
      label: 'Meta Description Length',
      status: 'pass',
      detail: `${effectiveMeta.length} chars — optimal snippet length.`,
    });
  }

  // 3. URL Slug
  const cleanSlug = (input.slug || '').trim();
  if (!cleanSlug || cleanSlug === 'untitled-article') {
    checks.push({
      id: 'slug',
      group: 'technical',
      category: 'technical',
      label: 'URL Slug',
      status: 'warn',
      detail: 'Set a concise, keyword-relevant URL slug.',
    });
  } else if (cleanSlug.length > 75) {
    checks.push({
      id: 'slug',
      group: 'technical',
      category: 'technical',
      label: 'URL Slug',
      status: 'warn',
      detail: `Slug is ${cleanSlug.length} chars; shorter slugs (< 60 chars) are cleaner.`,
    });
  } else {
    checks.push({
      id: 'slug',
      group: 'technical',
      category: 'technical',
      label: 'URL Slug',
      status: 'pass',
      detail: `/${cleanSlug}`,
    });
  }

  // 4. Heading Structure
  const h2Matches = input.contentHtml.match(/<h2\b/gi) || [];
  const h3Matches = input.contentHtml.match(/<h3\b/gi) || [];
  if (h2Matches.length === 0) {
    checks.push({
      id: 'headings',
      group: 'technical',
      category: 'technical',
      label: 'Heading Hierarchy',
      status: wordCount > 250 ? 'warn' : 'fail',
      detail: 'No H2 subheadings found. Break content into scannable H2/H3 sections.',
    });
  } else {
    checks.push({
      id: 'headings',
      group: 'technical',
      category: 'technical',
      label: 'Heading Hierarchy',
      status: 'pass',
      detail: `${h2Matches.length} H2 and ${h3Matches.length} H3 headings detected.`,
    });
  }

  // 5. Image Alt Text
  const imgTags = input.contentHtml.match(/<img\b[^>]*>/gi) || [];
  const missingInlineAlt = imgTags.filter((tag) => !/\balt\s*=\s*["'][^"']+["']/i.test(tag)).length;
  if (input.coverImageUrl && !input.coverImageAlt?.trim()) {
    checks.push({
      id: 'alt-text',
      group: 'technical',
      category: 'technical',
      label: 'Image Alt Text',
      status: 'warn',
      detail: 'Cover image is missing alt text. Add descriptive alt text for accessibility & image SEO.',
    });
  } else if (missingInlineAlt > 0) {
    checks.push({
      id: 'alt-text',
      group: 'technical',
      category: 'technical',
      label: 'Image Alt Text',
      status: 'warn',
      detail: `${missingInlineAlt} inline image(s) missing alt text/caption.`,
    });
  } else {
    checks.push({
      id: 'alt-text',
      group: 'technical',
      category: 'technical',
      label: 'Image Alt Text',
      status: 'pass',
      detail: 'All images have descriptive alt text.',
    });
  }

  // 6. Topic-Based Content Completeness (not arbitrary word count)
  const hasIntroAndSections = wordCount >= 120 && h2Matches.length >= 1;
  if (!hasIntroAndSections) {
    checks.push({
      id: 'completeness',
      group: 'content',
      category: 'editorial',
      label: 'Topic Coverage & Structure',
      status: 'warn',
      detail: 'Include a clear introduction, at least one H2 section, and practical takeaways covering the topic.',
    });
  } else {
    checks.push({
      id: 'completeness',
      group: 'content',
      category: 'editorial',
      label: 'Topic Coverage & Structure',
      status: 'pass',
      detail: `Well-structured coverage (${wordCount} words, ${h2Matches.length} main section(s)).`,
    });
  }

  // 7. Links (Internal / External)
  const linkCount = (input.contentHtml.match(/<a\b[^>]*href=/gi) || []).length;
  if (linkCount === 0) {
    checks.push({
      id: 'links',
      group: 'content',
      category: 'editorial',
      label: 'Internal & Reference Links',
      status: 'warn',
      detail: 'No links found. Link to relevant pages on this website or verifiable references.',
    });
  } else {
    checks.push({
      id: 'links',
      group: 'content',
      category: 'editorial',
      label: 'Internal & Reference Links',
      status: 'pass',
      detail: `${linkCount} link(s) included.`,
    });
  }

  // 8. Search Intent & Keyword Relevance
  const kwLower = primaryKeyword.toLowerCase();
  const inTitle = kwLower ? input.title.toLowerCase().includes(kwLower) : false;
  const inBody = kwLower ? plainText.toLowerCase().includes(kwLower) : false;
  if (!kwLower) {
    checks.push({
      id: 'keyword-relevance',
      group: 'intent',
      category: 'editorial',
      label: 'Primary Keyword & Intent',
      status: 'warn',
      detail: 'Add a focus keyword to evaluate search intent alignment.',
    });
  } else if (inTitle && inBody) {
    checks.push({
      id: 'keyword-relevance',
      group: 'intent',
      category: 'editorial',
      label: 'Primary Keyword & Intent',
      status: 'pass',
      detail: `"${primaryKeyword}" appears naturally in title and body.`,
    });
  } else {
    checks.push({
      id: 'keyword-relevance',
      group: 'intent',
      category: 'editorial',
      label: 'Primary Keyword & Intent',
      status: 'warn',
      detail: `Ensure "${primaryKeyword}" appears naturally in the title and main content (avoid stuffing).`,
    });
  }

  // 9. FAQ & Answer-Engine Readiness
  const validFaqs = input.faqs.filter((f) => f.question.trim() && f.answer.trim());
  const hasListsOrTables = /<(ul|ol|table)\b/i.test(input.contentHtml);
  if (validFaqs.length === 0) {
    checks.push({
      id: 'faq-aeo',
      group: 'aeo',
      category: 'editorial',
      label: 'FAQ & AI Answer Readiness',
      status: 'warn',
      detail: 'Add 2–4 concise Q&A pairs to generate FAQPage schema and improve AI answer extraction.',
    });
  } else {
    checks.push({
      id: 'faq-aeo',
      group: 'aeo',
      category: 'editorial',
      label: 'FAQ & AI Answer Readiness',
      status: 'pass',
      detail: `${validFaqs.length} FAQ(s) ready${hasListsOrTables ? ' + structured lists/tables present' : ''}.`,
    });
  }

  // 10. Excerpt / Direct Answer Summary
  if (!input.excerpt.trim()) {
    checks.push({
      id: 'aeo-summary',
      group: 'aeo',
      category: 'editorial',
      label: 'Direct Answer Summary (Excerpt)',
      status: 'warn',
      detail: 'Add a concise 1–2 sentence excerpt so readers and AI engines immediately grasp the takeaway.',
    });
  } else {
    checks.push({
      id: 'aeo-summary',
      group: 'aeo',
      category: 'editorial',
      label: 'Direct Answer Summary (Excerpt)',
      status: 'pass',
      detail: 'Clear summary excerpt provided.',
    });
  }

  // 11. Unsupported Claims Warning
  if (/\b(100%\s*guaranteed|miracle\s*cure|instant\s*cure|scientifically\s*proven\s*to\s*cure)\b/i.test(plainText)) {
    checks.push({
      id: 'claims',
      group: 'content',
      category: 'editorial',
      label: 'Factual & Claim Safety',
      status: 'warn',
      detail: 'Detected absolute/guaranteed claim phrasing. Prefer balanced, factual guidance.',
    });
  } else {
    checks.push({
      id: 'claims',
      group: 'content',
      category: 'editorial',
      label: 'Factual & Claim Safety',
      status: 'pass',
      detail: 'No exaggerated guarantee phrases detected.',
    });
  }

  // 12. Duplicate Title Check
  const normalizedTitle = input.title.trim().toLowerCase();
  const hasDuplicateTitle = (input.existingTitles || []).some(
    (t) => t.trim().toLowerCase() === normalizedTitle && normalizedTitle.length > 0
  );
  if (hasDuplicateTitle) {
    checks.push({
      id: 'duplicate',
      group: 'technical',
      category: 'technical',
      label: 'Duplicate Title Check',
      status: 'warn',
      detail: 'Another article on this site has the exact same title. Differentiate the angle or title.',
    });
  }

  const articleSchema = buildArticleSchemaJson({
    title: input.title,
    excerpt: input.excerpt,
    cover_image_url: input.coverImageUrl,
    author_name: input.authorName,
    siteDomain: input.siteDomain,
    slug: cleanSlug,
  });
  const faqSchema = buildFaqSchemaJson(validFaqs);
  const schemaValid = Boolean(input.title.trim() && cleanSlug);

  const passCount = checks.filter((c) => c.status === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const score = Math.round(((passCount + warnCount * 0.4) / Math.max(1, checks.length)) * 100);
  const grade = score >= 80 ? 'Strong' : score >= 55 ? 'Needs Improvement' : 'Incomplete';

  return {
    score,
    grade,
    wordCount,
    readingTimeMinutes,
    primaryKeyword,
    secondaryKeywords,
    searchIntent: detectSearchIntent(input.title),
    suggestedSlug: slugify(input.title || input.slug),
    suggestedSeoTitle: input.title.trim().slice(0, 60),
    suggestedMetaDescription: (input.excerpt || plainText).trim().slice(0, 155),
    checks,
    articleSchema,
    faqSchema,
    schemaValid,
  };
}
