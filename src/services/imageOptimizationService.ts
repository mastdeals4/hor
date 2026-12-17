// Bulk product-image optimization workflow.
// Discovers every image file in the `product-images` bucket, matches it to the
// product reference that points at it (products.image_url or product_images
// rows), then optimizes in admin-controlled batches: generate WebP variants in
// the browser, upload them, switch the live reference, and only later delete
// the preserved original after explicit admin approval.
import { supabase } from '../lib/supabase';
import { generateVariants, formatBytes } from '../lib/imageOptimization';

export type OptimizationStatus = 'pending' | 'analyzed' | 'optimized' | 'switched' | 'skipped' | 'failed';

export interface OptimizationRow {
  id: string;
  source_path: string;
  source_url: string;
  product_id: string | null;
  context: string;
  source_size_bytes: number | null;
  source_mimetype: string | null;
  source_width: number | null;
  source_height: number | null;
  optimized_path: string | null;
  thumb_path: string | null;
  optimized_size_bytes: number | null;
  thumb_size_bytes: number | null;
  optimized_width: number | null;
  optimized_height: number | null;
  status: OptimizationStatus;
  skip_reason: string | null;
  error: string | null;
  attempts: number;
  original_path: string | null;
  original_preserved: boolean;
  scanned_at: string;
  optimized_at: string | null;
  switched_at: string | null;
}

const BUCKET = 'product-images';
const MAX_ATTEMPTS = 3;

const pathToUrl = (path: string): string =>
  supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

const extractPathFromUrl = (url: string): string | null => {
  const marker = '/storage/v1/object/public/product-images/';
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  try {
    return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
  } catch {
    return null;
  }
};

export interface ScanResult {
  inserted: number;
  total: number;
  errors: string[];
}

/** Discover every object in the bucket and record any that are referenced by products. */
export async function scanBucket(): Promise<ScanResult> {
  const result: ScanResult = { inserted: 0, total: 0, errors: [] };
  const referenced = new Map<string, { productId: string | null; context: 'primary' | 'gallery' }>();

  const { data: products, error: prodErr } = await supabase
    .from('products')
    .select('id, image_url');
  if (prodErr) throw prodErr;
  for (const p of products || []) {
    if (!p.image_url) continue;
    const path = extractPathFromUrl(p.image_url);
    if (path) referenced.set(path, { productId: p.id, context: 'primary' });
  }

  const { data: galleryRows, error: galErr } = await supabase
    .from('product_images')
    .select('product_id, url');
  if (galErr) throw galErr;
  for (const g of galleryRows || []) {
    const path = extractPathFromUrl(g.url);
    if (path && !referenced.has(path)) {
      referenced.set(path, { productId: g.product_id, context: 'gallery' });
    }
  }

  // Walk each known folder (list('') returns folder prefixes, not files).
  const paths: { path: string; size: number | null; mimetype: string | null }[] = [];
  for (const folder of ['products', 'gallery', '_originals']) {
    let folderOffset = 0;
    while (true) {
      const { data, error } = await supabase.storage.from(BUCKET).list(folder, {
        limit: 1000,
        offset: folderOffset,
        sortBy: { column: 'name', order: 'asc' },
      });
      if (error) throw error;
      const files = (data || []).filter(f => f.id !== null && f.name);
      for (const f of files) {
        paths.push({
          path: `${folder}/${f.name}`,
          size: f.metadata?.size ?? null,
          mimetype: f.metadata?.mimetype ?? null,
        });
      }
      if (!data || data.length < 1000) break;
      folderOffset += 1000;
    }
  }

  result.total = paths.length;

  // Skip files this workflow itself created (optimized variants and preserved originals).
  const workflowFiles = paths.filter(p => !p.path.startsWith('_originals/') && !/-(detail|thumb)\.webp$/.test(p.path));

  const existing = new Set<string>();
  {
    let from = 0;
    while (true) {
      const { data, error } = await supabase
        .from('product_image_optimizations')
        .select('source_path')
        .range(from, from + 999);
      if (error) throw error;
      (data || []).forEach(r => existing.add(r.source_path));
      if (!data || data.length < 1000) break;
      from += 1000;
    }
  }

  const toInsert = workflowFiles
    .filter(p => !existing.has(p.path))
    .map(p => {
      const ref = referenced.get(p.path);
      return {
        source_path: p.path,
        source_url: pathToUrl(p.path),
        product_id: ref?.productId ?? null,
        context: ref?.context ?? 'orphan',
        source_size_bytes: p.size,
        source_mimetype: p.mimetype,
        status: 'pending' as const,
      };
    });

  for (let i = 0; i < toInsert.length; i += 200) {
    const chunk = toInsert.slice(i, i + 200);
    const { error } = await supabase.from('product_image_optimizations').insert(chunk);
    if (error) {
      result.errors.push(error.message);
    } else {
      result.inserted += chunk.length;
    }
  }
  return result;
}

