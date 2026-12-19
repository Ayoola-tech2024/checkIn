import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Allow Node's native TS runner to resolve extensionless relative imports inside
// face-utils.ts (e.g. './constants') without modifying tsconfig or app source.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.startsWith('./') &&
      !specifier.endsWith('.ts') &&
      !specifier.endsWith('.js')
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  EXPECTED_DESCRIPTOR_LENGTH,
  validateDescriptor,
  calculateSimilarity,
  getAttendanceStatusFromSimilarity,
  serializeFacialData,
  deserializeFacialData,
  euclideanDistance,
  landmarksToDescriptor,
} = await import('./face-utils.ts');

const { SIMILARITY_ACCEPT, SIMILARITY_REVIEW } = await import('./constants.ts');

type Point3D = { x: number; y: number; z: number };

function makeSyntheticLandmarks(seedOffset: number = 0): Point3D[] {
  const landmarks: Point3D[] = [];
  for (let i = 0; i < 468; i++) {
    const t = i + 1 + seedOffset;
    landmarks.push({
      x: Math.sin(t * 0.37) * 0.4 + (i === 33 ? -0.15 : i === 263 ? 0.15 : 0),
      y: Math.cos(t * 0.53) * 0.45,
      z: Math.sin(t * 0.19) * 0.12,
    });
  }
  return landmarks;
}

function makeValidDescriptor(fill: number = 0.01): number[] {
  return new Array(EXPECTED_DESCRIPTOR_LENGTH).fill(fill);
}

test('EXPECTED_DESCRIPTOR_LENGTH matches landmarksToDescriptor output length (4185)', () => {
  assert.equal(EXPECTED_DESCRIPTOR_LENGTH, 4185);
  const desc = landmarksToDescriptor(makeSyntheticLandmarks());
  assert.equal(desc.length, EXPECTED_DESCRIPTOR_LENGTH);
});

test('validateDescriptor accepts valid descriptors and boundary values [-2, 2]', () => {
  assert.equal(validateDescriptor(makeValidDescriptor(0)), null);
  const boundary = makeValidDescriptor(0);
  boundary[0] = -2;
  boundary[EXPECTED_DESCRIPTOR_LENGTH - 1] = 2;
  assert.equal(validateDescriptor(boundary), null);
});

test('validateDescriptor rejects non-arrays, wrong lengths, non-finite values, and out-of-range values', () => {
  assert.match(validateDescriptor(null) ?? '', /must be an array/i);
  assert.match(validateDescriptor('not-an-array') ?? '', /must be an array/i);
  assert.match(validateDescriptor({}) ?? '', /must be an array/i);

  assert.match(validateDescriptor([]) ?? '', /exactly 4185/i);
  assert.match(validateDescriptor(new Array(EXPECTED_DESCRIPTOR_LENGTH - 1).fill(0)) ?? '', /received 4184/);
  assert.match(validateDescriptor(new Array(EXPECTED_DESCRIPTOR_LENGTH + 1).fill(0)) ?? '', /received 4186/);

  const withNaN = makeValidDescriptor(0);
  withNaN[42] = Number.NaN;
  assert.match(validateDescriptor(withNaN) ?? '', /non-finite.*42/i);

  const withInf = makeValidDescriptor(0);
  withInf[100] = Number.POSITIVE_INFINITY;
  assert.match(validateDescriptor(withInf) ?? '', /non-finite.*100/i);

  const tooLow = makeValidDescriptor(0);
  tooLow[7] = -2.01;
  assert.match(validateDescriptor(tooLow) ?? '', /out-of-range.*7/i);

  const tooHigh = makeValidDescriptor(0);
  tooHigh[9] = 2.01;
  assert.match(validateDescriptor(tooHigh) ?? '', /out-of-range.*9/i);
});

test('landmarksToDescriptor rejects missing or insufficient landmark arrays', () => {
  assert.deepEqual(landmarksToDescriptor([]), []);
  assert.deepEqual(landmarksToDescriptor(makeSyntheticLandmarks().slice(0, 467)), []);
});

test('landmarksToDescriptor produces a unit-length vector invariant to 3D translation and uniform scaling', () => {
  const base = makeSyntheticLandmarks();
  const baseDesc = landmarksToDescriptor(base);

  // Unit L2 norm check
  const norm = Math.sqrt(baseDesc.reduce((sum, v) => sum + v * v, 0));
  assert.ok(Math.abs(norm - 1.0) < 1e-9, `expected unit norm, got ${norm}`);
  assert.equal(validateDescriptor(baseDesc), null);

  // Translation invariance
  const translated = base.map((p) => ({ x: p.x + 12.5, y: p.y - 7.25, z: p.z + 3.1 }));
  const translatedDesc = landmarksToDescriptor(translated);
  assert.ok(euclideanDistance(baseDesc, translatedDesc) < 1e-9);

  // Uniform scale invariance
  const scaled = base.map((p) => ({ x: p.x * 3.7, y: p.y * 3.7, z: p.z * 3.7 }));
  const scaledDesc = landmarksToDescriptor(scaled);
  assert.ok(euclideanDistance(baseDesc, scaledDesc) < 1e-9);
});

