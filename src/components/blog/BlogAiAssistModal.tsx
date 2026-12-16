import { useEffect, useState } from 'react';
import { Sparkles, AlertCircle, CheckCircle, Info, ShieldAlert } from 'lucide-react';
import Modal from '../ui/Modal';
import { fetchBlogAiStatus, requestBlogAiAssist } from '../../services/blogService';
import { listCompanyAiProviders } from '../../services/aiCredentialsService';
import type { CompanyAiProviderStatus } from '../../lib/aiProvidersCatalog';
import type {
  BlogAiOperation,
  BlogAiStatus,
  BlogAiSuggestion,
  ContentSite,
} from '../../types/blog';

interface BlogAiAssistModalProps {
  isOpen: boolean;
  onClose: () => void;
  site?: ContentSite;
  defaultCategory: string;
  currentTitle: string;
  currentText: string;
  initialSelectedText?: string;
  onApplyDraft: (suggestion: BlogAiSuggestion) => Promise<void> | void;
  onInsertText: (text: string) => Promise<void> | void;
}

const ARTICLE_OPS: { value: BlogAiOperation; label: string }[] = [
  { value: 'generate_article', label: 'Generate Full Article Draft' },
  { value: 'outline', label: 'Create Detailed Outline' },
  { value: 'titles', label: 'Suggest Titles' },
  { value: 'intro_conclusion', label: 'Write Intro & Conclusion' },
  { value: 'faqs', label: 'Generate FAQs' },
  { value: 'seo_audit', label: 'AI SEO & Answer-Engine Audit' },
];

const SELECTION_OPS: { value: BlogAiOperation; label: string }[] = [
  { value: 'rewrite', label: 'Rewrite Selection' },
  { value: 'improve', label: 'Improve Clarity' },
  { value: 'expand', label: 'Expand Section' },
  { value: 'shorten', label: 'Shorten / Tighten' },
  { value: 'simplify', label: 'Simplify Language' },
  { value: 'change_tone', label: 'Change Tone' },
  { value: 'improve_seo', label: 'Improve SEO' },
  { value: 'grammar', label: 'Correct Grammar' },
  { value: 'caption_alt', label: 'Image Caption & Alt Text' },
];

