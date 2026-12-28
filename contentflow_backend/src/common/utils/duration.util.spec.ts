import { describe, expect, it } from 'vitest';
import { parseDurationMs } from './duration.util.js';

describe('parseDurationMs', () => {
  it('parses ms, s, m, h, d units and numeric seconds', () => {
    expect(parseDurationMs('500ms')).toBe(500);
    expect(parseDurationMs('30s')).toBe(30_000);
    expect(parseDurationMs('15m')).toBe(900_000);
    expect(parseDurationMs('2h')).toBe(7_200_000);
    expect(parseDurationMs('7d')).toBe(604_800_000);
    expect(parseDurationMs('60')).toBe(60_000);
  });

  it('throws on invalid duration strings', () => {
    expect(() => parseDurationMs('invalid')).toThrow(/Invalid duration string/);
    expect(() => parseDurationMs('-5m')).toThrow(/Invalid duration string/);
  });
});
