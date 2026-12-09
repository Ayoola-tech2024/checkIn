import test from 'node:test';
import assert from 'node:assert/strict';
import { isWithinNigeria, haversineDistance } from './geo.ts';

test('isWithinNigeria accepts coordinates inside Nigeria', () => {
  assert.equal(isWithinNigeria(7.1, 4.8), true);
});

test('isWithinNigeria rejects coordinates outside Nigeria', () => {
  assert.equal(isWithinNigeria(51.5, -0.1), false);
  assert.equal(isWithinNigeria(Number.NaN, 4.8), false);
});

test('haversineDistance returns 0 for identical coordinates', () => {
  assert.equal(haversineDistance(7.1, 4.8, 7.1, 4.8), 0);
});