test('landmarksToDescriptor handles degenerate inter-ocular distance and identical landmarks safely', () => {
  const coincidentEyes = makeSyntheticLandmarks();
  coincidentEyes[263] = { ...coincidentEyes[33] };
  const desc = landmarksToDescriptor(coincidentEyes);
  assert.equal(desc.length, EXPECTED_DESCRIPTOR_LENGTH);
  assert.ok(desc.every(Number.isFinite));

  const allSame = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const zeroDesc = landmarksToDescriptor(allSame);
  assert.equal(zeroDesc.length, EXPECTED_DESCRIPTOR_LENGTH);
  assert.ok(zeroDesc.every((v) => v === 0));
});

test('calculateSimilarity handles identity, symmetry, aspect-ratio invariance, and edge cases', () => {
  const descA = landmarksToDescriptor(makeSyntheticLandmarks(0));
  const descB = landmarksToDescriptor(makeSyntheticLandmarks(1.5));

  assert.equal(calculateSimilarity(descA, descA), 100);
  assert.equal(calculateSimilarity([], []), 0);
  assert.equal(calculateSimilarity(descA, descA.slice(0, 10)), 0);

  // Symmetry
  assert.equal(calculateSimilarity(descA, descB), calculateSimilarity(descB, descA));

  // Channel-wise aspect-ratio invariance (independent X/Y scaling)
  const stretchedX = descA.map((v, i) => (i % 3 === 0 ? v * 2.5 : v));
  assert.equal(calculateSimilarity(descA, stretchedX), 100);

  // Zero X or Y magnitude guard
  const zeroX = descA.map((v, i) => (i % 3 === 0 ? 0 : v));
  assert.equal(calculateSimilarity(descA, zeroX), 0);

  const zeroY = descA.map((v, i) => (i % 3 === 1 ? 0 : v));
  assert.equal(calculateSimilarity(descA, zeroY), 0);

  // Zero Z channel falls back cleanly (cosZ = 1.0)
  const zeroZ = descA.map((v, i) => (i % 3 === 2 ? 0 : v));
  assert.equal(calculateSimilarity(zeroZ, zeroZ), 100);

  // Distinct faces score strictly lower than identical and remain in [0, 100]
  const crossScore = calculateSimilarity(descA, descB);
  assert.ok(crossScore >= 0 && crossScore < 100, `unexpected crossScore: ${crossScore}`);
});

test('calculateSimilarity strictly decreases with increasing perturbation', () => {
  const base = makeSyntheticLandmarks(0);
  const slight = base.map((p, i) => ({
    x: p.x + Math.sin(i * 1.3) * 0.004,
    y: p.y + Math.cos(i * 1.7) * 0.004,
    z: p.z,
  }));
  const large = base.map((p, i) => ({
    x: p.x + Math.sin(i * 1.3) * 0.04,
    y: p.y + Math.cos(i * 1.7) * 0.04,
    z: p.z,
  }));

  const dBase = landmarksToDescriptor(base);
  const dSlight = landmarksToDescriptor(slight);
  const dLarge = landmarksToDescriptor(large);

  const sSlight = calculateSimilarity(dBase, dSlight);
  const sLarge = calculateSimilarity(dBase, dLarge);

  assert.ok(sSlight > sLarge, `expected slight (${sSlight}) > large (${sLarge})`);
  assert.ok(sSlight < 100);
});

test('getAttendanceStatusFromSimilarity classifies threshold boundaries accurately', () => {
  assert.equal(getAttendanceStatusFromSimilarity(100).status, 'present');
  assert.equal(getAttendanceStatusFromSimilarity(SIMILARITY_ACCEPT + 0.01).status, 'present');
  assert.equal(getAttendanceStatusFromSimilarity(SIMILARITY_ACCEPT).status, 'pending_review');
  assert.equal(getAttendanceStatusFromSimilarity(SIMILARITY_REVIEW).status, 'pending_review');
  assert.equal(getAttendanceStatusFromSimilarity(SIMILARITY_REVIEW - 0.01).status, 'rejected_identity');
  assert.equal(getAttendanceStatusFromSimilarity(0).status, 'rejected_identity');
});

test('euclideanDistance computes exact distances and returns Infinity for mismatched lengths', () => {
  assert.equal(euclideanDistance([1, 2, 3], [1, 2, 3]), 0);
  assert.equal(euclideanDistance([0, 0], [3, 4]), 5);
  assert.equal(euclideanDistance([1, 2], [1, 2, 3]), Number.POSITIVE_INFINITY);
});

test('serializeFacialData and deserializeFacialData round-trip valid data and reject malformed JSON', () => {
  const sample = {
    landmarks: [{ x: 0.1, y: 0.2, z: 0.3 }],
    descriptor: [0.5, -0.5],
    timestamp: 1700000000000,
    confidence: 0.98,
  };
  const encoded = serializeFacialData(sample);
  assert.deepEqual(deserializeFacialData(encoded), sample);
  assert.equal(deserializeFacialData('{invalid json'), null);
  assert.equal(deserializeFacialData(''), null);
});
