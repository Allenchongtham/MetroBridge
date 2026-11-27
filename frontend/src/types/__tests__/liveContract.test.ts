/**
 * Contract check with the real backend: every sample the Python pipeline produced
 * (backend/tests/fixtures/ui_samples.json, written by pytest) must pass the Zod schemas.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { envelopeSchema } from '@/types/contracts';

const FIXTURE = resolve(__dirname, '../../../../backend/tests/fixtures/ui_samples.json');

describe.skipIf(!existsSync(FIXTURE))('backend ui-events samples', () => {
  const samples = existsSync(FIXTURE) ? (JSON.parse(readFileSync(FIXTURE, 'utf8')) as unknown[]) : [];

  it.each(samples.map((s) => [(s as { type: string }).type, s]))('%s matches the contract', (_type, sample) => {
    const result = envelopeSchema.safeParse(sample);
    expect(result.success ? 'ok' : result.error.issues).toBe('ok');
  });
});