export default function BlogAiAssistModal({
  isOpen,
  onClose,
  site,
  defaultCategory,
  currentTitle,
  currentText,
  initialSelectedText = '',
  onApplyDraft,
  onInsertText,
}: BlogAiAssistModalProps) {
  const [mode, setMode] = useState<'article' | 'selection'>(
    initialSelectedText.trim() ? 'selection' : 'article'
  );
  const [operation, setOperation] = useState<BlogAiOperation>(
    initialSelectedText.trim() ? 'rewrite' : 'generate_article'
  );
  const [topic, setTopic] = useState('');
  const [selectedText, setSelectedText] = useState(initialSelectedText);
  const [category, setCategory] = useState(defaultCategory || '');
  const [targetAudience, setTargetAudience] = useState('');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [length, setLength] = useState<'short' | 'medium' | 'long'>('medium');
  const [tone, setTone] = useState('Warm, authoritative, practical');

  const [status, setStatus] = useState<BlogAiStatus | null>(null);
  const [configuredProviders, setConfiguredProviders] = useState<CompanyAiProviderStatus[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [suggestion, setSuggestion] = useState<BlogAiSuggestion | null>(null);
  const [editableText, setEditableText] = useState('');
  const [modelUsed, setModelUsed] = useState('');
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedText(initialSelectedText);
    if (initialSelectedText.trim()) {
      setMode('selection');
      setOperation('rewrite');
    }
    fetchBlogAiStatus()
      .then((s) => {
        setStatus(s);
        if (s.providerId) setSelectedProviderId(s.providerId);
      })
      .catch(() => {});
    listCompanyAiProviders()
      .then((res) => {
        const active = res.providers.filter((p) => p.configured && p.is_enabled);
        setConfiguredProviders(active);
        const def = active.find((p) => p.is_default) || active[0];
        if (def) setSelectedProviderId(def.provider_id);
      })
      .catch(() => {});
  }, [isOpen, initialSelectedText]);

  const handleModeChange = (nextMode: 'article' | 'selection') => {
    setMode(nextMode);
    setSuggestion(null);
    setError('');
    setOperation(nextMode === 'selection' ? 'rewrite' : 'generate_article');
  };

  const handleGenerate = async () => {
    if (mode === 'selection' && !selectedText.trim()) {
      setError('Please enter or select text to transform.');
      return;
    }
    if (
      mode === 'article' &&
      operation !== 'seo_audit' &&
      operation !== 'faqs' &&
      operation !== 'intro_conclusion' &&
      !topic.trim() &&
      !currentTitle.trim()
    ) {
      setError('Please enter a topic or article title first.');
      return;
    }

    setError('');
    setLoading(true);
    setSuggestion(null);
    try {
      const keywords = keywordsInput
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);

      const res = await requestBlogAiAssist({
        operation,
        providerId: selectedProviderId || undefined,
        topic: topic.trim() || currentTitle.trim(),
        selectedText: selectedText.trim() || undefined,
        fullContentText: currentText.trim() || undefined,
        title: currentTitle.trim() || undefined,
        siteName: site?.name || 'House of Remedies',
        siteDomain: site?.domain || 'houseofremedies.in',
        category: category.trim() || undefined,
        targetAudience: targetAudience.trim() || undefined,
        keywords,
        length,
        tone: tone.trim() || undefined,
      });
      setSuggestion(res.suggestion);
      setModelUsed(res.modelUsed);

      if (res.suggestion.rewritten_text) {
        setEditableText(res.suggestion.rewritten_text);
      } else if (res.suggestion.body_markdown) {
        setEditableText(res.suggestion.body_markdown);
      } else if (res.suggestion.introduction || res.suggestion.conclusion) {
        setEditableText(
          `${res.suggestion.introduction || ''}\n\n${res.suggestion.conclusion || ''}`.trim()
        );
      } else if (res.suggestion.caption || res.suggestion.alt_text) {
        setEditableText(
          `Caption: ${res.suggestion.caption || ''}\nAlt text: ${res.suggestion.alt_text || ''}`
        );
      } else if (res.suggestion.titles?.length) {
        setEditableText(res.suggestion.titles.map((t, i) => `${i + 1}. ${t}`).join('\n'));
      } else {
        setEditableText('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete AI request.');
      fetchBlogAiStatus().then(setStatus).catch(() => {});
    } finally {
      setLoading(false);
    }
  };

  const handleApplyFull = async () => {
    if (!suggestion) return;
    setApplying(true);
    try {
      await onApplyDraft({
        ...suggestion,
        body_markdown: editableText || suggestion.body_markdown,
      });
      onClose();
    } finally {
      setApplying(false);
    }
  };

  const handleInsertSelection = async () => {
    if (!editableText.trim()) return;
    setApplying(true);
    try {
      await onInsertText(editableText);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="AI Writing Assistant (Shared Company AI)"
      subtitle={`Drafting for ${site?.name || 'Selected Website'} — Always requires your approval, never auto-publishes`}
      size="xl"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-secondary">
            Close
          </button>
          {suggestion ? (
            mode === 'selection' ||
            operation === 'intro_conclusion' ||
            operation === 'outline' ? (
              <button
                type="button"
                onClick={handleInsertSelection}
                disabled={applying || !editableText.trim()}
                className="btn-primary disabled:opacity-50"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                {applying ? 'Inserting...' : 'Insert Approved Text into Editor'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleApplyFull}
                disabled={applying}
                className="btn-primary disabled:opacity-50"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                {applying ? 'Applying...' : 'Apply Approved Suggestions'}
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="btn-primary disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {loading ? 'Generating...' : 'Run AI Assistant'}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {/* Provider Status Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-200 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-neutral-700">Active Provider:</span>
            {configuredProviders.length > 0 ? (
              <select
                value={selectedProviderId}
                onChange={(e) => setSelectedProviderId(e.target.value)}
                className="border border-neutral-200 rounded px-2 py-0.5 text-xs bg-white text-neutral-800"
              >
                {configuredProviders.map((p) => (
                  <option key={p.provider_id} value={p.provider_id}>
                    {p.display_name} · {p.selected_model}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-neutral-500">
                {status?.providerName
                  ? `${status.providerName} · ${status.selectedModel}`
                  : 'None configured'}
              </span>
            )}
          </div>
          {status ? (
            status.configured && status.available ? (
              <span className="badge bg-success-100 text-success-700">
                Ready (Company AI)
              </span>
            ) : status.configured && !status.available ? (
              <span className="badge bg-warning-100 text-warning-800">
                Provider Disabled by Admin
              </span>
            ) : (
              <span className="badge bg-neutral-200 text-neutral-700">
                Not Configured
              </span>
            )
          ) : (
            <span className="text-[11px] text-neutral-400">Checking status...</span>
          )}
        </div>

        {status && !status.configured && (
          <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 text-blue-800 text-xs rounded-lg px-3 py-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              No shared company AI key is configured yet. An administrator can add one in{' '}
              <strong>Settings → AI Providers</strong> (<strong>Groq</strong> offers a free tier).
              Manual writing, SEO analysis, preview, and publishing work normally without AI.
            </span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 bg-warning-50 border border-warning-200 text-warning-800 text-xs rounded-lg px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Mode Switch */}
        <div className="flex gap-2 border-b border-neutral-100 pb-2">
          <button
            type="button"
            onClick={() => handleModeChange('article')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              mode === 'article'
                ? 'bg-primary-600 text-white'
                : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
            }`}
          >
            Article &amp; SEO Operations
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('selection')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              mode === 'selection'
                ? 'bg-primary-600 text-white'
                : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
            }`}
          >
            Selected Text / Paragraph
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="md:col-span-2">
            <label className="label">AI Operation</label>
            <select
              className="input"
              value={operation}
              onChange={(e) => {
                setOperation(e.target.value as BlogAiOperation);
                setSuggestion(null);
              }}
            >
              {(mode === 'article' ? ARTICLE_OPS : SELECTION_OPS).map((op) => (
                <option key={op.value} value={op.value}>
                  {op.label}
                </option>
              ))}
            </select>
          </div>

          {mode === 'selection' ? (
            <div className="md:col-span-2">
              <label className="label">Selected Text / Paragraph *</label>
              <textarea
                rows={4}
                className="input"
                value={selectedText}
                onChange={(e) => setSelectedText(e.target.value)}
                placeholder="Highlight text in the editor before opening AI Assist, or paste a paragraph here..."
              />
            </div>
          ) : (
            <div className="md:col-span-2">
              <label className="label">Topic / Brief</label>
              <input
                className="input"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={currentTitle || 'e.g., How to place a Crystal Tortoise in North direction'}
              />
            </div>
          )}

          <div>
            <label className="label">Category</label>
            <input
              className="input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g., Vastu Tips, Crystals"
            />
          </div>
          <div>
            <label className="label">Focus Keywords (comma-separated)</label>
            <input
              className="input"
              value={keywordsInput}
              onChange={(e) => setKeywordsInput(e.target.value)}
              placeholder="e.g., crystal tortoise vastu, north direction"
            />
          </div>
          <div>
            <label className="label">Target Audience</label>
            <input
              className="input"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder="e.g., Homeowners, working professionals"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">Length</label>
              <select
                className="input"
                value={length}
                onChange={(e) => setLength(e.target.value as 'short' | 'medium' | 'long')}
              >
                <option value="short">Short</option>
                <option value="medium">Medium</option>
                <option value="long">Long</option>
              </select>
            </div>
            <div>
              <label className="label">Tone</label>
              <input className="input" value={tone} onChange={(e) => setTone(e.target.value)} />
            </div>
          </div>
        </div>

        {suggestion && (
          <div className="border border-primary-100 bg-primary-50/40 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-primary-800">
                Editable AI Suggestion ({modelUsed || 'Groq Free'})
              </p>
              <button
                type="button"
                onClick={() => setSuggestion(null)}
                className="text-[11px] text-primary-700 hover:underline"
              >
                Reset / Run Again
              </button>
            </div>

            {suggestion.title && (
              <p className="text-xs">
                <span className="font-semibold text-neutral-700">Title:</span> {suggestion.title}
              </p>
            )}
            {suggestion.seo_title && (
              <p className="text-xs">
                <span className="font-semibold text-neutral-700">SEO Title:</span> {suggestion.seo_title}
              </p>
            )}
            {suggestion.meta_description && (
              <p className="text-xs">
                <span className="font-semibold text-neutral-700">Meta Description:</span>{' '}
                {suggestion.meta_description}
              </p>
            )}
            {suggestion.explanation && (
              <p className="text-xs text-neutral-600 italic">{suggestion.explanation}</p>
            )}

            {editableText !== '' && (
              <div>
                <label className="label">Review &amp; Edit Before Applying</label>
                <textarea
                  rows={7}
                  className="input bg-white font-mono text-[11px]"
                  value={editableText}
                  onChange={(e) => setEditableText(e.target.value)}
                />
              </div>
            )}

            {suggestion.fact_check_notes && suggestion.fact_check_notes.length > 0 && (
              <div className="bg-warning-50 border border-warning-200 rounded-lg p-2.5 text-[11px] text-warning-800 space-y-1">
                <p className="font-semibold flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Fact-Check Reminders
                </p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {suggestion.fact_check_notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
