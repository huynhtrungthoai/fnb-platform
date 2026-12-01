import { useMutation } from '@tanstack/react-query';

import { useApi } from '../provider';

import type { MediaPurpose } from '@fnb/contract';

/** Uploads one image; the result's `id` goes into the form that uses it. */
export function useUploadMedia(purpose: MediaPurpose) {
  const { media } = useApi();
  return useMutation({ mutationFn: (file: Blob) => media.upload(file, purpose) });
}

/** Address of a stored image, or null without one. */
export function useMediaUrl(id: string | null | undefined, variant: 'full' | 'thumb' = 'full') {
  const { media } = useApi();
  return id ? media.contentUrl(id, variant) : null;
}
