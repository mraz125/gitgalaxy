import test from 'node:test'
import assert from 'node:assert/strict'

import { layoutNodes, buildScene, focusPoints } from '../src/galaxy.js'

const nodes = Array.from({ length: 18 }, (_, index) => ({
  id: 'org/p' + index, name: 'p' + index, stars: 100_000 - index * 1000,
  primary_category: index < 14 ? 'Agents' : 'LLM',
}))
const links = nodes.slice(1, 14).map((node, index) => ({
  source: nodes[0].id, target: node.id, weight: 10 - index / 10,
}))

test('an overview connects only published endpoints with their actual scores', () => {
  const scene = buildScene({ nodes, links }, 950, 620)
  assert.equal(scene.points.length, nodes.length)
  assert.equal(scene.edges.length, links.length)
  assert.deepEqual(scene.edges.map(({ from, to, weight }) => [from.id, to.id, weight]),
    links.map(({ source, target, weight }) => [source, target, weight]))
  assert.deepEqual(buildScene({ nodes, links: [] }, 390, 340).edges, [])
})

test('a one-field map uses the available space and centres the leading star', () => {
  const group = nodes.slice(0, 14)
  const points = layoutNodes(group, 900, 620)
  const leader = points.find(point => point.id === group[0].id)
  assert.ok(Math.hypot(leader.x - 450, leader.y - 310) < 1)
  assert.ok(points.some(point => Math.hypot(point.x - 450, point.y - 310) > 125))
})

test('a selection exposes exactly the supplied neighbours, never an invented edge', () => {
  const related = nodes.slice(1, 13).map((node, i) => ({ node, weight: links[i].weight }))
  for (const [width, height] of [[310, 270], [390, 420], [940, 680]]) {
    const positions = focusPoints(nodes[0], related, width, height)
    assert.deepEqual(positions.map(p => p.id), nodes.slice(0, 13).map(n => n.id))
    assert.deepEqual(positions.slice(1).map(p => p.weight), related.map(item => item.weight))
    assert.equal(positions[0].x, width / 2)
    assert.equal(positions[0].y, height / 2)
    for (const [index, point] of positions.entries()) {
      assert.ok(point.x - point.r >= 0 && point.x + point.r <= width)
      assert.ok(point.y - point.r >= 0 && point.y + point.r <= height)
      for (const other of positions.slice(0, index)) {
        assert.ok(Math.hypot(other.x - point.x, other.y - point.y) >= 24)
      }
    }
    assert.equal(focusPoints(nodes[0], [], width, height).length, 1)
  }
})
