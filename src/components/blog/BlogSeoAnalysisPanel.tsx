import { useMemo } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Sparkles, Code2, Info } from 'lucide-react';
import { analyzeBlogContent, type SeoAnalysisInput } from '../../lib/blogSeoAnalyzer';

interface BlogSeoAnalysisPanelProps {
  input: SeoAnalysisInput;
  onApplySlug: (slug: string) => void;
  onApplySeoTitle: (title: string) => void;
  onApplyMetaDescription: (desc: string) => void;
}

export default function BlogSeoAnalysisPanel({
  input,
  onApplySlug,
  onApplySeoTitle,
  onApplyMetaDescription,
}: BlogSeoAnalysisPanelProps) {
  const report = useMemo(() => analyzeBlogContent(input), [input]);

  const badgeColor =
    report.grade === 'Strong'
      ? 'bg-success-100 text-success-700'
      : report.grade === 'Needs Improvement'
      ? 'bg-warning-100 text-warning-700'
      : 'bg-error-100 text-error-700';

  const StatusIcon = ({ status }: { status: 'pass' | 'warn' | 'fail' }) => {
    if (status === 'pass') return <CheckCircle2 className="w-3.5 h-3.5 text-success-600 shrink-0 mt-0.5" />;
    if (status === 'warn') return <AlertTriangle className="w-3.5 h-3.5 text-warning-600 shrink-0 mt-0.5" />;
    return <XCircle className="w-3.5 h-3.5 text-error-600 shrink-0 mt-0.5" />;
  };

  return (
    <div className="space-y-4">
      {/* Score Summary */}
      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wide">
            SEO &amp; AI Readability Score
          </p>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-xl font-bold text-neutral-900">{report.score}/100</span>
            <span className={`badge ${badgeColor}`}>{report.grade}</span>
          </div>
        </div>
        <div className="text-right text-[11px] text-neutral-500">
          <p>{report.wordCount} words</p>
          <p>{report.readingTimeMinutes} min read</p>
        </div>
      </div>

      {/* Keyword & Intent Summary */}
      <div className="p-3 rounded-xl border border-neutral-200 space-y-2 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-neutral-800">
          <Sparkles className="w-3.5 h-3.5 text-primary-600" />
          Content &amp; Search Signals
        </div>
        <p className="text-neutral-600">
          <span className="font-medium text-neutral-800">Primary Keyword:</span>{' '}
          {report.primaryKeyword || 'Not detected'}
        </p>
        <p className="text-neutral-600">
          <span className="font-medium text-neutral-800">Search Intent:</span>{' '}
          {report.searchIntent}
        </p>
        {report.secondaryKeywords.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {report.secondaryKeywords.map((kw) => (
              <span
                key={kw}
                className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600"
              >
                {kw}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* One-Click Suggestions (User Approved Only) */}
      <div className="p-3 rounded-xl border border-neutral-200 space-y-2 text-xs">
        <p className="font-semibold text-neutral-800">Quick Apply Suggestions</p>
        {report.suggestedSlug && report.suggestedSlug !== input.slug && (
          <div className="flex items-center justify-between gap-2 bg-neutral-50 rounded-lg p-2">
            <span className="truncate text-[11px] text-neutral-600">
              Slug: /{report.suggestedSlug}
            </span>
            <button
              type="button"
              onClick={() => onApplySlug(report.suggestedSlug)}
              className="text-[11px] font-medium text-primary-700 hover:underline shrink-0"
            >
              Apply
            </button>
          </div>
        )}
        {report.suggestedSeoTitle && !input.seoTitle && (
          <div className="flex items-center justify-between gap-2 bg-neutral-50 rounded-lg p-2">
            <span className="truncate text-[11px] text-neutral-600">
              SEO Title: {report.suggestedSeoTitle}
            </span>
            <button
              type="button"
              onClick={() => onApplySeoTitle(report.suggestedSeoTitle)}
              className="text-[11px] font-medium text-primary-700 hover:underline shrink-0"
            >
              Apply
            </button>
          </div>
        )}
        {report.suggestedMetaDescription && !input.metaDescription && (
          <div className="flex items-center justify-between gap-2 bg-neutral-50 rounded-lg p-2">
            <span className="truncate text-[11px] text-neutral-600">
              Meta: {report.suggestedMetaDescription}
            </span>
            <button
              type="button"
              onClick={() => onApplyMetaDescription(report.suggestedMetaDescription)}
              className="text-[11px] font-medium text-primary-700 hover:underline shrink-0"
            >
              Apply
            </button>
          </div>
        )}
      </div>

      {/* 4 Distinct Assessments */}
      {(
        [
          { group: 'technical', title: '1. Technical SEO (Deterministic)' },
          { group: 'content', title: '2. Content Quality' },
          { group: 'intent', title: '3. Search Intent & Keyword Relevance' },
          { group: 'aeo', title: '4. AI Answer Readiness (AEO/GEO)' },
        ] as const
      ).map((section) => {
        const items = report.checks.filter((c) => c.group === section.group);
        if (items.length === 0) return null;
        return (
          <div key={section.group} className="space-y-1.5">
            <p className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wide">
              {section.title}
            </p>
            {items.map((c) => (
              <div
                key={c.id}
                className="flex items-start gap-2 p-2.5 rounded-lg border border-neutral-100 bg-white text-xs"
              >
                <StatusIcon status={c.status} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-neutral-800">{c.label}</span>
                    <span className="text-[9px] uppercase px-1 rounded bg-neutral-100 text-neutral-500">
                      {c.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-600 mt-0.5">{c.detail}</p>
                </div>
              </div>
            ))}
          </div>
        );
      })}

      {/* Structured Data Validation */}
      <div className="p-3 rounded-xl border border-neutral-200 space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-800">
            <Code2 className="w-3.5 h-3.5 text-primary-600" />
            JSON-LD Structured Data
          </span>
          <span className={`badge ${report.schemaValid ? 'bg-success-100 text-success-700' : 'bg-warning-100 text-warning-700'}`}>
            {report.schemaValid ? 'Valid Article Schema' : 'Incomplete'}
          </span>
        </div>
        <p className="text-[11px] text-neutral-500">
          {report.faqSchema
            ? 'Includes Article + FAQPage JSON-LD.'
            : 'Includes Article JSON-LD (add FAQs to include FAQPage schema).'}
        </p>
      </div>

      <p className="text-[10px] text-neutral-400 flex items-start gap-1">
        <Info className="w-3 h-3 shrink-0 mt-0.5" />
        Technical checks verify structure and metadata; editorial recommendations guide clarity and AI-search readability without guaranteeing rankings.
      </p>
    </div>
  );
}