/** Read dimensions of an image URL (no re-encoding). */
async function measureUrl(url: string): Promise<{ width: number; height: number } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const dims = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return dims;
  } catch {
    return null;
  }
}

/** Fill in source dimensions for rows that don't have them yet. */
export async function analyzePending(rows: OptimizationRow[]): Promise<void> {
  const concurrency = 4;
  let idx = 0;
  const workers = Array.from({ length: Math.min(concurrency, rows.length) }, async () => {
    while (idx < rows.length) {
      const row = rows[idx++];
      if (row.source_width && row.source_height) continue;
      const dims = await measureUrl(row.source_url);
      const updates: Partial<OptimizationRow> = {};
      if (dims) {
        updates.source_width = dims.width;
        updates.source_height = dims.height;
      }
      updates.status = dims
        ? (row.status === 'pending' ? 'analyzed' : row.status)
        : 'failed';
      if (!dims) updates.error = 'Could not load image to measure dimensions';
      const { error } = await supabase
        .from('product_image_optimizations')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', row.id);
      if (error) console.error('analyze update failed:', error.message);
      Object.assign(row, updates);
    }
  });
  await Promise.all(workers);
}

/** Decide whether a source image is worth optimizing. */
export function shouldSkip(row: OptimizationRow): string | null {
  if (row.source_mimetype === 'image/webp' && (row.source_size_bytes ?? 0) < 300 * 1024) {
    return 'Already a small WebP';
  }
  if ((row.source_size_bytes ?? 0) < 40 * 1024) {
    return 'Already small (< 40 KB)';
  }
  return null;
}

function derivePaths(sourcePath: string): {
  optimizedPath: string;
  thumbPath: string;
  originalPath: string;
} {
  const folder = sourcePath.includes('/') ? sourcePath.slice(0, sourcePath.indexOf('/')) : 'products';
  const base = sourcePath.slice(sourcePath.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
  return {
    optimizedPath: `${folder}/${base}-detail.webp`,
    thumbPath: `${folder}/${base}-thumb.webp`,
    originalPath: `_originals/${base}${sourcePath.slice(sourcePath.lastIndexOf('.'))}`,
  };
}

async function uploadBlob(path: string, blob: Blob): Promise<void> {
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { upsert: true, contentType: 'image/webp' });
  if (error) throw new Error(`Upload failed: ${error.message}`);
}

export interface OptimizeOutcome {
  ok: boolean;
  error?: string;
  row?: OptimizationRow;
}

/**
 * Optimize one image: generate WebP variants in the browser, upload them,
 * then mark the row 'optimized'. Live references are NOT touched here —
 * that happens separately in switchReference().
 */
