import test from 'node:test';
import assert from 'node:assert/strict';
import { FACEMESH_TESSELATION } from './face-tessellation.ts';

const TOTAL_MEDIAPIPE_LANDMARKS = 468;

test('FACEMESH_TESSELATION contains 2556 directed edges forming 852 triangles', () => {
  assert.ok(Array.isArray(FACEMESH_TESSELATION));
  assert.equal(FACEMESH_TESSELATION.length, 2556);
  assert.equal(FACEMESH_TESSELATION.length % 3, 0);
});

test('every tessellation edge connects two distinct valid MediaPipe landmark indices (0..467)', () => {
  for (let i = 0; i < FACEMESH_TESSELATION.length; i++) {
    const edge = FACEMESH_TESSELATION[i];
    assert.equal(edge.length, 2, `edge ${i} must be a pair`);
    const [a, b] = edge;
    assert.ok(
      Number.isInteger(a) && a >= 0 && a < TOTAL_MEDIAPIPE_LANDMARKS,
      `edge ${i} start index out of range: ${a}`
    );
    assert.ok(
      Number.isInteger(b) && b >= 0 && b < TOTAL_MEDIAPIPE_LANDMARKS,
      `edge ${i} end index out of range: ${b}`
    );
    assert.notEqual(a, b, `edge ${i} must not be a self-loop (${a} -> ${b})`);
  }
});

test('every consecutive triple of edges forms a closed triangle cycle with 3 unique vertices', () => {
  for (let i = 0; i < FACEMESH_TESSELATION.length; i += 3) {
    const [a1, b1] = FACEMESH_TESSELATION[i];
    const [a2, b2] = FACEMESH_TESSELATION[i + 1];
    const [a3, b3] = FACEMESH_TESSELATION[i + 2];

    assert.equal(b1, a2, `triangle ${i / 3} edge 0->1 disconnected`);
    assert.equal(b2, a3, `triangle ${i / 3} edge 1->2 disconnected`);
    assert.equal(b3, a1, `triangle ${i / 3} edge 2->0 disconnected`);

    const vertices = new Set([a1, a2, a3]);
    assert.equal(vertices.size, 3, `triangle ${i / 3} must have 3 distinct vertices`);
  }
});

test('FACEMESH_TESSELATION covers all 468 MediaPipe landmarks and contains no duplicate directed edges', () => {
  const seenVertices = new Set<number>();
  const seenDirectedEdges = new Set<string>();

  for (const [a, b] of FACEMESH_TESSELATION) {
    seenVertices.add(a);
    seenVertices.add(b);
    const key = `${a}->${b}`;
    assert.ok(!seenDirectedEdges.has(key), `duplicate directed edge found: ${key}`);
    seenDirectedEdges.add(key);
  }

  assert.equal(seenVertices.size, TOTAL_MEDIAPIPE_LANDMARKS);
  for (let idx = 0; idx < TOTAL_MEDIAPIPE_LANDMARKS; idx++) {
    assert.ok(seenVertices.has(idx), `landmark index ${idx} missing from tessellation`);
  }
});
