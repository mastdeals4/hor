import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  Save,
  Send,
  Archive,
  Trash2,
  Sparkles,
  Upload,
  X,
  Plus,
  Globe,
  Link2,
  History,
  Wand2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../ui/Toast';
import ConfirmDialog from '../ui/ConfirmDialog';
import BlockNoteArticleEditor, {
  type BlockNoteArticleEditorHandle,
} from './BlockNoteArticleEditor';
import BlogPreviewModal from './BlogPreviewModal';
import BlogAiAssistModal from './BlogAiAssistModal';
import BlogRevisionsModal from './BlogRevisionsModal';
import BlogSeoAnalysisPanel from './BlogSeoAnalysisPanel';
import BlogPolishDrawer from './BlogPolishDrawer';
import { extractArticleContext } from '../../lib/blockNoteContext';
import { getSiteSeoProfile } from '../../lib/siteSeoProfiles';
import { calculateReadingTimeMinutes, extractPlainTextFromHtml } from '../../lib/blogSanitize';
import {
  buildArticleSchemaJson,
  deleteBlogPost,
  fetchSlugRedirects,
  saveBlogPost,
  slugify,
  uploadBlogImage,
} from '../../services/blogService';
import type {
  BlogAiSuggestion,
  BlogFaqItem,
  BlogPost,
  BlogPostStatus,
  BlogSlugRedirect,
  ContentSite,
} from '../../types/blog';

interface BlogEditorViewProps {
  sites: ContentSite[];
  initialPost: BlogPost | null;
  defaultSiteId?: string;
  onBack: () => void;
  onSaved: (post: BlogPost) => void;
  onDeleted: () => void;
}

const SUGGESTED_CATEGORIES = [
  'Vastu Tips',
  'Crystals & Gemstones',
  'Astrology & Palmistry',
  'Feng Shui',
  'Home Remedies',
  'Spiritual Living',
];

