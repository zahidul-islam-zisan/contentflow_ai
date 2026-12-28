import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptJsonSecret,
  decryptSecret,
  encryptJsonSecret,
  encryptSecret,
  isEncryptedEnvelope,
} from './secret-cipher.util.js';

describe('secret-cipher.util', () => {
  const validHexKey = randomBytes(32).toString('hex');
  const wrongHexKey = randomBytes(32).toString('hex');

  it('encrypts and decrypts UTF-8 strings with unique non-deterministic IVs', () => {
    const plain = 'oauth_access_token_xyz_123456';
    const first = encryptSecret(plain, validHexKey);
    const second = encryptSecret(plain, validHexKey);

    expect(first).not.toBe(plain);
    expect(first).not.toBe(second);
    expect(isEncryptedEnvelope(first)).toBe(true);
    expect(decryptSecret(first, validHexKey)).toBe(plain);
    expect(decryptSecret(second, validHexKey)).toBe(plain);
  });

  it('encrypts and decrypts structured JSON credentials cleanly', () => {
    const creds = {
      applicationPassword: 'abcd efgh ijkl mnop',
      headerName: 'X-Api-Key',
    };
    const sealed = encryptJsonSecret(creds, validHexKey);
    expect(isEncryptedEnvelope(sealed)).toBe(true);
    expect(decryptJsonSecret<typeof creds>(sealed, validHexKey)).toEqual(creds);
  });

  it('rejects tampering, wrong keys, and malformed keys/envelopes', () => {
    const sealed = encryptSecret('super-secret', validHexKey);
    const tampered = `${sealed.slice(0, -2)}AA`;

    expect(() => decryptSecret(sealed, wrongHexKey)).toThrow();
    expect(() => decryptSecret(tampered, validHexKey)).toThrow();
    expect(() => decryptSecret('plaintext-not-sealed', validHexKey)).toThrow(
      /envelope/i,
    );
    expect(() => encryptSecret('', validHexKey)).toThrow(/empty/i);
    expect(() => encryptSecret('abc', 'short-key')).toThrow(/64-character/i);
  });
});
