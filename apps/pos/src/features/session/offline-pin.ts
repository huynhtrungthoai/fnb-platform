import { argon2id } from 'hash-wasm';

import type { OfflinePin } from '@fnb/contract';

/** Output length of the server's Argon2id hashes (`@node-rs/argon2` default). */
const HASH_LENGTH = 32;

function base64ToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Compares two strings in time that does not depend on where they differ. */
function sameText(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    diff |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return diff === 0;
}

/**
 * Checks a PIN offline (D-22, 06 section 7.3): Argon2id with the snapshot's salt and cost, then
 * HMAC-SHA256 with the device key, compared with `keyedHash`. Without the device key no PIN can
 * be tested, so a copied database gives nothing away.
 */
export async function verifyOfflinePin(
  data: OfflinePin,
  pin: string,
  deviceKey: CryptoKey,
): Promise<boolean> {
  if (data.version !== 19 || data.parallelism < 1) {
    return false;
  }
  const raw = await argon2id({
    password: pin,
    salt: base64ToBytes(data.salt),
    parallelism: data.parallelism,
    iterations: data.timeCost,
    memorySize: data.memoryCost,
    hashLength: HASH_LENGTH,
    outputType: 'binary',
  });
  const signature = await crypto.subtle.sign('HMAC', deviceKey, new Uint8Array(raw));
  return sameText(bytesToBase64Url(new Uint8Array(signature)), data.keyedHash);
}
