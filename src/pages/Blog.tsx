import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Globe,
  Eye,
  Pencil,
  Trash2,
  Send,
  Archive,
  FileText,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  History,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/ui/Toast';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import BlogEditorView from '../components/blog/BlogEditorView';
import BlogPreviewModal from '../components/blog/BlogPreviewModal';
import BlogRevisionsModal from '../components/blog/BlogRevisionsModal';
import {
  deleteBlogPost,
  fetchBlogPostById,
  fetchBlogPosts,
  fetchContentSites,
  publishBlogPost,
  unpublishBlogPost,
} from '../services/blogService';
import type { BlogPost, BlogPostStatus, ContentSite } from '../types/blog';

type WorkspaceTab = 'all' | 'draft' | 'published';

interface BlogPageProps {
  defaultTab?: WorkspaceTab;
}

export default function Blog({ defaultTab = 'all' }: BlogPageProps) {
  const { user, canManageBlog, canBlog } = useAuth();
  const toast = useToast();

  const [sites, setSites] = useState<ContentSite[]>([]);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<WorkspaceTab>(defaultTab);
  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [editingPost, setEditingPost] = useState<BlogPost | null | undefined>(
    undefined
  ); // undefined = dashboard, null = new article, BlogPost = editing
  const [previewPost, setPreviewPost] = useState<BlogPost | null>(null);
  const [revisionsPost, setRevisionsPost] = useState<BlogPost | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BlogPost | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setTab(defaultTab);
    setEditingPost(undefined);
  }, [defaultTab]);

  const loadSites = useCallback(async () => {
    try {
      const s = await fetchContentSites();
      setSites(s);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load websites');
    }
  }, [toast]);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchBlogPosts({
        siteId: siteFilter,
        status: tab === 'all' ? 'all' : (tab as BlogPostStatus),
        category: categoryFilter,
        author: authorFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        search,
        page,
        pageSize,
      });
      setPosts(res.posts);
      setTotal(res.total);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load articles');
    } finally {
      setLoading(false);
    }
  }, [siteFilter, tab, categoryFilter, authorFilter, dateFrom, dateTo, search, page, toast]);

  useEffect(() => {
    void loadSites();
  }, [loadSites]);

  useEffect(() => {
    if (editingPost === undefined) {
      void loadPosts();
    }
  }, [loadPosts, editingPost]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    posts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort();
  }, [posts]);

  const authors = useMemo(() => {
    const set = new Set<string>();
    posts.forEach((p) => {
      if (p.author_name) set.add(p.author_name);
    });
    return Array.from(set).sort();
  }, [posts]);

  const authorizedSites = useMemo(
    () => sites.filter((s) => canBlog('view_dashboard', s.slug) || canBlog('create_articles', s.slug)),
    [sites, canBlog]
  );

  const openEdit = async (post: BlogPost) => {
    try {
      const fresh = await fetchBlogPostById(post.id);
      setEditingPost(fresh || post);
    } catch {
      setEditingPost(post);
    }
  };

  const handleTogglePublish = async (post: BlogPost) => {
    if (!canManageBlog || busyId) return;
    setBusyId(post.id);
    try {
      if (post.status === 'published') {
        await unpublishBlogPost(post.id, user?.id ?? null);
        toast.success(`Unpublished "${post.title}"`);
      } else {
        await publishBlogPost(post.id, user?.id ?? null);
        toast.success(`Published "${post.title}"`);
      }
      await loadPosts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteBlogPost(deleteTarget.id);
      toast.success('Article deleted');
      setDeleteTarget(null);
      await loadPosts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete article');
    }
  };

  const formatDate = (iso: string | null) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  if (!canManageBlog) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <EmptyState
          icon={FileText}
          title="Access Restricted"
          description="Your account role does not have permission to manage blog content."
        />
      </div>
    );
  }

  if (editingPost !== undefined) {
    const editableSites = sites.filter(
      (s) => canBlog('create_articles', s.slug) || canBlog('edit_own_articles', s.slug) || canBlog('edit_all_articles', s.slug)
    );
    return (
      <BlogEditorView
        sites={editableSites.length > 0 ? editableSites : sites}
        initialPost={editingPost}
        defaultSiteId={siteFilter !== 'all' ? siteFilter : (editableSites[0]?.id || sites[0]?.id)}
        onBack={() => {
          setEditingPost(undefined);
          void loadPosts();
        }}
        onSaved={(saved) => {
          setEditingPost(saved);
        }}
        onDeleted={() => {
          setEditingPost(undefined);
          void loadPosts();
        }}
      />
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-neutral-50">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="text-base font-bold text-neutral-900">Blog Management</h1>
          <p className="text-[11px] text-neutral-400">
            Central editorial workspace for House of Remedies &amp; Prachi Ful Fagar
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadPosts()}
            className="btn-secondary"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          {canBlog('create_articles') && (
            <button
              type="button"
              onClick={() => setEditingPost(null)}
              className="btn-primary"
            >
              <Plus className="w-3.5 h-3.5" />
              New Article
            </button>
          )}
        </div>
      </div>

      {/* Internal Tabs */}
      <div className="bg-white border-b border-neutral-100 px-5 flex items-center gap-5 shrink-0">
        {(
          [
            { id: 'all', label: 'All Articles' },
            { id: 'draft', label: 'Drafts' },
            { id: 'published', label: 'Published' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setPage(1);
            }}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors ${
              tab === t.id
                ? 'border-primary-600 text-primary-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters Bar */}
      <div className="bg-white border-b border-neutral-100 px-5 py-2.5 flex flex-wrap items-center gap-2.5 shrink-0">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search title or slug..."
            className="input pl-8"
          />
        </div>

        <select
          value={siteFilter}
          onChange={(e) => {
            setSiteFilter(e.target.value);
            setPage(1);
          }}
          className="input w-auto min-w-[170px]"
          aria-label="Filter by website"
        >
          <option value="all">All Websites</option>
          {authorizedSites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="input w-auto min-w-[140px]"
          aria-label="Filter by category"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={authorFilter}
          onChange={(e) => {
            setAuthorFilter(e.target.value);
            setPage(1);
          }}
          className="input w-auto min-w-[140px]"
          aria-label="Filter by author"
        >
          <option value="all">All Authors</option>
          {authors.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5 text-xs text-neutral-500">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="input w-auto"
            aria-label="From date"
          />
          <span>to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="input w-auto"
            aria-label="To date"
          />
        </div>
      </div>

      {/* Articles Table */}
      <div className="flex-1 overflow-y-auto p-5">
        <div className="bg-white rounded-xl border border-neutral-100 shadow-card overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : posts.length === 0 ? (
            <div className="py-12">
              <EmptyState
                icon={FileText}
                title="No articles found"
                description="Create your first blog article or adjust your filters."
                action={
                  <button
                    type="button"
                    onClick={() => setEditingPost(null)}
                    className="btn-primary"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New Article
                  </button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-neutral-50 border-b border-neutral-100">
                  <tr>
                    <th className="table-header">Article</th>
                    <th className="table-header">Website</th>
                    <th className="table-header">Category</th>
                    <th className="table-header">Author</th>
                    <th className="table-header">Status</th>
                    <th className="table-header">Created</th>
                    <th className="table-header">Published</th>
                    <th className="table-header">Updated</th>
                    <th className="table-header text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {posts.map((post) => (
                    <tr
                      key={post.id}
                      className="hover:bg-neutral-50/70 transition-colors"
                    >
                      <td className="table-cell max-w-xs">
                        <div className="flex items-center gap-2.5">
                          {post.cover_image_url ? (
                            <img
                              src={post.cover_image_url}
                              alt={post.cover_image_alt || post.title}
                              className="w-10 h-10 rounded-lg object-cover border border-neutral-200 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-neutral-100 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4 text-neutral-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => void openEdit(post)}
                              className="font-semibold text-neutral-900 hover:text-primary-700 truncate block text-left max-w-[230px]"
                            >
                              {post.title}
                            </button>
                            <p className="text-[10px] text-neutral-400 truncate max-w-[230px]">
                              /{post.slug}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="table-cell whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-orange-50 text-primary-700">
                          <Globe className="w-3 h-3" />
                          {post.site?.name || '—'}
                        </span>
                      </td>
                      <td className="table-cell whitespace-nowrap">
                        {post.category || <span className="text-neutral-300">—</span>}
                      </td>
                      <td className="table-cell whitespace-nowrap">{post.author_name}</td>
                      <td className="table-cell whitespace-nowrap">
                        <span
                          className={`badge ${
                            post.status === 'published'
                              ? 'bg-success-100 text-success-700'
                              : post.status === 'scheduled'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-neutral-100 text-neutral-600'
                          }`}
                        >
                          {post.status}
                        </span>
                      </td>
                      <td className="table-cell whitespace-nowrap text-neutral-500">
                        {formatDate(post.created_at)}
                      </td>
                      <td className="table-cell whitespace-nowrap text-neutral-500">
                        {formatDate(post.published_at)}
                      </td>
                      <td className="table-cell whitespace-nowrap text-neutral-500">
                        {formatDate(post.updated_at)}
                      </td>
                      <td className="table-cell whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewPost(post)}
                            className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-800"
                            title="Preview"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {(canBlog('edit_all_articles', post.site?.slug) ||
                            (canBlog('edit_own_articles', post.site?.slug) &&
                              (post.created_by === user?.id || post.author_id === user?.id))) && (
                            <button
                              type="button"
                              onClick={() => void openEdit(post)}
                              className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-primary-700"
                              title="Edit"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canBlog('restore_revisions', post.site?.slug) && (
                            <button
                              type="button"
                              onClick={() => setRevisionsPost(post)}
                              className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-800"
                              title="Revision History"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {(post.status === 'published'
                            ? canBlog('unpublish_articles', post.site?.slug)
                            : canBlog('publish_articles', post.site?.slug)) && (
                            <button
                              type="button"
                              disabled={busyId === post.id}
                              onClick={() => void handleTogglePublish(post)}
                              className={`p-1.5 rounded-lg hover:bg-neutral-100 ${
                                post.status === 'published'
                                  ? 'text-amber-600 hover:text-amber-700'
                                  : 'text-success-600 hover:text-success-700'
                              }`}
                              title={
                                post.status === 'published' ? 'Unpublish' : 'Publish'
                              }
                            >
                              {post.status === 'published' ? (
                                <Archive className="w-3.5 h-3.5" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          {canBlog('delete_articles', post.site?.slug) && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(post)}
                              className="p-1.5 rounded-lg hover:bg-error-50 text-neutral-400 hover:text-error-600"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {total > pageSize && (
            <div className="px-4 py-2.5 border-t border-neutral-100 flex items-center justify-between text-xs text-neutral-500">
              <span>
                Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of{' '}
                {total}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-secondary px-2 py-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 font-medium text-neutral-700">
                  Page {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="btn-secondary px-2 py-1 disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {previewPost && (
        <BlogPreviewModal
          isOpen={Boolean(previewPost)}
          onClose={() => setPreviewPost(null)}
          site={previewPost.site}
          title={previewPost.title}
          slug={previewPost.slug}
          excerpt={previewPost.excerpt}
          coverImageUrl={previewPost.cover_image_url}
          coverImageAlt={previewPost.cover_image_alt}
          contentHtml={previewPost.content_html}
          category={previewPost.category}
          tags={previewPost.tags}
          authorName={previewPost.author_name}
          publishedAt={previewPost.published_at}
          seoTitle={previewPost.seo_title}
          metaDescription={previewPost.meta_description}
          ogTitle={previewPost.og_title}
          ogDescription={previewPost.og_description}
          canonicalUrl={previewPost.canonical_url}
          faqs={previewPost.faq_json || []}
        />
      )}

      {revisionsPost && (
        <BlogRevisionsModal
          isOpen={Boolean(revisionsPost)}
          onClose={() => setRevisionsPost(null)}
          post={revisionsPost}
          onRestored={() => void loadPosts()}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Article"
        message={`Are you sure you want to delete "${deleteTarget?.title}"?`}
        warning="This will permanently remove the article and its revisions."
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