export async function optimizeImage(row: OptimizationRow, attempt = 1): Promise<OptimizeOutcome> {
  const skip = shouldSkip(row);
  if (skip) {
    const updates = { status: 'skipped' as const, skip_reason: skip, updated_at: new Date().toISOString() };
    const { error } = await supabase.from('product_image_optimizations').update(updates).eq('id', row.id);
    if (error) return { ok: false, error: error.message };
    Object.assign(row, updates);
    return { ok: true, row };
  }

  const { optimizedPath, thumbPath, originalPath } = derivePaths(row.source_path);
  try {
    const res = await fetch(row.source_url);
    if (!res.ok) throw new Error(`Could not download original (HTTP ${res.status})`);
    const blob = await res.blob();
    const { detail, thumb } = await generateVariants(blob);
    await uploadBlob(optimizedPath, detail.blob);
    await uploadBlob(thumbPath, thumb.blob);

    const updates = {
      status: 'optimized' as const,
      optimized_path: optimizedPath,
      thumb_path: thumbPath,
      optimized_size_bytes: detail.blob.size,
      thumb_size_bytes: thumb.blob.size,
      optimized_width: detail.width,
      optimized_height: detail.height,
      original_path: originalPath,
      error: null,
      skip_reason: null,
      attempts: row.attempts + 1,
      updated_at: new Date().toISOString(),
      optimized_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('product_image_optimizations').update(updates).eq('id', row.id);
    if (error) return { ok: false, error: error.message };
    Object.assign(row, updates);
    return { ok: true, row };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Optimization failed';
    const updates = {
      status: 'failed' as const,
      error: message,
      attempts: row.attempts + 1,
      updated_at: new Date().toISOString(),
    };
    await supabase.from('product_image_optimizations').update(updates).eq('id', row.id);
    Object.assign(row, updates);
    // Retry with backoff while attempts remain.
    if (attempt < MAX_ATTEMPTS) {
      await new Promise(r => setTimeout(r, 1000 * attempt));
      return optimizeImage(row, attempt + 1);
    }
    return { ok: false, error: message };
  }
}

/**
 * Switch the live reference(s) from the original to the optimized detail
 * image, and move the original into `_originals/` for safekeeping.
 * products.image_url and matching product_images rows are updated inside a
 * best-effort sequential flow; the primary marker and ordering are untouched.
 */
export async function switchReference(row: OptimizationRow): Promise<OptimizeOutcome> {
  if (!row.optimized_path) return { ok: false, error: 'Not optimized yet' };
  const optimizedUrl = pathToUrl(row.optimized_path);
  try {
    if (row.context === 'primary' && row.product_id) {
      const { error } = await supabase
        .from('products')
        .update({ image_url: optimizedUrl })
        .eq('id', row.product_id)
        .eq('image_url', row.source_url);
      if (error) throw error;
    } else if (row.context === 'gallery') {
      const { error } = await supabase
        .from('product_images')
        .update({ url: optimizedUrl })
        .eq('product_id', row.product_id!)
        .eq('url', row.source_url);
      if (error) throw error;
    } else {
      // Orphan file: nothing references it — just mark switched with no ref change.
    }

    // Move original into _originals/ (copy then delete; storage has no move API).
    const { originalPath } = derivePaths(row.source_path);
    if (!row.original_path || row.original_path !== originalPath) {
      const res = await fetch(row.source_url);
      if (!res.ok) throw new Error('Could not fetch original for preservation');
      const blob = await res.blob();
      await uploadBlobAny(originalPath, blob);
      const { error: delErr } = await supabase.storage.from(BUCKET).remove([row.source_path]);
      if (delErr) throw new Error(`Optimized file is live but original preservation failed: ${delErr.message}`);
    }

    const updates = {
      status: 'switched' as const,
      source_url: optimizedUrl,
      original_path: originalPath,
      switched_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('product_image_optimizations').update(updates).eq('id', row.id);
    if (error) throw error;
    Object.assign(row, updates);
    return { ok: true, row };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Switch failed';
    const updates = { error: message, updated_at: new Date().toISOString() };
    await supabase.from('product_image_optimizations').update(updates).eq('id', row.id);
    Object.assign(row, updates);
    return { ok: false, error: message };
  }
}

async function uploadBlobAny(path: string, blob: Blob): Promise<void> {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { upsert: true, contentType: mime });
  if (error) throw new Error(`Preservation upload failed: ${error.message}`);
}

/**
 * Roll a switched reference back to the preserved original.
 * Restores products.image_url / product_images.url, moves the original file
 * back, deletes the generated variants, and resets the row to 'analyzed'.
 */
export async function rollback(row: OptimizationRow): Promise<OptimizeOutcome> {
  try {
    if (!row.original_path) throw new Error('No preserved original recorded');
    const originalUrl = pathToUrl(row.original_path);
    const newSourcePath = row.source_path;

    // Restore file to its original location (source_path is unchanged by switch).
    const res = await fetch(originalUrl);
    if (!res.ok) throw new Error('Could not fetch preserved original');
    const blob = await res.blob();
    await uploadBlobAny(newSourcePath, blob);

    // Point live references back at the original.
    if (row.context === 'primary' && row.product_id) {
      const { error } = await supabase
        .from('products')
        .update({ image_url: pathToUrl(newSourcePath) })
        .eq('id', row.product_id)
        .eq('image_url', row.source_url);
      if (error) throw error;
    } else if (row.context === 'gallery' && row.product_id) {
      const { error } = await supabase
        .from('product_images')
        .update({ url: pathToUrl(newSourcePath) })
        .eq('product_id', row.product_id)
        .eq('url', row.source_url);
      if (error) throw error;
    }

    // Remove generated variants and the preserved copy under _originals/.
    const toRemove = [row.optimized_path, row.thumb_path, row.original_path].filter(Boolean) as string[];
    if (toRemove.length) await supabase.storage.from(BUCKET).remove(toRemove);

    const updates = {
      status: 'analyzed' as const,
      source_url: pathToUrl(newSourcePath),
      source_path: newSourcePath,
      optimized_path: null,
      thumb_path: null,
      optimized_size_bytes: null,
      thumb_size_bytes: null,
      optimized_width: null,
      optimized_height: null,
      original_path: null,
      switched_at: null,
      error: null,
      updated_at: new Date().toISOString(),
    };
    // source_path is the unique key and just changed, so update by id is fine.
    const { error } = await supabase.from('product_image_optimizations').update(updates).eq('id', row.id);
    if (error) throw error;
    Object.assign(row, updates);
    return { ok: true, row };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Rollback failed';
    const updates = { error: message, updated_at: new Date().toISOString() };
    await supabase.from('product_image_optimizations').update(updates).eq('id', row.id);
    Object.assign(row, updates);
    return { ok: false, error: message };
  }
}

/**
 * Permanently delete the preserved original of a switched row (storage reclaim).
 * Only allowed for rows that were verified switched.
 */
export async function deleteOriginal(row: OptimizationRow): Promise<OptimizeOutcome> {
  try {
    if (row.status !== 'switched') throw new Error('Only switched rows can be cleaned up');
    if (row.original_path) {
      const { error } = await supabase.storage.from(BUCKET).remove([row.original_path]);
      if (error) throw error;
    }
    const updates = {
      original_path: null,
      original_preserved: false,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('product_image_optimizations').update(updates).eq('id', row.id);
    if (error) throw error;
    Object.assign(row, updates);
    return { ok: true, row };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cleanup failed';
    await supabase.from('product_image_optimizations').update({ error: message }).eq('id', row.id);
    return { ok: false, error: message };
  }
}

export async function fetchAllRows(): Promise<OptimizationRow[]> {
  const all: OptimizationRow[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from('product_image_optimizations')
      .select('*')
      .order('scanned_at', { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    all.push(...((data || []) as OptimizationRow[]));
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return all;
}

export interface OptimizationStats {
  total: number;
  pending: number;
  analyzed: number;
  optimized: number;
  switched: number;
  skipped: number;
  failed: number;
  sourceBytes: number;
  optimizedBytes: number;
  originalsBytes: number;
}

export function computeStats(rows: OptimizationRow[]): OptimizationStats {
  const stats: OptimizationStats = {
    total: rows.length, pending: 0, analyzed: 0, optimized: 0,
    switched: 0, skipped: 0, failed: 0,
    sourceBytes: 0, optimizedBytes: 0, originalsBytes: 0,
  };
  for (const r of rows) {
    if (r.status in stats) (stats as unknown as Record<string, number>)[r.status]++;
    stats.sourceBytes += r.source_size_bytes ?? 0;
    if (r.optimized_size_bytes) stats.optimizedBytes += r.optimized_size_bytes;
    if (r.thumb_size_bytes) stats.optimizedBytes += r.thumb_size_bytes;
    if (r.original_path && r.source_size_bytes) stats.originalsBytes += r.source_size_bytes;
  }
  return stats;
}

export { formatBytes };
