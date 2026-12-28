import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { EncryptionService } from './encryption.service.js';

describe('EncryptionService', () => {
  it('encrypts and decrypts strings and JSON objects via ConfigService key', () => {
    const key = randomBytes(32).toString('hex');
    const config = {
      get: (path: string) => (path === 'encryption.tokenKey' ? key : undefined),
    } as unknown as ConfigService;

    const service = new EncryptionService(config);
    const sealed = service.encrypt('wp-app-pass-xyz');
    expect(sealed.startsWith('v1:')).toBe(true);
    expect(service.decrypt(sealed)).toBe('wp-app-pass-xyz');

    const sealedJson = service.encryptJson({ apiKey: 'key-123' });
    expect(service.decryptJson<{ apiKey: string }>(sealedJson)).toEqual({
      apiKey: 'key-123',
    });
  });

  it('throws on initialization when encryption.tokenKey is missing', () => {
    const emptyConfig = {
      get: () => undefined,
    } as unknown as ConfigService;

    expect(() => new EncryptionService(emptyConfig)).toThrow(
      /encryption\.tokenKey/,
    );
  });
});
