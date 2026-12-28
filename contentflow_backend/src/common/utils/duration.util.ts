const UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

/** Parses compact duration strings like `15m`, `7d`, `1h`, or numeric seconds. */
export function parseDurationMs(raw: string): number {
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10) * 1000;
  }
  const match = /^(\d+)\s*(ms|s|m|h|d)$/i.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid duration string: "${raw}"`);
  }
  const value = Number.parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  return value * UNIT_MS[unit];
}
