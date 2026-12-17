import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ImageDown, Play, Pause, RotateCcw, Trash2, RefreshCw,
  XCircle, AlertTriangle, Search, ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { formatBytes } from '../../lib/imageOptimization';
import {
  scanBucket, analyzePending, optimizeImage, switchReference, rollback,
  deleteOriginal, fetchAllRows, computeStats,
  type OptimizationRow,
} from '../../services/imageOptimizationService';

const BATCH_SIZE = 4;
const CONCURRENCY = 2;

type RunPhase = 'idle' | 'running' | 'paused';

export default function ImageOptimizationTab() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState<OptimizationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [phase, setPhase] = useState<RunPhase>('idle');
  const [previewRow, setPreviewRow] = useState<OptimizationRow | null>(null);
  const [confirmCleanup, setConfirmCleanup] = useState<OptimizationRow | null>(null);
  const pauseRef = useRef(false);
  const runningRef = useRef(false);

  const loadRows = useCallback(async () => {
    try {
      const data = await fetchAllRows();
      setRows(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load optimization status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const handleScan = async () => {
    setScanning(true);
    try {
      const result = await scanBucket();
      await loadRows();
      if (result.errors.length) {
        toast.error(`Scan found ${result.inserted} new image(s), but some failed to record: ${result.errors[0]}`);
      } else {
        toast.success(`Scan complete — ${result.total} file(s) in storage, ${result.inserted} new`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setScanning(false);
    }
  };

  const processNextBatch = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    try {
      while (!pauseRef.current) {
        const current = await fetchAllRows();
        const queue = current.filter(r => ['pending', 'analyzed', 'failed'].includes(r.status));
        if (queue.length === 0) {
          toast.success('Nothing left to optimize — every image is processed');
          break;
        }
        const batch = queue.slice(0, BATCH_SIZE);
        for (const row of batch) {
          if (pauseRef.current) break;
          await optimizeImage(row);
        }
        // Switch live references for rows that are optimized and verified.
        for (const row of batch) {
          if (pauseRef.current) break;
          if (row.status === 'optimized') await switchReference(row);
        }
        setRows(await fetchAllRows());
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Batch failed');
    } finally {
      runningRef.current = false;
      pauseRef.current = false;
      setPhase('idle');
      await loadRows();
    }
  };

  const startBatch = () => {
    pauseRef.current = false;
    setPhase('running');
    void processNextBatch();
  };

  const pauseBatch = () => {
    pauseRef.current = true;
    setPhase('paused');
  };

  const retryRow = async (row: OptimizationRow) => {
    const outcome = await optimizeImage(row);
    if (outcome.ok) await switchReference(row);
    toast[outcome.ok ? 'success' : 'error'](outcome.ok ? 'Image optimized' : outcome.error || 'Failed');
    await loadRows();
  };

  const handleRollback = async (row: OptimizationRow) => {
    const outcome = await rollback(row);
    toast[outcome.ok ? 'success' : 'error'](outcome.ok ? 'Reverted to original' : outcome.error || 'Rollback failed');
    await loadRows();
  };

  const handleCleanup = async (row: OptimizationRow) => {
    const outcome = await deleteOriginal(row);
    toast[outcome.ok ? 'success' : 'error'](outcome.ok ? 'Original deleted — storage reclaimed' : outcome.error || 'Cleanup failed');
    setConfirmCleanup(null);
    await loadRows();
  };

  const handleAnalyze = async () => {
    const unmeasured = rows.filter(r => !r.source_width && r.status === 'pending');
    if (unmeasured.length === 0) {
      toast.success('All images already measured');
      return;
    }
    setScanning(true);
    try {
      await analyzePending(unmeasured);
      await loadRows();
    } finally {
      setScanning(false);
    }
  };

  if (!isAdmin) {
    return <div className="p-6 text-sm text-neutral-500">Admin access required.</div>;
  }

  const stats = computeStats(rows);
  const optimizedRows = rows.filter(r => r.status === 'switched' || r.status === 'optimized');
  const savings = stats.sourceBytes > 0
    ? Math.max(0, Math.round(((stats.sourceBytes - stats.optimizedBytes - stats.originalsBytes) / stats.sourceBytes) * 100))
    : 0;
  const queueRemaining = rows.filter(r => ['pending', 'analyzed', 'failed'].includes(r.status)).length;

  return (
    <div className="p-5 space-y-5 max-w-5xl">
      <div>
        <h2 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
          <ImageDown className="w-4 h-4 text-primary-600" /> Image Optimization
        </h2>
        <p className="text-[11px] text-neutral-500 mt-0.5">
          Scan product images, optimize them to fast-loading WebP, and switch live references after verification.
          Originals are preserved until you explicitly delete them.
        </p>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Images', value: String(stats.total) },
          { label: 'Awaiting', value: String(queueRemaining) },
          { label: 'Optimized / live', value: String(optimizedRows.length) },
          { label: 'Failed', value: String(stats.failed) },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-lg border border-neutral-200 p-3">
            <div className="text-lg font-bold text-neutral-900">{s.value}</div>
            <div className="text-[11px] text-neutral-500">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-lg border border-neutral-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleScan}
            disabled={scanning || phase === 'running'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-neutral-300 text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning…' : 'Scan for images'}
          </button>
          {phase === 'running' ? (
            <button
              onClick={pauseBatch}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-amber-600 text-white hover:bg-amber-700"
            >
              <Pause className="w-3.5 h-3.5" /> Pause
            </button>
          ) : (
            <button
              onClick={startBatch}
              disabled={queueRemaining === 0 || scanning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {queueRemaining > 0 ? `Optimize next ${Math.min(BATCH_SIZE, queueRemaining)} (${queueRemaining} left)` : 'All optimized'}
            </button>
          )}
          <button
            onClick={handleAnalyze}
            disabled={scanning || phase === 'running'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-neutral-300 text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            <Search className="w-3.5 h-3.5" /> Measure originals
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
          <div>
            <div className="text-neutral-400">Originals still stored</div>
            <div className="font-semibold text-neutral-800">{formatBytes(stats.sourceBytes)}</div>
          </div>
          <div>
            <div className="text-neutral-400">Optimized versions</div>
            <div className="font-semibold text-neutral-800">{formatBytes(stats.optimizedBytes)}</div>
          </div>
          <div>
            <div className="text-neutral-400">Preserved originals</div>
            <div className="font-semibold text-neutral-800">{formatBytes(stats.originalsBytes)}</div>
          </div>
          <div>
            <div className="text-neutral-400">Reclaimable now</div>
            <div className="font-semibold text-green-700">{formatBytes(stats.originalsBytes)}</div>
          </div>
        </div>
        {optimizedRows.length > 0 && (
          <p className="text-[11px] text-green-700 bg-green-50 border border-green-200 rounded-md px-3 py-2">
            Savings across {optimizedRows.length} optimized image(s): approximately {savings}% smaller once preserved
            originals are cleaned up.
          </p>
        )}
      </div>

      {/* Rows */}
      <div className="space-y-2">
        {loading ? (
          <div className="text-xs text-neutral-400 py-6 text-center">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="text-xs text-neutral-400 py-6 text-center">
            No images tracked yet. Run “Scan for images” first.
          </div>
        ) : (
          rows.map(row => (
            <ImageRowCard
              key={row.id}
              row={row}
              busy={phase === 'running'}
              onPreview={() => setPreviewRow(row)}
              onRetry={() => void retryRow(row)}
              onRollback={() => void handleRollback(row)}
              onCleanup={() => setConfirmCleanup(row)}
            />
          ))
        )}
      </div>

      {previewRow && (
        <PreviewModal row={previewRow} onClose={() => setPreviewRow(null)} />
      )}

      {confirmCleanup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-5 space-y-3">
            <div className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-sm font-bold">Delete preserved original?</h3>
            </div>
            <p className="text-xs text-neutral-600 leading-relaxed">
              The optimized version is live for <strong>{confirmCleanup.source_path.split('/').pop()}</strong>. Deleting
              the preserved original is permanent — the optimized WebP becomes the only copy. Verify the image looks
              right on the product page first.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmCleanup(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-neutral-300 text-neutral-700 hover:bg-neutral-50"
              >
                Keep original
              </button>
              <button
                onClick={() => void handleCleanup(confirmCleanup)}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-red-600 text-white hover:bg-red-700"
              >
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const STATUS_STYLES: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Awaiting', cls: 'bg-neutral-100 text-neutral-600' },
  analyzed: { label: 'Measured', cls: 'bg-blue-50 text-blue-700' },
  optimized: { label: 'Optimized (not live)', cls: 'bg-amber-50 text-amber-700' },
  switched: { label: 'Live', cls: 'bg-green-50 text-green-700' },
  skipped: { label: 'Skipped', cls: 'bg-neutral-100 text-neutral-500' },
  failed: { label: 'Failed', cls: 'bg-red-50 text-red-700' },
};

function ImageRowCard({
  row, busy, onPreview, onRetry, onRollback, onCleanup,
}: {
  row: OptimizationRow;
  busy: boolean;
  onPreview: () => void;
  onRetry: () => void;
  onRollback: () => void;
  onCleanup: () => void;
}) {
  const status = STATUS_STYLES[row.status] || STATUS_STYLES.pending;
  const fileName = row.source_path.split('/').pop();
  const savingsPct =
    row.source_size_bytes && row.optimized_size_bytes
      ? Math.max(0, Math.round((1 - (row.optimized_size_bytes + (row.thumb_size_bytes ?? 0)) / row.source_size_bytes) * 100))
      : null;

  return (
    <div className="bg-white rounded-lg border border-neutral-200 p-3 flex items-start gap-3">
      <img
        src={row.optimized_path ? publicUrl(row.optimized_path) : row.source_url}
        alt={fileName || 'product image'}
        className="w-14 h-14 rounded-md object-cover border border-neutral-100 flex-shrink-0"
        loading="lazy"
        decoding="async"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${status.cls}`}>{status.label}</span>
          <span className="text-[11px] text-neutral-400 capitalize">{row.context}</span>
          {savingsPct !== null && (
            <span className="text-[10px] font-semibold text-green-700">−{savingsPct}%</span>
          )}
        </div>
        <div className="text-xs font-medium text-neutral-800 truncate mt-0.5">{fileName}</div>
        <div className="text-[11px] text-neutral-500">
          {formatBytes(row.source_size_bytes)}
          {row.source_width ? ` · ${row.source_width}×${row.source_height}` : ''}
          {row.optimized_size_bytes ? ` → ${formatBytes(row.optimized_size_bytes + (row.thumb_size_bytes ?? 0))} WebP (${row.optimized_width}×${row.optimized_height})` : ''}
        </div>
        {row.error && (
          <div className="text-[11px] text-red-600 mt-0.5 flex items-center gap-1">
            <XCircle className="w-3 h-3" /> {row.error} {row.attempts > 1 && `(after ${row.attempts} tries)`}
          </div>
        )}
        {row.skip_reason && (
          <div className="text-[11px] text-neutral-400 mt-0.5">{row.skip_reason}</div>
        )}
      </div>
      <div className="flex items-center gap-1 flex-shrink-0">
        <button onClick={onPreview} title="Compare original vs optimized"
          className="p-1.5 rounded hover:bg-neutral-100 text-neutral-500 hover:text-neutral-800">
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
        {['failed', 'pending', 'analyzed'].includes(row.status) && !busy && (
          <button onClick={onRetry} title="Optimize this image"
            className="p-1.5 rounded hover:bg-neutral-100 text-neutral-500 hover:text-neutral-800">
            <Play className="w-3.5 h-3.5" />
          </button>
        )}
        {row.status === 'switched' && row.original_path && (
          <>
            <button onClick={onRollback} title="Revert to original"
              className="p-1.5 rounded hover:bg-neutral-100 text-neutral-500 hover:text-neutral-800">
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button onClick={onCleanup} title="Delete preserved original"
              className="p-1.5 rounded hover:bg-red-50 text-red-500 hover:text-red-700">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function publicUrl(path: string): string {
  // The bucket is public; build the URL from the project origin used elsewhere.
  const base = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/$/, '');
  return `${base}/storage/v1/object/public/product-images/${path}`;
}

function PreviewModal({ row, onClose }: { row: OptimizationRow; onClose: () => void }) {
  const fileName = row.source_path.split('/').pop();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-neutral-900">{fileName}</h3>
          <button onClick={onClose} className="text-xs text-neutral-500 hover:text-neutral-800">Close</button>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-[11px] font-semibold text-neutral-500 mb-1.5">Original</div>
            <img src={row.original_path ? `${publicUrl(row.original_path)}` : row.source_url}
              alt="original" className="w-full rounded-lg border border-neutral-200" />
            <div className="text-[11px] text-neutral-500 mt-1">
              {formatBytes(row.original_path ? row.source_size_bytes : row.source_size_bytes)}
              {row.source_width ? ` · ${row.source_width}×${row.source_height}` : ''}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-semibold text-neutral-500 mb-1.5">Optimized (WebP)</div>
            {row.optimized_path ? (
              <>
                <img src={publicUrl(row.optimized_path)} alt="optimized"
                  className="w-full rounded-lg border border-neutral-200" />
                <div className="text-[11px] text-neutral-500 mt-1">
                  {formatBytes(row.optimized_size_bytes)}
                  {row.optimized_width ? ` · ${row.optimized_width}×${row.optimized_height}` : ''}
                </div>
              </>
            ) : (
              <div className="text-xs text-neutral-400 py-8 text-center border border-dashed border-neutral-200 rounded-lg">
                Not optimized yet
              </div>
            )}
          </div>
        </div>
        {row.product_id && (
          <div className="text-[11px] text-neutral-500">
            Product: <span className="font-mono">{row.product_id}</span> · role: <span className="capitalize">{row.context}</span>
          </div>
        )}
      </div>
    </div>
  );
}
