import assert from 'node:assert/strict'
import test from 'node:test'
import { HOME, pickChoices, pickNode } from '../src/camera.js'

// Projected points from 61cee3c. Using the observed geometry keeps this
// regression independent of the next daily dataset and purpose rankings.
const pairs = [
  ['911×539', false, 87, 100,
    { id: 'superiorlu/AITreasureBox', x: 86.868, y: 99.978, r: .637, rank: 296 },
    { id: 'patchy631/ai-engineering-hub', x: 87.272, y: 99.77, r: 1.929, rank: 23 }],
  ['390×388', true, 51, 73,
    { id: 'WangRongsheng/awesome-LLM-resources', x: 50.958, y: 73.232, r: .784, rank: 64 },
    { id: 'shareAI-lab/learn-claude-code', x: 51.475, y: 72.56, r: 1.602, rank: 11 }],
  ['320×300', true, 139, 231,
    { id: 'visomaster/VisoMaster', x: 139.117, y: 230.576, r: .46, rank: 89 },
    { id: 'upscayl/upscayl', x: 139.323, y: 230.611, r: 1.269, rank: 7 }],
]
const field = Array.from({length: 30}, (_, rank) => ({ id: 'field/' + rank, x: 250, y: rank * 6, rank, r: 1 }))

for (const [size, touch, x, y, first, second] of pairs) {
  test(size + ' exposes both repositories at the same rounded pixel, closest first', () => {
    const points = [second, ...field, first]
    assert.equal(pickNode(points, HOME, {x, y}, touch ? 12 : 5), first)
    assert.deepEqual(pickChoices(points, HOME, {x, y}, touch), [first, second])
  })
}

test('leading stars, isolated hits, small results and empty space stay direct', () => {
  const star = { id: 'a/main', x: 20, y: 10, r: 2, rank: 0 }
  const close = { id: 'b/other', x: 24.5, y: 10, r: .6, rank: 12 }
  const small = { ...star, rank: 8 }
  const at = { x: 20, y: 10 }
  assert.deepEqual(pickChoices([star, close, ...field], HOME, at, true), [star])
  assert.deepEqual(pickChoices([small, close], HOME, at, true), [small])
  assert.deepEqual(pickChoices([small, ...field], HOME, at, true), [small])
  assert.deepEqual(pickChoices(field, HOME, at, true), [])
})

test('a clear hit opens directly, a slightly off-centre touch offers both, and zoom separates them', () => {
  const a = { id: 'a/app', x: 20, y: 60, r: .5, rank: 9 }
  const b = { id: 'b/app', x: 24, y: 60, r: .5, rank: 12 }
  const points = [a, b, ...field]
  assert.deepEqual(pickChoices(points, HOME, a, true), [a])
  const offCentre = { x: 21, y: 60 }
  assert.deepEqual(pickChoices(points, HOME, offCentre, false), [a])
  assert.deepEqual(pickChoices(points, HOME, offCentre, true), [a, b])
  assert.deepEqual(pickChoices(points, HOME, { x: 8, y: 60 }, true), [a])
  assert.deepEqual(pickChoices(points, {k: 4, x: -55, y: -130}, {x: 41, y: 110}, true), [b])
})

test('every overlapping repository remains available even in a large cluster', () => {
  const points = Array.from({length: 70}, (_, i) =>
    ({ id: i + '/app', x: 10 + i / 100, y: 20, r: 1, rank: i + 6 }))
  assert.deepEqual(pickChoices([...points].reverse(), HOME, {x: 10, y: 20}, true), points)
})
