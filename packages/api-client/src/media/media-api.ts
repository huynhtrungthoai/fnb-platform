import { mediaSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { Media, MediaPurpose } from '@fnb/contract';

/** Calls of the image upload (CORE-42). */
export interface MediaApi {
  /** Uploads one image for a purpose; the API stores a WebP and a thumbnail. */
  upload(file: Blob, purpose: MediaPurpose): Promise<Media>;
  /** Address of a stored image (public, like a CDN link), or of its thumbnail. */
  contentUrl(id: string, variant?: 'full' | 'thumb'): string;
}

/** Binds the media calls to an HTTP client; `baseUrl` builds image addresses. */
export function createMediaApi(http: HttpClient, baseUrl: string): MediaApi {
  const origin = baseUrl.replace(/\/+$/, '');
  return {
    upload: (file, purpose) => http.post('/media', mediaSchema, { query: { purpose }, body: file }),
    contentUrl: (id, variant = 'full') =>
      `${origin}/media/${encodeURIComponent(id)}/content${variant === 'thumb' ? '?variant=thumb' : ''}`,
  };
}
