import { createClient } from '@supabase/supabase-js';
import type { Session } from '@supabase/supabase-js';
import { compressDetail } from './imageOptimization';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: 'pf-erp-auth',
    storage: localStorage,
    detectSessionInUrl: false,
  },
});

export const getSessionWithRetry = async (): Promise<Session | null> => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) return session;

    await new Promise(r => setTimeout(r, 300));
    const { data: { session: retrySession } } = await supabase.auth.getSession();
    return retrySession || null;
  } catch {
    return null;
  }
};

const isAuthRelatedError = (error: unknown): boolean => {
  const message = String((error as { message?: string })?.message || error || '').toLowerCase();
  return (
    message.includes('jwt') ||
    message.includes('auth') ||
    message.includes('permission') ||
    message.includes('not authenticated') ||
    message.includes('token')
  );
};

export const runQueryWithGlobalRecovery = async <T>(
  query: () => PromiseLike<{ data: T | null; error: unknown }>,
  options?: { allowEmpty?: boolean; label?: string; reloadOnFail?: boolean }
): Promise<{ data: T | null; error: unknown }> => {
  const reloadOnFail = options?.reloadOnFail ?? true;
  const label = options?.label || 'supabase-query';

  const shouldRetry = (error: unknown) => {
    if (error && isAuthRelatedError(error)) return true;
    return false;
  };

  let result = await query();
  if (!shouldRetry(result.error)) return result;

  console.warn(`[${label}] query needs recovery`, { error: result.error, data: result.data });
  const session = await getSessionWithRetry();
  if (!session) {
    if (reloadOnFail) window.location.reload();
    return result;
  }

  result = await query();
  if (!shouldRetry(result.error)) return result;

  console.error(`[${label}] retry failed`, { error: result.error, data: result.data });
  if (reloadOnFail) window.location.reload();
  return result;
};

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

interface UploadError {
  message: string;
}

const validateImageFile = (file: File): UploadError | null => {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return { message: 'Invalid file type. Only JPEG, PNG, and WebP are allowed.' };
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return { message: 'File too large. Maximum size is 5MB.' };
  }
  return null;
};

// Every product image is compressed client-side before upload (max 1200px
// side, WebP), so the bucket never receives a multi-megabyte original.
const prepareImageForUpload = async (file: File): Promise<Blob> => {
  try {
    const result = await compressDetail(file);
    return result.blob;
  } catch (err) {
    console.warn('Image compression unavailable, uploading original:', err);
    return file;
  }
};

export const uploadProductImage = async (file: File, productId: string): Promise<string | null> => {
  const validationError = validateImageFile(file);
  if (validationError) {
    console.error(validationError.message);
    return null;
  }
  const blob = await prepareImageForUpload(file);
  const path = `products/${productId}_${Date.now()}.webp`;
  const { error } = await supabase.storage.from('product-images').upload(path, blob, {
    upsert: true,
    contentType: 'image/webp',
  });
  if (error) {
    console.error('Upload error:', error);
    return null;
  }
  const { data } = supabase.storage.from('product-images').getPublicUrl(path);
  return data.publicUrl;
};

export const uploadProductGalleryImage = async (file: File, productId?: string, folder: string = 'gallery'): Promise<string | null> => {
  const validationError = validateImageFile(file);
  if (validationError) {
    console.error(validationError.message);
    return null;
  }
  const blob = await prepareImageForUpload(file);
  const random = Math.random().toString(36).slice(2, 8);
  const safeFolder = folder.replace(/[^a-z0-9_-]/gi, '') || 'gallery';
  const path = `${safeFolder}/${productId || 'tmp'}_${Date.now()}_${random}.webp`;
  const { error } = await supabase.storage.from('product-images').upload(path, blob, {
    upsert: false,
    contentType: 'image/webp',
  });
  if (error) {
    console.error('Gallery upload error:', error);
    return null;
  }
  const { data } = supabase.storage.from('product-images').getPublicUrl(path);
  return data.publicUrl;
};
