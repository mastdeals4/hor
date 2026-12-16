export type BlogPostStatus = 'draft' | 'published' | 'scheduled' | 'archived';

export interface ContentSite {
  id: string;
  name: string;
  slug: string;
  domain: string;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BlogFaqItem {
  question: string;
  answer: string;
}

export interface BlogPost {
  id: string;
  site_id: string;
  site?: ContentSite;
  title: string;
  slug: string;
  excerpt: string;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  content_json: unknown[];
  content_html: string;
  category: string;
  tags: string[];
  author_name: string;
  author_id: string | null;
  seo_title: string | null;
  meta_description: string | null;
  focus_keywords: string[];
  canonical_url: string | null;
  og_title: string | null;
  og_description: string | null;
  og_image_url: string | null;
  reading_time_minutes: number;
  faq_json: BlogFaqItem[];
  schema_json: Record<string, unknown>;
  status: BlogPostStatus;
  is_published: boolean;
  published_at: string | null;
  scheduled_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlogPostInput {
  id?: string;
  site_id: string;
  title: string;
  slug: string;
  excerpt: string;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  content_json: unknown[];
  content_html: string;
  category: string;
  tags: string[];
  author_name: string;
  author_id?: string | null;
  seo_title: string | null;
  meta_description: string | null;
  focus_keywords: string[];
  canonical_url: string | null;
  og_title: string | null;
  og_description: string | null;
  og_image_url: string | null;
  reading_time_minutes?: number;
  faq_json: BlogFaqItem[];
  schema_json: Record<string, unknown>;
  status: BlogPostStatus;
}

export interface BlogSlugRedirect {
  id: string;
  site_id: string;
  old_slug: string;
  post_id: string;
  created_at: string;
}

export interface BlogPostRevision {
  id: string;
  post_id: string;
  revision_number: number;
  title: string;
  slug: string;
  excerpt: string;
  content_json: unknown[];
  content_html: string;
  seo_json: {
    seo_title?: string | null;
    meta_description?: string | null;
    focus_keywords?: string[];
    canonical_url?: string | null;
    og_title?: string | null;
    og_description?: string | null;
    og_image_url?: string | null;
  };
  changed_by: string | null;
  changed_by_name: string | null;
  created_at: string;
}

export interface BlogPostFilters {
  siteId?: string;
  status?: BlogPostStatus | 'all';
  category?: string;
  author?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

export type BlogPermissionKey =
  | 'view_dashboard'
  | 'create_articles'
  | 'edit_own_articles'
  | 'edit_all_articles'
  | 'publish_articles'
  | 'unpublish_articles'
  | 'delete_articles'
  | 'restore_revisions'
  | 'manage_seo'
  | 'manage_site_settings'
  | 'manage_permissions';

export interface BlogPermissions {
  user_id: string;
  can_view_dashboard: boolean;
  can_create_articles: boolean;
  can_edit_own_articles: boolean;
  can_edit_all_articles: boolean;
  can_publish_articles: boolean;
  can_unpublish_articles: boolean;
  can_delete_articles: boolean;
  can_restore_revisions: boolean;
  can_manage_seo: boolean;
  can_manage_site_settings: boolean;
  can_manage_permissions: boolean;
  allowed_site_slugs: string[];
  updated_at?: string;
}

export type BlogAiOperation =
  | 'status'
  | 'generate_article'
  | 'outline'
  | 'titles'
  | 'intro_conclusion'
  | 'faqs'
  | 'seo_audit'
  | 'rewrite'
  | 'improve'
  | 'expand'
  | 'shorten'
  | 'simplify'
  | 'change_tone'
  | 'improve_seo'
  | 'grammar'
  | 'caption_alt'
  | 'polish_article';

export interface BlogAiStatus {
  configured: boolean;
  available: boolean;
  providerId: string | null;
  providerName: string | null;
  selectedModel: string | null;
  connectionStatus?: 'untested' | 'connected' | 'failed';
  recommendedFreeProvider: string;
}

export interface BlogAiAssistRequest {
  operation?: BlogAiOperation;
  providerId?: string;
  topic?: string;
  selectedText?: string;
  fullContentText?: string;
  title?: string;
  siteName?: string;
  siteDomain?: string;
  category?: string;
  targetAudience?: string;
  keywords?: string[];
  length?: 'short' | 'medium' | 'long';
  tone?: string;
  articleContext?: Record<string, unknown>;
  siteProfile?: Record<string, unknown>;
}

export interface BlogPolishParagraphUpdate {
  block_id: string;
  block_type: string;
  original: string;
  improved: string;
  reason: string;
}

export interface BlogPolishSuggestion {
  writing_polish?: {
    paragraph_updates?: BlogPolishParagraphUpdate[];
    intro_suggestion?: string;
    conclusion_suggestion?: string;
    tone_summary?: string;
  };
  seo_aeo?: {
    primary_keyword?: string;
    secondary_keywords?: string[];
    search_intent?: string;
    seo_title?: string;
    meta_description?: string;
    suggested_slug?: string;
    og_title?: string;
    og_description?: string;
    og_image_recommendation?: string;
    missing_topics?: string[];
    heading_recommendations?: string[];
    aeo_readability_tips?: string[];
  };
  faqs?: Array<BlogFaqItem & { reason?: string }>;
  links_images?: {
    internal_links?: Array<{ anchor_text: string; url: string; reason: string }>;
    external_references?: Array<{ topic: string; note: string }>;
    image_suggestions?: Array<{
      block_id: string;
      image_url: string;
      current_caption: string;
      suggested_alt: string;
      suggested_caption: string;
    }>;
  };
  fact_check_notes?: string[];
}

export interface BlogAiSuggestion {
  title?: string;
  titles?: string[];
  excerpt?: string;
  headings?: string[];
  body_markdown?: string;
  introduction?: string;
  conclusion?: string;
  rewritten_text?: string;
  explanation?: string;
  caption?: string;
  alt_text?: string;
  seo_title?: string;
  meta_description?: string;
  suggested_slug?: string;
  primary_keyword?: string;
  secondary_keywords?: string[];
  search_intent?: string;
  heading_recommendations?: string[];
  missing_topics?: string[];
  internal_link_ideas?: string[];
  keyword_stuffing_warnings?: string[];
  weak_or_repetitive_notes?: string[];
  llm_readability_tips?: string[];
  recommended_schema?: string[];
  keywords?: string[];
  faqs?: BlogFaqItem[];
  fact_check_notes?: string[];
}

export interface BlogAiAssistResponse {
  operation: BlogAiOperation;
  provider: string;
  providerName?: string;
  modelUsed: string;
  billingMode: string;
  suggestion: BlogAiSuggestion;
}
