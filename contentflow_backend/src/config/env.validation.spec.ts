import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.validation.js';

const validBase = {
  NODE_ENV: 'test',
  PORT: '3000',
  API_PREFIX: 'api/v1',
  DATABASE_URL: 'postgresql://postgres:secret@localhost:5432/contentflow_test',
  JWT_ACCESS_SECRET: 'a'.repeat(48),
  JWT_ACCESS_EXPIRES_IN: '15m',
  REFRESH_TOKEN_SECRET: 'b'.repeat(48),
  REFRESH_TOKEN_EXPIRES_IN: '7d',
  FRONTEND_URL: 'http://localhost:5173',
  TOKEN_ENCRYPTION_KEY: 'd'.repeat(64),
};

describe('validateEnv', () => {
  it('accepts a valid environment configuration', () => {
    const parsed = validateEnv(validBase);
    expect(parsed.PORT).toBe(3000);
    expect(parsed.NODE_ENV).toBe('test');
    expect(parsed.API_PREFIX).toBe('api/v1');
  });

  it('rejects missing or non-postgres DATABASE_URL', () => {
    expect(() =>
      validateEnv({ ...validBase, DATABASE_URL: 'mysql://localhost/db' }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects short JWT secrets', () => {
    expect(() =>
      validateEnv({ ...validBase, JWT_ACCESS_SECRET: 'too-short' }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects identical access and refresh token secrets', () => {
    const sameSecret = 'c'.repeat(48);
    expect(() =>
      validateEnv({
        ...validBase,
        JWT_ACCESS_SECRET: sameSecret,
        REFRESH_TOKEN_SECRET: sameSecret,
      }),
    ).toThrow(/must be different from JWT_ACCESS_SECRET/);
  });

  it('rejects invalid PORT values', () => {
    expect(() => validateEnv({ ...validBase, PORT: '70000' })).toThrow(/PORT/);
  });

  it('rejects missing or malformed TOKEN_ENCRYPTION_KEY', () => {
    expect(() =>
      validateEnv({ ...validBase, TOKEN_ENCRYPTION_KEY: 'too-short' }),
    ).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });
});
