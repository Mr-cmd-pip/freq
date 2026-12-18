import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DDL } from '../src/schema';

describe('D1 migration', () => {
  it('migrations/0001_init.sql is exactly the DDL the tests run (no drift between prod schema and test schema)', () => {
    const sql = readFileSync(new URL('../../../migrations/0001_init.sql', import.meta.url), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('--'));
    expect(sql).toEqual(DDL.map((s) => `${s};`));
  });
});