export default function BlogEditorView({
  sites,
  initialPost,
  defaultSiteId,
  onBack,
  onSaved,
  onDeleted,
}: BlogEditorViewProps) {
  const { user, profile, canBlog } = useAuth();
  const toast = useToast();
  const editorRef = useRef<BlockNoteArticleEditorHandle | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Stable ID for storage folder even before first DB insert
  const [draftFolderId] = useState<string>(
    () => initialPost?.id || crypto.randomUUID()
  );

  const [postId, setPostId] = useState<string | undefined>(initialPost?.id);
  const [siteId, setSiteId] = useState<string>(
    initialPost?.site_id || defaultSiteId || sites[0]?.id || ''
  );
  const [title, setTitle] = useState(initialPost?.title || '');
  const [slug, setSlug] = useState(initialPost?.slug || '');
  const [slugEditedManually, setSlugEditedManually] = useState(Boolean(initialPost?.id));
  const [excerpt, setExcerpt] = useState(initialPost?.excerpt || '');
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(
    initialPost?.cover_image_url || null
  );
  const [coverImageAlt, setCoverImageAlt] = useState(initialPost?.cover_image_alt || '');
  const [contentJson, setContentJson] = useState<unknown[]>(
    Array.isArray(initialPost?.content_json) ? initialPost!.content_json : []
  );
  const [contentHtml, setContentHtml] = useState(initialPost?.content_html || '');
  const [category, setCategory] = useState(initialPost?.category || '');
  const [tagsText, setTagsText] = useState((initialPost?.tags || []).join(', '));
  const [authorName, setAuthorName] = useState(
    initialPost?.author_name || profile?.display_name || 'Prachi Fulfagar'
  );
  const [status, setStatus] = useState<BlogPostStatus>(initialPost?.status || 'draft');
  const [publishedAt, setPublishedAt] = useState<string | null>(
    initialPost?.published_at || null
  );

  // SEO fields
  const [seoTitle, setSeoTitle] = useState(initialPost?.seo_title || '');
  const [metaDescription, setMetaDescription] = useState(
    initialPost?.meta_description || ''
  );
  const [keywordsText, setKeywordsText] = useState(
    (initialPost?.focus_keywords || []).join(', ')
  );
  const [canonicalUrl, setCanonicalUrl] = useState(initialPost?.canonical_url || '');
  const [ogTitle, setOgTitle] = useState(initialPost?.og_title || '');
  const [ogDescription, setOgDescription] = useState(initialPost?.og_description || '');
  const [ogImageUrl, setOgImageUrl] = useState(initialPost?.og_image_url || '');
  const [faqs, setFaqs] = useState<BlogFaqItem[]>(
    Array.isArray(initialPost?.faq_json) ? initialPost!.faq_json : []
  );

  const [detailsTab, setDetailsTab] = useState<'general' | 'seo' | 'faq' | 'analyze'>('general');
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const [showPolish, setShowPolish] = useState(false);
  const [aiSelectedText, setAiSelectedText] = useState('');
  const [showRevisions, setShowRevisions] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [redirects, setRedirects] = useState<BlogSlugRedirect[]>([]);
  const [dirty, setDirty] = useState(false);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);

  const readingTimeMinutes = calculateReadingTimeMinutes(contentHtml);

  const selectedSite = sites.find((s) => s.id === siteId) || sites[0];
  const siteSlug = selectedSite?.slug;
  const canPublish = canBlog('publish_articles', siteSlug);
  const canUnpublish = canBlog('unpublish_articles', siteSlug);
  const canDelete = canBlog('delete_articles', siteSlug);
  const canRestore = canBlog('restore_revisions', siteSlug);
  const canManageSeo = canBlog('manage_seo', siteSlug);

  useEffect(() => {
    if (!postId) return;
    fetchSlugRedirects(postId)
      .then(setRedirects)
      .catch(() => {});
  }, [postId, slug]);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    if (!slugEditedManually) {
      setSlug(slugify(nextTitle));
    }
  };

  const handleCoverUpload = async (file: File) => {
    setUploadingCover(true);
    try {
      const url = await uploadBlogImage(
        file,
        selectedSite?.slug || 'house-of-remedies',
        postId || draftFolderId
      );
      setCoverImageUrl(url);
      if (!ogImageUrl) setOgImageUrl(url);
      toast.success('Cover image uploaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Cover upload failed');
    } finally {
      setUploadingCover(false);
    }
  };

  const parseCommaList = (val: string): string[] =>
    val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const persistPost = async (targetStatus: BlogPostStatus) => {
    if (!siteId) {
      toast.error('Please select a destination website.');
      return;
    }
    if (!title.trim()) {
      toast.error('Article title is required.');
      return;
    }
    if (saving) return;

    setSaving(true);
    try {
      const cleanSlug = slugify(slug || title);
      const schemaJson = buildArticleSchemaJson({
        title: title.trim(),
        excerpt: excerpt.trim(),
        cover_image_url: coverImageUrl,
        author_name: authorName,
        published_at:
          targetStatus === 'published'
            ? publishedAt || new Date().toISOString()
            : publishedAt,
        updated_at: new Date().toISOString(),
        canonical_url: canonicalUrl || null,
        siteDomain: selectedSite?.domain,
        slug: cleanSlug,
      });

      const saved = await saveBlogPost(
        {
          id: postId,
          site_id: siteId,
          title: title.trim(),
          slug: cleanSlug,
          excerpt: excerpt.trim(),
          cover_image_url: coverImageUrl,
          cover_image_alt: coverImageAlt.trim() || null,
          content_json: contentJson,
          content_html: contentHtml,
          category: category.trim(),
          tags: parseCommaList(tagsText),
          author_name: authorName.trim() || 'Prachi Fulfagar',
          author_id: initialPost?.author_id ?? user?.id ?? null,
          seo_title: seoTitle.trim() || null,
          meta_description: metaDescription.trim() || null,
          focus_keywords: parseCommaList(keywordsText),
          canonical_url: canonicalUrl.trim() || null,
          og_title: ogTitle.trim() || null,
          og_description: ogDescription.trim() || null,
          og_image_url: ogImageUrl.trim() || null,
          reading_time_minutes: readingTimeMinutes,
          faq_json: faqs.filter((f) => f.question.trim() || f.answer.trim()),
          schema_json: schemaJson,
          status: targetStatus,
        },
        user?.id ?? null,
        profile?.display_name || profile?.username || 'Editor'
      );

      setPostId(saved.id);
      setSlug(saved.slug);
      setStatus(saved.status);
      setPublishedAt(saved.published_at);
      setSlugEditedManually(true);
      setDirty(false);
      onSaved(saved);

      if (targetStatus === 'published') {
        toast.success(`Published to ${selectedSite?.name || 'website'}`);
      } else {
        toast.success('Draft saved');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save article';
      if (msg.toLowerCase().includes('blog_posts_site_slug_unique')) {
        toast.error('An article with this slug already exists on this website. Please change the slug.');
      } else {
        toast.error(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!postId) {
      onBack();
      return;
    }
    try {
      await deleteBlogPost(postId);
      toast.success('Article deleted');
      onDeleted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete article');
    }
  };

  const handleApplyAiSuggestion = async (s: BlogAiSuggestion) => {
    if (s.title) handleTitleChange(s.title);
    if (s.excerpt) setExcerpt(s.excerpt);
    if (s.seo_title) setSeoTitle(s.seo_title);
    if (s.meta_description) setMetaDescription(s.meta_description);
    if (s.suggested_slug) {
      setSlugEditedManually(true);
      setSlug(s.suggested_slug);
    }
    const mergedKeywords = s.keywords?.length
      ? s.keywords
      : [s.primary_keyword, ...(s.secondary_keywords || [])].filter((x): x is string => Boolean(x));
    if (mergedKeywords.length) setKeywordsText(mergedKeywords.join(', '));
    if (s.faqs?.length) setFaqs(s.faqs);
    if (s.body_markdown && editorRef.current) {
      await editorRef.current.insertMarkdown(s.body_markdown);
    }
    setDirty(true);
    toast.success('AI suggestions applied (still unpublished draft)');
  };

  const handleInsertAiText = async (text: string) => {
    if (editorRef.current) {
      await editorRef.current.replaceSelectedText(text);
      setDirty(true);
      toast.success('Approved AI text inserted into editor');
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-neutral-50">
      {/* Top Action Bar */}
      <div className="bg-white border-b border-neutral-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => (dirty ? setShowUnsavedConfirm(true) : onBack())}
            className="btn-ghost px-2 py-1"
          >
            <ArrowLeft className="w-4 h-4" />
            All Articles
          </button>
          <div className="h-4 w-px bg-neutral-200" />
          <div className="flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-primary-600" />
            <select
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className="border border-neutral-200 rounded-lg px-2.5 py-1 text-xs font-medium text-neutral-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
              aria-label="Destination Website"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.domain})
                </option>
              ))}
            </select>
          </div>
          <span
            className={`badge ${
              status === 'published'
                ? 'bg-success-100 text-success-700'
                : status === 'scheduled'
                ? 'bg-blue-100 text-blue-700'
                : 'bg-neutral-100 text-neutral-600'
            }`}
          >
            {status.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setAiSelectedText(editorRef.current?.getSelectedText() || '');
              setShowAi(true);
            }}
            className="btn-secondary text-primary-700 border-primary-200 bg-primary-50/40 hover:bg-primary-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI Assist
          </button>
          <button
            type="button"
            onClick={() => setShowPolish(true)}
            className="btn-secondary text-amber-800 border-amber-200 bg-amber-50/50 hover:bg-amber-50"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Polish Article
          </button>
          {postId && canRestore && (
            <button
              type="button"
              onClick={() => setShowRevisions(true)}
              className="btn-secondary"
              title="Revision History"
            >
              <History className="w-3.5 h-3.5" />
              Revisions
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPreview(true)}
            className="btn-secondary"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>
          {(status !== 'published' || canUnpublish) && (
            <button
              type="button"
              disabled={saving}
              onClick={() => persistPost('draft')}
              className="btn-secondary disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {status === 'published' ? 'Unpublish to Draft' : 'Save Draft'}
            </button>
          )}
          {canPublish && (
            <button
              type="button"
              disabled={saving}
              onClick={() => persistPost('published')}
              className="btn-primary disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {saving
                ? 'Saving...'
                : status === 'published'
                ? 'Update Published'
                : 'Publish'}
            </button>
          )}
          {postId && canDelete && (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="btn-ghost text-error-600 hover:bg-error-50 px-2"
              title="Delete article"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Editor + Details Layout */}
      <div className="flex-1 overflow-y-auto p-5">
        <div className="max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left: Title, Slug, Excerpt & BlockNote Editor */}
          <div className="xl:col-span-8 space-y-4">
            <div className="card space-y-3">
              <div>
                <label className="label">Article Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  placeholder="Enter a clear, compelling article title..."
                  className="w-full border border-neutral-200 rounded-lg px-3 py-2 text-base font-semibold text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="label">URL Slug (unique per website)</label>
                <div className="flex items-center border border-neutral-200 rounded-lg overflow-hidden bg-neutral-50">
                  <span className="px-2.5 py-1.5 text-[11px] text-neutral-500 border-r border-neutral-200 shrink-0">
                    https://{selectedSite?.domain || 'houseofremedies.in'}/blog/
                  </span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      setSlugEditedManually(true);
                      setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
                    }}
                    placeholder="article-url-slug"
                    className="flex-1 px-2.5 py-1.5 text-xs text-neutral-800 bg-white focus:outline-none"
                  />
                </div>
                {redirects.length > 0 && (
                  <p className="text-[11px] text-neutral-500 mt-1 flex items-center gap-1">
                    <Link2 className="w-3 h-3 text-primary-600" />
                    Preserved old slugs: {redirects.map((r) => `/${r.old_slug}`).join(', ')}
                  </p>
                )}
              </div>

              <div>
                <label className="label">Short Excerpt</label>
                <textarea
                  rows={2}
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="Brief 1-2 sentence summary shown on blog cards and search snippets..."
                  className="input resize-none"
                />
              </div>
            </div>

            <BlockNoteArticleEditor
              ref={editorRef}
              editorKey={`${postId || draftFolderId}-${initialPost?.updated_at || ''}`}
              initialContent={contentJson}
              siteSlug={selectedSite?.slug || 'house-of-remedies'}
              articleId={postId || draftFolderId}
              onChange={(json, html) => {
                setContentJson(json);
                setContentHtml(html);
                setDirty(true);
              }}
              onUploadError={(msg) => toast.error(msg)}
            />
          </div>

          {/* Right: Article Details Panel */}
          <div className="xl:col-span-4 space-y-4">
            <div className="card p-0 overflow-hidden">
              <div className="flex border-b border-neutral-100 bg-neutral-50">
                {(
                  [
                    { id: 'general', label: 'Details' },
                    ...(canManageSeo ? [{ id: 'seo', label: 'SEO' }] as const : []),
                    { id: 'faq', label: `FAQs (${faqs.length})` },
                    { id: 'analyze', label: 'Analyze' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDetailsTab(t.id)}
                    className={`flex-1 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                      detailsTab === t.id
                        ? 'border-primary-600 text-primary-700 bg-white'
                        : 'border-transparent text-neutral-500 hover:text-neutral-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="p-4 space-y-3.5">
                {detailsTab === 'general' && (
                  <>
                    {/* Cover Image */}
                    <div>
                      <label className="label">Cover Image</label>
                      <input
                        ref={coverInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleCoverUpload(f);
                          e.target.value = '';
                        }}
                      />
                      {coverImageUrl ? (
                        <div className="relative rounded-lg overflow-hidden border border-neutral-200">
                          <img
                            src={coverImageUrl}
                            alt={coverImageAlt || title}
                            className="w-full h-40 object-cover"
                          />
                          <div className="absolute top-2 right-2 flex gap-1">
                            <button
                              type="button"
                              onClick={() => coverInputRef.current?.click()}
                              className="px-2 py-1 rounded bg-white/90 text-[11px] font-medium text-neutral-700 shadow hover:bg-white"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => setCoverImageUrl(null)}
                              className="p-1 rounded bg-white/90 text-error-600 shadow hover:bg-white"
                              title="Remove cover image"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={uploadingCover}
                          onClick={() => coverInputRef.current?.click()}
                          className="w-full border border-dashed border-neutral-300 rounded-lg py-6 flex flex-col items-center justify-center gap-1.5 text-neutral-500 hover:border-primary-400 hover:text-primary-600 transition-colors"
                        >
                          <Upload className="w-5 h-5" />
                          <span className="text-xs font-medium">
                            {uploadingCover ? 'Uploading...' : 'Upload Cover Image'}
                          </span>
                          <span className="text-[10px] text-neutral-400">
                            JPEG, PNG, WebP, GIF · Max 5MB
                          </span>
                        </button>
                      )}
                      <input
                        type="text"
                        value={coverImageAlt}
                        onChange={(e) => setCoverImageAlt(e.target.value)}
                        placeholder="Cover image alt text (for accessibility & SEO)"
                        className="input mt-2"
                      />
                    </div>

                    <div>
                      <label className="label">Category</label>
                      <input
                        list="blog-categories"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        placeholder="e.g., Vastu Tips"
                        className="input"
                      />
                      <datalist id="blog-categories">
                        {SUGGESTED_CATEGORIES.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="label">Tags (comma-separated)</label>
                      <input
                        type="text"
                        value={tagsText}
                        onChange={(e) => setTagsText(e.target.value)}
                        placeholder="vastu, crystal, wealth, north"
                        className="input"
                      />
                    </div>

                    <div>
                      <label className="label">Author Name</label>
                      <input
                        type="text"
                        value={authorName}
                        onChange={(e) => setAuthorName(e.target.value)}
                        className="input"
                      />
                    </div>

                    <div className="text-[11px] text-neutral-500 bg-neutral-50 rounded-lg p-2.5 flex items-center justify-between">
                      <span>Estimated reading time</span>
                      <span className="font-medium text-neutral-700">
                        {readingTimeMinutes} min read
                      </span>
                    </div>

                    {publishedAt && (
                      <div className="text-[11px] text-neutral-500 bg-neutral-50 rounded-lg p-2.5 flex items-center justify-between">
                        <span>Published at</span>
                        <span className="font-medium text-neutral-700">
                          {new Date(publishedAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                    )}
                  </>
                )}

                {detailsTab === 'seo' && (
                  <>
                    <div>
                      <div className="flex justify-between">
                        <label className="label">SEO Title</label>
                        <span className="text-[10px] text-neutral-400">
                          {(seoTitle || title).length}/60
                        </span>
                      </div>
                      <input
                        type="text"
                        value={seoTitle}
                        onChange={(e) => setSeoTitle(e.target.value)}
                        placeholder={title || 'Defaults to article title'}
                        className="input"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between">
                        <label className="label">Meta Description</label>
                        <span className="text-[10px] text-neutral-400">
                          {(metaDescription || excerpt).length}/155
                        </span>
                      </div>
                      <textarea
                        rows={3}
                        value={metaDescription}
                        onChange={(e) => setMetaDescription(e.target.value)}
                        placeholder={excerpt || 'Defaults to excerpt'}
                        className="input resize-none"
                      />
                    </div>

                    <div>
                      <label className="label">Focus Keywords (comma-separated)</label>
                      <input
                        type="text"
                        value={keywordsText}
                        onChange={(e) => setKeywordsText(e.target.value)}
                        placeholder="vastu remedies, crystal tortoise"
                        className="input"
                      />
                    </div>

                    <div>
                      <label className="label">Canonical URL (optional)</label>
                      <input
                        type="url"
                        value={canonicalUrl}
                        onChange={(e) => setCanonicalUrl(e.target.value)}
                        placeholder={`https://${selectedSite?.domain || 'houseofremedies.in'}/blog/${slug || 'slug'}`}
                        className="input"
                      />
                    </div>

                    <div>
                      <label className="label">Open Graph Title (optional)</label>
                      <input
                        type="text"
                        value={ogTitle}
                        onChange={(e) => setOgTitle(e.target.value)}
                        placeholder={seoTitle || title || 'Defaults to SEO / Article title'}
                        className="input"
                      />
                    </div>

                    <div>
                      <label className="label">Open Graph Description (optional)</label>
                      <textarea
                        rows={2}
                        value={ogDescription}
                        onChange={(e) => setOgDescription(e.target.value)}
                        placeholder={metaDescription || excerpt || 'Defaults to Meta description'}
                        className="input resize-none"
                      />
                    </div>

                    <div>
                      <label className="label">Open Graph Image URL (optional)</label>
                      <input
                        type="url"
                        value={ogImageUrl}
                        onChange={(e) => setOgImageUrl(e.target.value)}
                        placeholder="Defaults to cover image"
                        className="input"
                      />
                    </div>
                  </>
                )}

                {detailsTab === 'faq' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-neutral-700">
                        FAQ Items (for FAQPage Schema)
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setFaqs((prev) => [...prev, { question: '', answer: '' }])
                        }
                        className="btn-secondary py-1 px-2 text-[11px]"
                      >
                        <Plus className="w-3 h-3" /> Add FAQ
                      </button>
                    </div>
                    {faqs.length === 0 ? (
                      <p className="text-xs text-neutral-400 py-4 text-center">
                        No FAQs added yet.
                      </p>
                    ) : (
                      faqs.map((faq, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-lg border border-neutral-200 bg-neutral-50 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold text-neutral-500">
                              FAQ #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setFaqs((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-neutral-400 hover:text-error-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={faq.question}
                            onChange={(e) =>
                              setFaqs((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, question: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Question"
                            className="input"
                          />
                          <textarea
                            rows={2}
                            value={faq.answer}
                            onChange={(e) =>
                              setFaqs((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, answer: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Answer"
                            className="input resize-none"
                          />
                        </div>
                      ))
                    )}
                  </div>
                )}
                {detailsTab === 'analyze' && (
                  <BlogSeoAnalysisPanel
                    input={{
                      title,
                      slug,
                      excerpt,
                      contentHtml,
                      coverImageUrl,
                      coverImageAlt,
                      seoTitle,
                      metaDescription,
                      focusKeywords: parseCommaList(keywordsText),
                      tags: parseCommaList(tagsText),
                      faqs,
                      siteDomain: selectedSite?.domain,
                      authorName,
                    }}
                    onApplySlug={(nextSlug) => {
                      setSlugEditedManually(true);
                      setSlug(nextSlug);
                      setDirty(true);
                      toast.success('Suggested slug applied');
                    }}
                    onApplySeoTitle={(nextTitle) => {
                      setSeoTitle(nextTitle);
                      setDirty(true);
                      toast.success('Suggested SEO title applied');
                    }}
                    onApplyMetaDescription={(nextDesc) => {
                      setMetaDescription(nextDesc);
                      setDirty(true);
                      toast.success('Suggested meta description applied');
                    }}
                  />
                )}
              </div>
            </div>

            {status === 'published' && canUnpublish && (
              <div className="card bg-neutral-50 border-neutral-200 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-neutral-800">Unpublish Article</p>
                  <p className="text-[11px] text-neutral-500">
                    Removes public visibility while keeping your draft.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistPost('draft')}
                  className="btn-secondary text-xs"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Unpublish
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <BlogPreviewModal
        isOpen={showPreview}
        onClose={() => setShowPreview(false)}
        site={selectedSite}
        title={title}
        slug={slug}
        excerpt={excerpt}
        coverImageUrl={coverImageUrl}
        coverImageAlt={coverImageAlt}
        contentHtml={contentHtml}
        category={category}
        tags={parseCommaList(tagsText)}
        authorName={authorName}
        publishedAt={publishedAt}
        seoTitle={seoTitle || null}
        metaDescription={metaDescription || null}
        ogTitle={ogTitle || null}
        ogDescription={ogDescription || null}
        canonicalUrl={canonicalUrl || null}
        faqs={faqs}
      />

      <BlogAiAssistModal
        isOpen={showAi}
        onClose={() => setShowAi(false)}
        site={selectedSite}
        defaultCategory={category}
        currentTitle={title}
        currentText={extractPlainTextFromHtml(contentHtml)}
        initialSelectedText={aiSelectedText}
        onApplyDraft={handleApplyAiSuggestion}
        onInsertText={handleInsertAiText}
      />

      <BlogPolishDrawer
        isOpen={showPolish}
        onClose={() => setShowPolish(false)}
        articleContext={extractArticleContext({
          title,
          slug,
          excerpt,
          category,
          tags: parseCommaList(tagsText),
          siteSlug: selectedSite?.slug || 'house-of-remedies',
          contentJson,
          seoTitle,
          metaDescription,
          focusKeywords: parseCommaList(keywordsText),
          canonicalUrl,
          ogTitle,
          ogDescription,
          faqs,
        })}
        siteProfile={getSiteSeoProfile(selectedSite?.slug)}
        onApplyBlockText={async (blockId, newText) => {
          if (!editorRef.current) return false;
          const ok = await editorRef.current.updateBlockTextById(blockId, newText);
          if (ok) {
            setDirty(true);
            toast.success('Block updated (unsaved draft)');
          }
          return ok;
        }}
        onApplyImageCaption={async (blockId, caption) => {
          if (!editorRef.current) return false;
          const ok = await editorRef.current.updateImageCaptionById(blockId, caption);
          if (ok) {
            setDirty(true);
            toast.success('Image caption updated');
          }
          return ok;
        }}
        onApplySeoField={(field, value) => {
          if (field === 'seo_title' && typeof value === 'string') setSeoTitle(value);
          if (field === 'meta_description' && typeof value === 'string') setMetaDescription(value);
          if (field === 'slug' && typeof value === 'string') {
            setSlugEditedManually(true);
            setSlug(value);
          }
          if (field === 'og_title' && typeof value === 'string') setOgTitle(value);
          if (field === 'og_description' && typeof value === 'string') setOgDescription(value);
          if (field === 'keywords' && Array.isArray(value)) setKeywordsText(value.join(', '));
          setDirty(true);
          toast.success('SEO suggestion applied');
        }}
        onApplyAllSeo={(seo) => {
          if (seo.seo_title) setSeoTitle(seo.seo_title);
          if (seo.meta_description) setMetaDescription(seo.meta_description);
          if (seo.suggested_slug) {
            setSlugEditedManually(true);
            setSlug(seo.suggested_slug);
          }
          if (seo.og_title) setOgTitle(seo.og_title);
          if (seo.og_description) setOgDescription(seo.og_description);
          const kws = [seo.primary_keyword, ...(seo.secondary_keywords || [])].filter(
            (x): x is string => Boolean(x)
          );
          if (kws.length) setKeywordsText(kws.join(', '));
          setDirty(true);
          toast.success('All SEO suggestions applied');
        }}
        onApplyFaq={(faq) => {
          setFaqs((prev) => [...prev, faq]);
          setDirty(true);
          toast.success('FAQ added');
        }}
        onApplyAllFaqs={(newFaqs) => {
          setFaqs((prev) => [...prev, ...newFaqs]);
          setDirty(true);
          toast.success(`${newFaqs.length} FAQs added`);
        }}
      />

      <ConfirmDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDelete}
        title="Delete Article"
        message={`Are you sure you want to permanently delete "${title || 'this article'}"?`}
        warning="This action cannot be undone."
        confirmLabel="Delete Article"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={showUnsavedConfirm}
        onClose={() => setShowUnsavedConfirm(false)}
        onConfirm={onBack}
        title="Unsaved Changes"
        message="You have unsaved changes in this article. Leave without saving?"
        confirmLabel="Leave Editor"
        variant="warning"
      />

      {postId && (
        <BlogRevisionsModal
          isOpen={showRevisions}
          onClose={() => setShowRevisions(false)}
          post={initialPost}
          onRestored={(updated) => {
            setTitle(updated.title);
            setSlug(updated.slug);
            setExcerpt(updated.excerpt);
            setContentJson(updated.content_json);
            setContentHtml(updated.content_html);
            setSeoTitle(updated.seo_title || '');
            setMetaDescription(updated.meta_description || '');
            setKeywordsText((updated.focus_keywords || []).join(', '));
            setCanonicalUrl(updated.canonical_url || '');
            setOgTitle(updated.og_title || '');
            setOgDescription(updated.og_description || '');
            setOgImageUrl(updated.og_image_url || '');
            setDirty(false);
            onSaved(updated);
          }}
        />
      )}
    </div>
  );
}
