import { describe, expect, it } from 'vitest';
import { hashSecret, verifySecret } from './password.util.js';

describe('password.util (Argon2id)', () => {
  it('hashes with Argon2id and verifies matching secrets', async () => {
    const hash = await hashSecret('StrongAdminPass!2026');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(verifySecret(hash, 'StrongAdminPass!2026')).resolves.toBe(
      true,
    );
    await expect(verifySecret(hash, 'WrongPassword')).resolves.toBe(false);
  });

  it('returns false when hash is missing without leaking exceptions', async () => {
    await expect(verifySecret(null, 'AnyPassword123')).resolves.toBe(false);
    await expect(verifySecret(undefined, 'AnyPassword123')).resolves.toBe(
      false,
    );
  });
});
