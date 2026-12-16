import { useState } from 'react';
import {
  Globe,
  Calendar,
  User,
  Tag,
  Search,
  Monitor,
  Tablet,
  Smartphone,
  Clock,
  Moon,
  Sparkles,
} from 'lucide-react';
import Modal from '../ui/Modal';
import { calculateReadingTimeMinutes, sanitizeBlogHtml } from '../../lib/blogSanitize';
import type { BlogFaqItem, ContentSite } from '../../types/blog';

interface BlogPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  site?: ContentSite;
  title: string;
  slug: string;
  excerpt: string;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  contentHtml: string;
  category: string;
  tags: string[];
  authorName: string;
  publishedAt: string | null;
  seoTitle: string | null;
  metaDescription: string | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  canonicalUrl: string | null;
  faqs: BlogFaqItem[];
}

type ViewportMode = 'desktop' | 'tablet' | 'mobile';

export default function BlogPreviewModal({
  isOpen,
  onClose,
  site,
  title,
  slug,
  excerpt,
  coverImageUrl,
  coverImageAlt,
  contentHtml,
  category,
  tags,
  authorName,
  publishedAt,
  seoTitle,
  metaDescription,
  ogTitle,
  ogDescription,
  canonicalUrl,
  faqs,
}: BlogPreviewModalProps) {
  const [viewport, setViewport] = useState<ViewportMode>('desktop');

  const safeHtml = sanitizeBlogHtml(contentHtml || '');
  const readingTime = calculateReadingTimeMinutes(safeHtml);
  const isPrachi = site?.slug === 'prachi-ful-fagar';
  const displayDomain = site?.domain || 'houseofremedies.in';
  const displayUrl = canonicalUrl || `https://${displayDomain}/blog/${slug || 'article-slug'}`;
  const displayDate = publishedAt
    ? new Date(publishedAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : 'Draft (Unpublished)';

  const containerWidth =
    viewport === 'mobile'
      ? 'max-w-[390px]'
      : viewport === 'tablet'
      ? 'max-w-[768px]'
      : 'max-w-full';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Website Article Preview"
      subtitle={`${site?.name || 'Website'} (${displayDomain}) — Template preview (live site CSS connects in Phase 3)`}
      size="2xl"
    >
      <div className="space-y-4">
        {/* Viewport Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2">
          <div className="flex items-center gap-1.5 text-xs text-neutral-500 truncate max-w-md">
            <Globe className="w-3.5 h-3.5 text-primary-600 shrink-0" />
            <span className="truncate">{displayUrl}</span>
          </div>
          <div className="flex items-center gap-1 bg-white border border-neutral-200 rounded-lg p-0.5">
            {(
              [
                { id: 'desktop', label: 'Desktop', icon: Monitor },
                { id: 'tablet', label: 'Tablet', icon: Tablet },
                { id: 'mobile', label: 'Mobile', icon: Smartphone },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              const active = viewport === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewport(v.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-primary-600 text-white'
                      : 'text-neutral-600 hover:bg-neutral-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{v.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          {/* Simulated Website Frame */}
          <div className="lg:col-span-3 flex justify-center bg-neutral-100/70 rounded-xl p-3 sm:p-5 border border-neutral-200 overflow-x-auto">
            <article
              className={`w-full ${containerWidth} bg-white rounded-xl border border-neutral-200 shadow-card overflow-hidden transition-all duration-200`}
            >
              {/* Site-Specific Header Banner */}
              <div
                className={`px-5 py-3.5 border-b flex items-center justify-between ${
                  isPrachi
                    ? 'bg-gradient-to-r from-amber-950 via-stone-900 to-amber-900 text-amber-50 border-amber-800/40'
                    : 'bg-gradient-to-r from-primary-700 via-primary-600 to-amber-600 text-white border-primary-700/30'
                }`}
              >
                <div className="flex items-center gap-2">
                  {isPrachi ? (
                    <Moon className="w-4 h-4 text-amber-300" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-amber-200" />
                  )}
                  <div>
                    <p className="text-xs font-bold tracking-wide">
                      {site?.name || 'House of Remedies'}
                    </p>
                    <p className="text-[10px] opacity-80">
                      {isPrachi
                        ? 'Vastu · Palmistry · Astrology Journal'
                        : 'Authentic Remedies, Crystals & Holistic Living'}
                    </p>
                  </div>
                </div>
                {category && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/15 backdrop-blur-sm">
                    {category}
                  </span>
                )}
              </div>

              <div className="p-5 sm:p-8 space-y-5">
                {coverImageUrl && (
                  <figure className="rounded-xl overflow-hidden border border-neutral-100">
                    <img
                      src={coverImageUrl}
                      alt={coverImageAlt || title}
                      className="w-full max-h-80 object-cover"
                    />
                    {coverImageAlt && (
                      <figcaption className="text-[11px] text-neutral-500 px-3 py-1.5 bg-neutral-50">
                        {coverImageAlt}
                      </figcaption>
                    )}
                  </figure>
                )}

                <header className="space-y-2.5">
                  <h1
                    className={`font-bold text-neutral-900 leading-tight ${
                      viewport === 'mobile' ? 'text-xl' : 'text-2xl sm:text-3xl'
                    }`}
                  >
                    {title || 'Untitled Article'}
                  </h1>
                  {excerpt && (
                    <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                      {excerpt}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-neutral-500">
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3.5 h-3.5" />
                      {authorName || 'Prachi Fulfagar'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {displayDate}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {readingTime} min read
                    </span>
                  </div>
                </header>

                <div
                  className="prose prose-sm max-w-none text-neutral-800 pt-3 border-t border-neutral-100 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:text-base [&_h3]:font-semibold [&_img]:rounded-lg [&_img]:max-w-full [&_figure]:my-4 [&_figcaption]:text-xs [&_figcaption]:text-neutral-500 [&_figcaption]:mt-1 [&_blockquote]:border-l-4 [&_blockquote]:border-primary-300 [&_blockquote]:pl-3 [&_blockquote]:italic [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-neutral-200 [&_td]:p-2 [&_th]:border [&_th]:border-neutral-200 [&_th]:p-2 [&_th]:bg-neutral-50 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:text-primary-700 [&_a]:underline"
                  dangerouslySetInnerHTML={{
                    __html:
                      safeHtml || '<p class="text-neutral-400">No content yet.</p>',
                  }}
                />

                {faqs.filter((f) => f.question.trim() && f.answer.trim()).length > 0 && (
                  <section className="pt-5 border-t border-neutral-200 space-y-3">
                    <h2 className="text-base font-bold text-neutral-900">
                      Frequently Asked Questions
                    </h2>
                    <div className="space-y-2">
                      {faqs
                        .filter((f) => f.question.trim() && f.answer.trim())
                        .map((faq, idx) => (
                          <div
                            key={idx}
                            className="bg-neutral-50 border border-neutral-100 rounded-lg p-3"
                          >
                            <p className="text-xs font-semibold text-neutral-800">
                              {faq.question}
                            </p>
                            <p className="text-xs text-neutral-600 mt-1">{faq.answer}</p>
                          </div>
                        ))}
                    </div>
                  </section>
                )}

                {tags.length > 0 && (
                  <div className="pt-3 border-t border-neutral-100 flex flex-wrap items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-neutral-400" />
                    {tags.map((t) => (
                      <span
                        key={t}
                        className="text-[11px] px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </article>
          </div>

          {/* SEO & Social Snippet Sidebar */}
          <div className="space-y-4">
            <div className="card space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-800">
                <Search className="w-3.5 h-3.5 text-primary-600" />
                Google Search Preview
              </div>
              <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-100 space-y-1">
                <p className="text-[11px] text-neutral-500 truncate">{displayUrl}</p>
                <p className="text-sm font-medium text-blue-700 leading-snug line-clamp-2">
                  {seoTitle || title || 'Article Title'}
                </p>
                <p className="text-xs text-neutral-600 line-clamp-3">
                  {metaDescription ||
                    excerpt ||
                    'Add a meta description or excerpt for search snippets.'}
                </p>
              </div>
            </div>

            <div className="card space-y-2">
              <p className="text-xs font-semibold text-neutral-800">Open Graph Card</p>
              <div className="rounded-lg border border-neutral-200 overflow-hidden bg-neutral-50">
                {coverImageUrl && (
                  <img
                    src={coverImageUrl}
                    alt={coverImageAlt || title}
                    className="w-full h-24 object-cover"
                  />
                )}
                <div className="p-2.5 space-y-0.5">
                  <p className="text-[10px] uppercase text-neutral-400">{displayDomain}</p>
                  <p className="text-xs font-semibold text-neutral-800 line-clamp-1">
                    {ogTitle || seoTitle || title || 'Article Title'}
                  </p>
                  <p className="text-[11px] text-neutral-500 line-clamp-2">
                    {ogDescription || metaDescription || excerpt || 'Article description'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
