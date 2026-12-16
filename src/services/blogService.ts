import { supabase, getSessionWithRetry } from '../lib/supabase';
import {
  calculateReadingTimeMinutes,
  hasBase64Image,
  hasNonEmptyContent,
  sanitizeBlogHtml,
} from '../lib/blogSanitize';
import type {
  BlogAiAssistRequest,
  BlogAiAssistResponse,
  BlogAiStatus,
  BlogFaqItem,
  BlogPost,
  BlogPostFilters,
  BlogPostInput,
  BlogPostRevision,
  BlogSlugRedirect,
  ContentSite,
} from '../types/blog';

const BLOG_BUCKET = 'blog-images';
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'untitled-article';
}

export function buildArticleSchemaJson(post: {
  title: string;
  excerpt?: string;
  cover_image_url?: string | null;
  author_name?: string;
  published_at?: string | null;
  updated_at?: string;
  canonical_url?: string | null;
  siteDomain?: string;
  slug?: string;
}): Record<string, unknown> {
  const url =
    post.canonical_url ||
    (post.siteDomain && post.slug ? `https://${post.siteDomain}/blog/${post.slug}` : undefined);

  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.excerpt || '',
    image: post.cover_image_url ? [post.cover_image_url] : undefined,
    author: {
      '@type': 'Person',
      name: post.author_name || 'Prachi Fulfagar',
    },
    publisher: {
      '@type': 'Organization',
      name: post.siteDomain === 'prachifulfagar.com' ? 'Prachi Ful Fagar' : 'House of Remedies',
    },
    datePublished: post.published_at || undefined,
    dateModified: post.updated_at || undefined,
    mainEntityOfPage: url ? { '@type': 'WebPage', '@id': url } : undefined,
  };
}

export function buildFaqSchemaJson(faqs: BlogFaqItem[]): Record<string, unknown> | null {
  const valid = faqs.filter((f) => f.question.trim() && f.answer.trim());
  if (valid.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: valid.map((f) => ({
      '@type': 'Question',
      name: f.question.trim(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.answer.trim(),
      },
    })),
  };
}

export async function fetchContentSites(): Promise<ContentSite[]> {
  const { data, error } = await supabase
    .from('content_sites')
    .select('*')
    .eq('is_active', true)
    .order('name');
  if (error) throw error;
  return (data || []) as ContentSite[];
}

export async function fetchBlogPosts(
  filters: BlogPostFilters = {}
): Promise<{ posts: BlogPost[]; total: number }> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('blog_posts')
    .select('*, site:content_sites(*)', { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range(from, to);

  if (filters.siteId && filters.siteId !== 'all') {
    query = query.eq('site_id', filters.siteId);
  }
  if (filters.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  }
  if (filters.category && filters.category !== 'all') {
    query = query.eq('category', filters.category);
  }
  if (filters.author && filters.author !== 'all') {
    query = query.eq('author_name', filters.author);
  }
  if (filters.dateFrom) {
    query = query.gte('created_at', `${filters.dateFrom}T00:00:00.000Z`);
  }
  if (filters.dateTo) {
    query = query.lte('created_at', `${filters.dateTo}T23:59:59.999Z`);
  }
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim().replace(/[%_,]/g, '');
    if (q) {
      query = query.or(`title.ilike.%${q}%,slug.ilike.%${q}%`);
    }
  }

  const { data, error, count } = await query;
  if (error) throw error;
  return {
    posts: (data || []) as BlogPost[],
    total: count ?? 0,
  };
}

export async function fetchBlogPostById(id: string): Promise<BlogPost | null> {
  const { data, error } = await supabase
    .from('blog_posts')
    .select('*, site:content_sites(*)')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data as BlogPost | null) ?? null;
}

