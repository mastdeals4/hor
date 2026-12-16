import { useState } from 'react';
import {
  Sparkles,
  X,
  RefreshCw,
  Check,
  CheckCheck,
  AlertCircle,
  ShieldAlert,
  FileText,
  Search,
  HelpCircle,
  Link2,
  Image as ImageIcon,
} from 'lucide-react';
import { requestBlogAiAssist } from '../../services/blogService';
import type { ExtractedArticleContext } from '../../lib/blockNoteContext';
import type { SiteSeoProfile } from '../../lib/siteSeoProfiles';
import type { BlogFaqItem, BlogPolishSuggestion } from '../../types/blog';

interface BlogPolishDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  articleContext: ExtractedArticleContext;
  siteProfile: SiteSeoProfile;
  onApplyBlockText: (blockId: string, newText: string) => Promise<boolean>;
  onApplyImageCaption: (blockId: string, caption: string) => Promise<boolean>;
  onApplySeoField: (
    field: 'seo_title' | 'meta_description' | 'slug' | 'og_title' | 'og_description' | 'keywords',
    value: string | string[]
  ) => void;
  onApplyAllSeo: (seo: NonNullable<BlogPolishSuggestion['seo_aeo']>) => void;
  onApplyFaq: (faq: BlogFaqItem) => void;
  onApplyAllFaqs: (faqs: BlogFaqItem[]) => void;
}

type PolishTab = 'writing' | 'seo' | 'faqs' | 'links';

