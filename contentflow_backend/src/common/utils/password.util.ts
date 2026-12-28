import argon2 from 'argon2';

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
} as const;

let dummyHashPromise: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash(
      'contentflow-constant-time-dummy-password',
      ARGON2_OPTIONS,
    );
  }
  return dummyHashPromise;
}

export async function hashSecret(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2_OPTIONS);
}

/**
 * Verifies a password or token against an Argon2id hash.
 * When `hash` is null/undefined, runs against a dummy hash to prevent user-enumeration timing leaks.
 */
export async function verifySecret(
  hash: string | null | undefined,
  plain: string,
): Promise<boolean> {
  try {
    const target = hash ?? (await getDummyHash());
    const matches = await argon2.verify(target, plain);
    return Boolean(hash) && matches;
  } catch {
    return false;
  }
}
