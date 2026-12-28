import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ENVELOPE_PREFIX = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const HEX_KEY_REGEX = /^[a-fA-F0-9]{64}$/;

function parseHexKey(hexKey: string): Buffer {
  if (!HEX_KEY_REGEX.test(hexKey)) {
    throw new Error(
      'TOKEN_ENCRYPTION_KEY must be a 64-character hexadecimal string (32 bytes).',
    );
  }
  return Buffer.from(hexKey, 'hex');
}

/**
 * Encrypts sensitive credentials (OAuth tokens, API keys, WordPress application passwords)
 * using AES-256-GCM with a random 96-bit IV and authenticated tag.
 */
export function encryptSecret(plaintext: string, hexKey: string): string {
  if (!plaintext) {
    throw new Error('Cannot encrypt an empty secret.');
  }

  const key = parseHexKey(hexKey);
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    ENVELOPE_PREFIX,
    iv.toString('base64'),
    tag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

export function decryptSecret(payload: string, hexKey: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== ENVELOPE_PREFIX) {
    throw new Error('Invalid encrypted secret envelope format.');
  }

  const [, ivB64, tagB64, dataB64] = parts;
  const key = parseHexKey(hexKey);
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');

  if (iv.length !== IV_LENGTH_BYTES || tag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw new Error('Corrupted encrypted secret parameters.');
  }

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function encryptJsonSecret<T>(value: T, hexKey: string): string {
  return encryptSecret(JSON.stringify(value), hexKey);
}

export function decryptJsonSecret<T>(payload: string, hexKey: string): T {
  const raw = decryptSecret(payload, hexKey);
  return JSON.parse(raw) as T;
}

export function isEncryptedEnvelope(value: string | null | undefined): boolean {
  if (!value) return false;
  return value.startsWith(`${ENVELOPE_PREFIX}:`);
}
