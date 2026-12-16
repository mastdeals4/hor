import { useEffect, useState } from 'react';
import { History, RotateCcw, Clock, User } from 'lucide-react';
import Modal from '../ui/Modal';
import ConfirmDialog from '../ui/ConfirmDialog';
import { fetchBlogRevisions, restoreBlogRevision } from '../../services/blogService';
import { sanitizeBlogHtml } from '../../lib/blogSanitize';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../ui/Toast';
import type { BlogPost, BlogPostRevision } from '../../types/blog';

interface BlogRevisionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  post: BlogPost | null;
  onRestored: (updatedPost: BlogPost) => void;
}

export default function BlogRevisionsModal({
  isOpen,
  onClose,
  post,
  onRestored,
}: BlogRevisionsModalProps) {
  const { user, profile } = useAuth();
  const toast = useToast();
  const [revisions, setRevisions] = useState<BlogPostRevision[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<BlogPostRevision | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<BlogPostRevision | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!isOpen || !post) return;
    setLoading(true);
    setSelected(null);
    fetchBlogRevisions(post.id)
      .then((list) => {
        setRevisions(list);
        if (list.length > 0) setSelected(list[0]);
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : 'Failed to load revisions');
      })
      .finally(() => setLoading(false));
  }, [isOpen, post, toast]);

  const handleRestore = async () => {
    if (!post || !confirmRestore) return;
    setRestoring(true);
    try {
      const updated = await restoreBlogRevision(
        post,
        confirmRestore,
        user?.id ?? null,
        profile?.display_name || profile?.username || 'Editor'
      );
      toast.success(`Restored revision #${confirmRestore.revision_number} as new version`);
      setConfirmRestore(null);
      onRestored(updated);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to restore revision');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Revision History"
        subtitle={post ? `${post.title} (/${post.slug})` : undefined}
        size="2xl"
      >
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : revisions.length === 0 ? (
          <div className="text-center py-12 text-neutral-400">
            <History className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p className="text-xs">No saved revisions yet for this article.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-h-[380px]">
            {/* Revision list */}
            <div className="border border-neutral-200 rounded-xl overflow-y-auto max-h-[460px] divide-y divide-neutral-100">
              {revisions.map((rev, idx) => {
                const isSelected = selected?.id === rev.id;
                return (
                  <button
                    key={rev.id}
                    type="button"
                    onClick={() => setSelected(rev)}
                    className={`w-full text-left p-3 transition-colors ${
                      isSelected ? 'bg-primary-50/70' : 'hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-neutral-800">
                        Revision #{rev.revision_number}
                      </span>
                      {idx === 0 && (
                        <span className="badge bg-success-100 text-success-700 text-[9px]">
                          Latest
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-medium text-neutral-700 truncate mt-1">
                      {rev.title}
                    </p>
                    <div className="flex items-center gap-2 mt-1 text-[10px] text-neutral-400">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-2.5 h-2.5" />
                        {rev.changed_by_name || 'Editor'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        {new Date(rev.created_at).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected revision preview */}
            <div className="md:col-span-2 border border-neutral-200 rounded-xl p-4 flex flex-col max-h-[460px]">
              {selected ? (
                <>
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-neutral-100 shrink-0">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-neutral-900 truncate">
                        {selected.title}
                      </h3>
                      <p className="text-[11px] text-neutral-500 truncate">
                        Slug: /{selected.slug || post?.slug}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => setConfirmRestore(selected)}
                      className="btn-primary shrink-0 disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore This Version
                    </button>
                  </div>
                  <div
                    className="flex-1 overflow-y-auto pt-3 prose prose-sm max-w-none text-neutral-800 [&_img]:rounded-lg [&_img]:max-w-full"
                    dangerouslySetInnerHTML={{
                      __html:
                        sanitizeBlogHtml(selected.content_html) ||
                        '<p class="text-neutral-400">Empty content</p>',
                    }}
                  />
                </>
              ) : (
                <p className="text-xs text-neutral-400 m-auto">
                  Select a revision to preview
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmRestore)}
        onClose={() => setConfirmRestore(null)}
        onConfirm={() => void handleRestore()}
        title="Restore Revision"
        message={`Restore Revision #${confirmRestore?.revision_number} ("${confirmRestore?.title}")?`}
        warning="This creates a new saved version without erasing your revision history."
        confirmLabel="Restore"
      />
    </>
  );
}
