import test from 'node:test'
import assert from 'node:assert/strict'

import { layoutNodes } from '../src/galaxy.js'

const categories = ['LLM', 'Agents', 'RAG', 'Inference', 'Fine-tuning', 'Evaluation', 'AI Apps', 'Multimodal']

// 4,288 synthetic repositories. Equal scores within each field exercise tie-breaking.
function repositories() {
  return categories.flatMap((category, group) =>
    Array.from({ length: 536 }, (_, rank) => ({
      id: `org-${group}/repo-${rank}`,
      owner: `org-${group}`,
      name: `repo-${rank}`,
      primary_category: category,
      categories: [category],
      language: 'Python',
      stars: rank === 0 ? 300_000 : 500 + (rank % 50) * 100,
    })),
  )
}

function assertFit(nodes, points, width, height) {
  assert.ok(Array.isArray(points))
  assert.equal(points.length, nodes.length)
  const remaining = new Set(nodes.map(({ id }) => id))
  for (const { id, x, y, r } of points) {
    assert.ok(remaining.delete(id), `duplicate or unknown repository: ${id}`)
    assert.ok([x, y, r].every(Number.isFinite) && r > 0, `${id}: invalid circle (${x}, ${y}, ${r})`)
    assert.ok(x - r >= 0 && x + r <= width, `${id}: clipped horizontally at ${x} ± ${r}`)
    assert.ok(y - r >= 0 && y + r <= height, `${id}: clipped vertically at ${y} ± ${r}`)
  }
  assert.equal(remaining.size, 0)
}

function assertStable(expected, points) {
  const actual = new Map(points.map(({ id, x, y, r }) => [id, [x, y, r]]))
  assert.equal(actual.size, expected.size)
  for (const [id, circle] of expected) assert.deepEqual(actual.get(id), circle, id)
}

// These are map bounds in CSS pixels, not the full app viewport.
for (const [width, height] of [[900, 640], [390, 420]]) {
  const size = `${width}×${height}`

  test(`${size}: all eight fields fit without clipping, dropping or mutating repositories`, () => {
    const nodes = repositories()
    const original = structuredClone(nodes)
    const points = layoutNodes(nodes, width, height)
    assert.deepEqual(nodes, original)
    assertFit(original, points, width, height)
  })

  test(`${size}: the map is spread across both axes, not crowded at the right edge`, () => {
    const points = layoutNodes(repositories(), width, height)
    // Count the mass on each side: isolated outliers can hide a collapsed layout in a bounding box.
    for (const [axis, extent] of [['x', width], ['y', height]]) {
      const low = points.filter(p => p[axis] < extent / 3).length
      const high = points.filter(p => p[axis] > 2 * extent / 3).length
      const minimum = Math.ceil(0.1 * points.length)
      const mean = points.reduce((sum, p) => sum + p[axis], 0) / points.length
      assert.ok(mean >= extent / 3 && mean <= 2 * extent / 3, `${axis}: off-centre mean ${mean}`)
      assert.ok(low >= minimum && high >= minimum,
        `${axis}: only ${low} and ${high} of ${points.length} points in the outer thirds`)
    }
  })

  test(`${size}: identical data and reordered ties keep the same geometry by repository ID`, () => {
    const first = layoutNodes(repositories(), width, height)
    const expected = new Map(first.map(({ id, x, y, r }) => [id, [x, y, r]]))
    assertStable(expected, layoutNodes(repositories(), width, height))
    assertStable(expected, layoutNodes(repositories().reverse(), width, height))
  })

  test(`${size}: highly starred repositories stand out from small ones in each field`, () => {
    const nodes = repositories()
    const radii = new Map(layoutNodes(nodes, width, height).map(p => [p.id, p.r]))
    for (const category of categories) {
      const group = nodes.filter(node => node.primary_category === category)
      const top = group.find(node => node.stars === 300_000)
      const small = group.filter(node => node.stars === 500)
      assert.ok(small.length && small.every(node => radii.get(top.id) > radii.get(node.id)), category)
    }
  })

  test(`${size}: empty and single-result filters yield zero or one visible circle`, () => {
    assert.deepEqual(layoutNodes([], width, height), [])
    const single = [repositories()[0]]
    const original = structuredClone(single)
    assertFit(original, layoutNodes(single, width, height), width, height)
    assert.deepEqual(single, original)
  })
}

test('a whole-pixel tap at a field centre always hits its leading star', async () => {
  const {pickNode, HOME} = await import('../src/camera.js')
  for (const [width, height] of [[390,388],[320,300],[911,539]]) {
    const points = layoutNodes(repositories(), width, height)
    for (const leader of points.filter(point => point.rank === 0)) {
      const at = {x: Math.round(leader.x), y: Math.round(leader.y)}
      assert.equal(pickNode(points, HOME, at, 12).id, leader.id)
    }
  }
})