export default function BlogPolishDrawer({
  isOpen,
  onClose,
  articleContext,
  siteProfile,
  onApplyBlockText,
  onApplyImageCaption,
  onApplySeoField,
  onApplyAllSeo,
  onApplyFaq,
  onApplyAllFaqs,
}: BlogPolishDrawerProps) {
  const [tab, setTab] = useState<PolishTab>('writing');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modelUsed, setModelUsed] = useState('');
  const [result, setResult] = useState<BlogPolishSuggestion | null>(null);
  const [appliedBlocks, setAppliedBlocks] = useState<Record<string, boolean>>({});
  const [ignoredBlocks, setIgnoredBlocks] = useState<Record<string, boolean>>({});
  const [appliedFaqs, setAppliedFaqs] = useState<Record<number, boolean>>({});
  const [appliedImages, setAppliedImages] = useState<Record<string, boolean>>({});

  if (!isOpen) return null;

  const runPolish = async () => {
    setLoading(true);
    setError('');
    setAppliedBlocks({});
    setIgnoredBlocks({});
    setAppliedFaqs({});
    setAppliedImages({});
    try {
      const res = await requestBlogAiAssist({
        operation: 'polish_article',
        title: articleContext.title,
        siteName: siteProfile.brandName,
        siteDomain: siteProfile.domain,
        category: articleContext.category,
        keywords: articleContext.seo.focusKeywords,
        articleContext: articleContext as unknown as Record<string, unknown>,
        siteProfile: siteProfile as unknown as Record<string, unknown>,
      });
      setResult(res.suggestion as unknown as BlogPolishSuggestion);
      setModelUsed(`${res.providerName || res.provider} · ${res.modelUsed}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run Polish Article.');
    } finally {
      setLoading(false);
    }
  };

  const paragraphUpdates = (result?.writing_polish?.paragraph_updates || []).filter(
    (u) => !ignoredBlocks[u.block_id]
  );

  const handleApplyAllWriting = async () => {
    for (const u of paragraphUpdates) {
      if (!appliedBlocks[u.block_id]) {
        const ok = await onApplyBlockText(u.block_id, u.improved);
        if (ok) setAppliedBlocks((prev) => ({ ...prev, [u.block_id]: true }));
      }
    }
  };

  const seo = result?.seo_aeo;
  const faqs = result?.faqs || [];
  const linksImages = result?.links_images;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside className="relative w-full max-w-xl bg-white h-full shadow-2xl border-l border-neutral-200 flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 border-b border-neutral-100 flex items-center justify-between gap-2 shrink-0">
          <div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-primary-600" />
              <h2 className="text-sm font-bold text-neutral-900">Polish Article</h2>
              <span className="badge bg-primary-50 text-primary-700 text-[10px]">
                {siteProfile.domain}
              </span>
            </div>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              {modelUsed
                ? `Model: ${modelUsed} · Review before applying`
                : 'Improves writing, SEO/AEO, FAQs & links without auto-saving'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => void runPolish()}
              className="btn-primary text-xs py-1 px-2.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              {result ? 'Re-run' : 'Analyze & Polish'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 4 Section Tabs */}
        <div className="px-4 border-b border-neutral-100 bg-neutral-50 flex gap-3 shrink-0">
          {(
            [
              { id: 'writing', label: 'Writing Polish', icon: FileText },
              { id: 'seo', label: 'SEO & AEO', icon: Search },
              { id: 'faqs', label: 'FAQs', icon: HelpCircle },
              { id: 'links', label: 'Links & Images', icon: Link2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`py-2.5 text-xs font-medium border-b-2 inline-flex items-center gap-1.5 transition-colors ${
                  tab === t.id
                    ? 'border-primary-600 text-primary-700'
                    : 'border-transparent text-neutral-500 hover:text-neutral-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {error && (
            <div className="flex items-start gap-2 bg-error-50 border border-error-200 text-error-700 text-xs rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!result && !loading && !error && (
            <div className="text-center py-14 space-y-3">
              <Sparkles className="w-8 h-8 text-primary-500 mx-auto opacity-75" />
              <p className="text-xs font-semibold text-neutral-800">
                Ready to polish &quot;{articleContext.title || 'Untitled Article'}&quot;
              </p>
              <p className="text-[11px] text-neutral-500 max-w-sm mx-auto">
                Extracts {articleContext.blocks.length} structured blocks, SEO metadata, and{' '}
                {siteProfile.brandName} brand profile. You review and approve every change.
              </p>
              <button
                type="button"
                onClick={() => void runPolish()}
                className="btn-primary mx-auto"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Analyze &amp; Polish Article
              </button>
            </div>
          )}

          {loading && (
            <div className="flex flex-col items-center justify-center py-16 gap-2">
              <div className="w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-neutral-500">Polishing article &amp; checking SEO/AEO...</p>
            </div>
          )}

          {result && !loading && tab === 'writing' && (
            <div className="space-y-3">
              {paragraphUpdates.length > 0 && (
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-neutral-700">
                    Before / After Block Suggestions ({paragraphUpdates.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleApplyAllWriting()}
                    className="btn-primary text-[11px] py-1 px-2.5"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Apply All Approved Writing
                  </button>
                </div>
              )}

              {result.writing_polish?.tone_summary && (
                <p className="text-[11px] text-neutral-600 bg-neutral-50 rounded-lg p-2.5 border border-neutral-100">
                  {result.writing_polish.tone_summary}
                </p>
              )}

              {paragraphUpdates.length === 0 ? (
                <p className="text-xs text-neutral-500 py-4 text-center">
                  No paragraph rewrites suggested (or all ignored).
                </p>
              ) : (
                paragraphUpdates.map((u) => {
                  const isApplied = appliedBlocks[u.block_id];
                  return (
                    <div
                      key={u.block_id}
                      className="border border-neutral-200 rounded-xl p-3 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="badge bg-neutral-100 text-neutral-600">
                          {u.block_type}
                        </span>
                        <span className="text-[11px] text-neutral-500 truncate flex-1">
                          {u.reason}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        <div className="bg-error-50/40 border border-error-100 rounded-lg p-2">
                          <p className="text-[10px] font-semibold text-error-700 uppercase">
                            Before
                          </p>
                          <p className="text-xs text-neutral-700 mt-0.5">{u.original}</p>
                        </div>
                        <div className="bg-success-50/40 border border-success-100 rounded-lg p-2">
                          <p className="text-[10px] font-semibold text-success-700 uppercase">
                            After (Proposed)
                          </p>
                          <p className="text-xs text-neutral-900 mt-0.5">{u.improved}</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setIgnoredBlocks((prev) => ({ ...prev, [u.block_id]: true }))
                          }
                          className="btn-ghost text-[11px] py-1 px-2"
                        >
                          Ignore
                        </button>
                        <button
                          type="button"
                          disabled={isApplied}
                          onClick={async () => {
                            const ok = await onApplyBlockText(u.block_id, u.improved);
                            if (ok) setAppliedBlocks((prev) => ({ ...prev, [u.block_id]: true }));
                          }}
                          className="btn-primary text-[11px] py-1 px-2.5 disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          {isApplied ? 'Applied' : 'Apply Change'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {result && !loading && tab === 'seo' && seo && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-neutral-800">SEO &amp; AEO Recommendations</p>
                <button
                  type="button"
                  onClick={() => onApplyAllSeo(seo)}
                  className="btn-primary text-[11px] py-1 px-2.5"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Apply All SEO Suggestions
                </button>
              </div>

              {[
                { label: 'SEO Title', field: 'seo_title' as const, val: seo.seo_title },
                { label: 'Meta Description', field: 'meta_description' as const, val: seo.meta_description },
                { label: 'Suggested Slug', field: 'slug' as const, val: seo.suggested_slug },
                { label: 'OG Title', field: 'og_title' as const, val: seo.og_title },
                { label: 'OG Description', field: 'og_description' as const, val: seo.og_description },
              ]
                .filter((x) => x.val)
                .map((item) => (
                  <div
                    key={item.field}
                    className="p-2.5 rounded-lg border border-neutral-200 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-neutral-500 uppercase">
                        {item.label}
                      </p>
                      <p className="text-xs text-neutral-900 mt-0.5 break-words">{item.val}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onApplySeoField(item.field, item.val!)}
                      className="btn-secondary text-[11px] py-1 px-2 shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                ))}

              {(seo.primary_keyword || seo.secondary_keywords?.length) && (
                <div className="p-2.5 rounded-lg border border-neutral-200 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold text-neutral-500 uppercase">
                      Keywords ({seo.search_intent || 'Informational'})
                    </p>
                    <p className="text-xs text-neutral-800 mt-0.5">
                      {[seo.primary_keyword, ...(seo.secondary_keywords || [])]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onApplySeoField(
                        'keywords',
                        [seo.primary_keyword, ...(seo.secondary_keywords || [])].filter(
                          (x): x is string => Boolean(x)
                        )
                      )
                    }
                    className="btn-secondary text-[11px] py-1 px-2 shrink-0"
                  >
                    Apply
                  </button>
                </div>
              )}

              {seo.missing_topics && seo.missing_topics.length > 0 && (
                <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 space-y-1">
                  <p className="font-semibold text-neutral-800">Missing Topics &amp; Headings</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-neutral-600">
                    {seo.missing_topics.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {result && !loading && tab === 'faqs' && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-neutral-800">
                  Suggested FAQs ({faqs.length})
                </p>
                {faqs.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplyAllFaqs(faqs.map((f) => ({ question: f.question, answer: f.answer })))
                    }
                    className="btn-primary text-[11px] py-1 px-2.5"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Add All FAQs
                  </button>
                )}
              </div>
              {faqs.map((faq, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-neutral-200 space-y-1.5">
                  <p className="font-semibold text-neutral-900">{faq.question}</p>
                  <p className="text-neutral-700">{faq.answer}</p>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={appliedFaqs[idx]}
                      onClick={() => {
                        onApplyFaq({ question: faq.question, answer: faq.answer });
                        setAppliedFaqs((prev) => ({ ...prev, [idx]: true }));
                      }}
                      className="btn-secondary text-[11px] py-1 px-2 disabled:opacity-50"
                    >
                      {appliedFaqs[idx] ? 'Added' : 'Add FAQ'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {result && !loading && tab === 'links' && (
            <div className="space-y-4 text-xs">
              <div className="space-y-2">
                <p className="font-semibold text-neutral-800">
                  Internal Links ({siteProfile.domain} only)
                </p>
                {(linksImages?.internal_links || []).length === 0 ? (
                  <p className="text-neutral-400">No internal link suggestions returned.</p>
                ) : (
                  (linksImages?.internal_links || []).map((l, i) => (
                    <div key={i} className="p-2.5 rounded-lg border border-neutral-200 space-y-0.5">
                      <p className="font-semibold text-primary-700">{l.anchor_text}</p>
                      <p className="text-[11px] text-neutral-500 break-all">{l.url}</p>
                      <p className="text-[11px] text-neutral-600">{l.reason}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-neutral-800 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-primary-600" />
                  Image Alt Text &amp; Captions
                </p>
                {(linksImages?.image_suggestions || []).length === 0 ? (
                  <p className="text-neutral-400">No inline image descriptions to update.</p>
                ) : (
                  (linksImages?.image_suggestions || []).map((img) => (
                    <div
                      key={img.block_id}
                      className="p-2.5 rounded-lg border border-neutral-200 space-y-1.5"
                    >
                      <p className="text-[11px] text-neutral-500 truncate">{img.image_url}</p>
                      <p className="text-neutral-700">
                        <strong>Suggested Alt / Caption:</strong> {img.suggested_caption || img.suggested_alt}
                      </p>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={appliedImages[img.block_id]}
                          onClick={async () => {
                            const ok = await onApplyImageCaption(
                              img.block_id,
                              img.suggested_caption || img.suggested_alt
                            );
                            if (ok) setAppliedImages((prev) => ({ ...prev, [img.block_id]: true }));
                          }}
                          className="btn-secondary text-[11px] py-1 px-2 disabled:opacity-50"
                        >
                          {appliedImages[img.block_id] ? 'Applied' : 'Apply Caption'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {result?.fact_check_notes && result.fact_check_notes.length > 0 && (
            <div className="bg-warning-50 border border-warning-200 rounded-lg p-2.5 text-[11px] text-warning-800 space-y-1">
              <p className="font-semibold flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" />
                Fact-Check Reminders
              </p>
              <ul className="list-disc pl-4 space-y-0.5">
                {result.fact_check_notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
