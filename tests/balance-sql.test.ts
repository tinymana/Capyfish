import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BALANCE_SQL_PATH, balanceSql } from '../scripts/balanceSql';

it('the server balance migration matches src/game/balance.ts (run npm run balance:sql)', () => {
  expect(readFileSync(BALANCE_SQL_PATH, 'utf8')).toBe(balanceSql());
});