export async function fetchSlugRedirects(postId: string): Promise<BlogSlugRedirect[]> {
  const { data, error } = await supabase
    .from('blog_slug_redirects')
    .select('*')
    .eq('post_id', postId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as BlogSlugRedirect[];
}

export async function saveBlogPost(
  input: BlogPostInput,
  userId: string | null,
  changedByName?: string | null
): Promise<BlogPost> {
  const cleanHtml = sanitizeBlogHtml(input.content_html || '');
  if (hasBase64Image(input.content_json, cleanHtml)) {
    throw new Error('Base64 images are not allowed. Please upload images to Storage.');
  }
  if (input.status === 'published' && !hasNonEmptyContent(input.content_json, cleanHtml)) {
    throw new Error('Cannot publish an article with empty body content.');
  }

  const cleanSlug = slugify(input.slug || input.title);
  const readingTime = calculateReadingTimeMinutes(cleanHtml);
  const payload = {
    site_id: input.site_id,
    title: input.title.trim(),
    slug: cleanSlug,
    excerpt: input.excerpt.trim(),
    cover_image_url: input.cover_image_url || null,
    cover_image_alt: input.cover_image_alt || null,
    content_json: input.content_json,
    content_html: cleanHtml,
    category: input.category.trim(),
    tags: input.tags,
    author_name: input.author_name.trim() || 'Prachi Fulfagar',
    author_id: input.author_id ?? userId,
    seo_title: input.seo_title?.trim() || null,
    meta_description: input.meta_description?.trim() || null,
    focus_keywords: input.focus_keywords,
    canonical_url: input.canonical_url?.trim() || null,
    og_title: input.og_title?.trim() || null,
    og_description: input.og_description?.trim() || null,
    og_image_url: input.og_image_url?.trim() || null,
    reading_time_minutes: readingTime,
    faq_json: input.faq_json,
    schema_json: input.schema_json,
    status: input.status,
    updated_by: userId,
  };

  let saved: BlogPost;
  if (input.id) {
    const { data, error } = await supabase
      .from('blog_posts')
      .update(payload)
      .eq('id', input.id)
      .select('*, site:content_sites(*)')
      .single();
    if (error) throw error;
    saved = data as BlogPost;
  } else {
    const { data, error } = await supabase
      .from('blog_posts')
      .insert({ ...payload, created_by: userId })
      .select('*, site:content_sites(*)')
      .single();
    if (error) throw error;
    saved = data as BlogPost;
  }

  // Record a revision snapshot only if content/title/slug/SEO changed
  try {
    const seoSnapshot = {
      seo_title: saved.seo_title,
      meta_description: saved.meta_description,
      focus_keywords: saved.focus_keywords,
      canonical_url: saved.canonical_url,
      og_title: saved.og_title,
      og_description: saved.og_description,
      og_image_url: saved.og_image_url,
    };

    const { data: lastRev } = await supabase
      .from('blog_post_revisions')
      .select('revision_number, title, slug, excerpt, content_json, seo_json')
      .eq('post_id', saved.id)
      .order('revision_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const isIdentical =
      lastRev &&
      lastRev.title === saved.title &&
      lastRev.slug === saved.slug &&
      lastRev.excerpt === saved.excerpt &&
      JSON.stringify(lastRev.content_json) === JSON.stringify(saved.content_json) &&
      JSON.stringify(lastRev.seo_json) === JSON.stringify(seoSnapshot);

    if (!isIdentical) {
      const nextRev = (lastRev?.revision_number ?? 0) + 1;
      await supabase.from('blog_post_revisions').insert({
        post_id: saved.id,
        revision_number: nextRev,
        title: saved.title,
        slug: saved.slug,
        excerpt: saved.excerpt,
        content_json: saved.content_json,
        content_html: saved.content_html,
        seo_json: seoSnapshot,
        changed_by: userId,
        changed_by_name: changedByName || saved.author_name,
      });
    }
  } catch {
    // Non-blocking
  }

  return saved;
}

export async function fetchBlogRevisions(postId: string): Promise<BlogPostRevision[]> {
  const { data, error } = await supabase
    .from('blog_post_revisions')
    .select('*')
    .eq('post_id', postId)
    .order('revision_number', { ascending: false });
  if (error) throw error;
  return (data || []) as BlogPostRevision[];
}

export async function restoreBlogRevision(
  post: BlogPost,
  revision: BlogPostRevision,
  userId: string | null,
  changedByName?: string | null
): Promise<BlogPost> {
  const seo = revision.seo_json || {};
  return saveBlogPost(
    {
      id: post.id,
      site_id: post.site_id,
      title: revision.title,
      slug: revision.slug || post.slug,
      excerpt: revision.excerpt ?? post.excerpt,
      cover_image_url: post.cover_image_url,
      cover_image_alt: post.cover_image_alt,
      content_json: revision.content_json,
      content_html: revision.content_html,
      category: post.category,
      tags: post.tags,
      author_name: post.author_name,
      author_id: post.author_id,
      seo_title: seo.seo_title ?? post.seo_title,
      meta_description: seo.meta_description ?? post.meta_description,
      focus_keywords: seo.focus_keywords ?? post.focus_keywords,
      canonical_url: seo.canonical_url ?? post.canonical_url,
      og_title: seo.og_title ?? post.og_title,
      og_description: seo.og_description ?? post.og_description,
      og_image_url: seo.og_image_url ?? post.og_image_url,
      faq_json: post.faq_json,
      schema_json: post.schema_json,
      status: post.status,
    },
    userId,
    changedByName
  );
}

export async function publishBlogPost(id: string, userId: string | null): Promise<BlogPost> {
  const { data, error } = await supabase
    .from('blog_posts')
    .update({ status: 'published', updated_by: userId })
    .eq('id', id)
    .select('*, site:content_sites(*)')
    .single();
  if (error) throw error;
  return data as BlogPost;
}

export async function unpublishBlogPost(id: string, userId: string | null): Promise<BlogPost> {
  const { data, error } = await supabase
    .from('blog_posts')
    .update({ status: 'draft', updated_by: userId })
    .eq('id', id)
    .select('*, site:content_sites(*)')
    .single();
  if (error) throw error;
  return data as BlogPost;
}

export async function deleteBlogPost(id: string): Promise<void> {
  const { error } = await supabase.from('blog_posts').delete().eq('id', id);
  if (error) throw error;
}

export async function uploadBlogImage(
  file: File,
  siteSlug: string,
  articleId: string
): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Invalid image type. Only JPEG, PNG, WebP, and GIF are allowed.');
  }
  if (file.size > MAX_IMAGE_SIZE) {
    throw new Error('Image too large. Maximum file size is 5MB.');
  }

  const ext = (file.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
  const random = Math.random().toString(36).slice(2, 8);
  const safeSite = (siteSlug || 'general').replace(/[^a-z0-9-]/gi, '');
  const safeArticle = (articleId || 'draft').replace(/[^a-z0-9-]/gi, '');
  const path = `blog/${safeSite}/${safeArticle}/${Date.now()}_${random}.${ext}`;

  const { error } = await supabase.storage
    .from(BLOG_BUCKET)
    .upload(path, file, { upsert: false, contentType: file.type });

  if (error) {
    throw new Error(error.message || 'Failed to upload image.');
  }

  const { data } = supabase.storage.from(BLOG_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export function extractBlogImagePathsFromHtmlOrJson(
  coverUrl: string | null,
  ogUrl: string | null,
  contentHtml: string,
  contentJson: unknown[]
): Set<string> {
  const refs = new Set<string>();
  const marker = `/storage/v1/object/public/${BLOG_BUCKET}/`;
  const scan = (str: string) => {
    let idx = str.indexOf(marker);
    while (idx !== -1) {
      const rest = str.slice(idx + marker.length);
      const endMatch = rest.search(/["'\s<>)]/);
      const path = endMatch === -1 ? rest : rest.slice(0, endMatch);
      if (path) refs.add(decodeURIComponent(path));
      idx = str.indexOf(marker, idx + marker.length);
    }
  };
  if (coverUrl) scan(coverUrl);
  if (ogUrl) scan(ogUrl);
  if (contentHtml) scan(contentHtml);
  if (contentJson) scan(JSON.stringify(contentJson));
  return refs;
}

export async function fetchBlogAiStatus(): Promise<BlogAiStatus> {
  const session = await getSessionWithRetry();
  if (!session?.access_token) {
    return {
      configured: false,
      available: false,
      providerId: null,
      providerName: null,
      selectedModel: null,
      recommendedFreeProvider: 'groq',
    };
  }
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/blog-ai-assist`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ operation: 'status' }),
  });
  if (!res.ok) {
    return {
      configured: false,
      available: false,
      providerId: null,
      providerName: null,
      selectedModel: null,
      recommendedFreeProvider: 'groq',
    };
  }
  return (await res.json()) as BlogAiStatus;
}

export async function requestBlogAiAssist(
  payload: BlogAiAssistRequest
): Promise<BlogAiAssistResponse> {
  const session = await getSessionWithRetry();
  if (!session?.access_token) {
    throw new Error('Not authenticated. Please sign in again.');
  }

  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/blog-ai-assist`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  });

  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error || 'AI assistance request failed.');
  }
  return json as BlogAiAssistResponse;
}
