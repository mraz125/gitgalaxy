import test from 'node:test'
import assert from 'node:assert/strict'

import { clampCamera, zoomAt, screenToWorld, pickNode } from '../src/camera.js'

const origin = Object.freeze({ x: 0, y: 0, k: 1 })
const pinch = Object.freeze({ x: 160, y: 130 })
const panned = Object.freeze({ x: -80, y: -20, k: 2 })

function assertVisible({ x, y, k }, width, height) {
  for (const [offset, viewport] of [[x, width], [y, height]]) {
    const content = viewport * k
    const visible = Math.min(viewport, offset + content) - Math.max(0, offset)
    assert.ok(visible + 1e-8 >= 0.2 * Math.min(content, viewport),
      `Only ${visible} CSS px of ${content} visible in ${viewport} at offset ${offset}`)
  }
}

test('inverse projection undoes both pan and fractional zoom', () => {
  const camera = Object.freeze({ x: -48, y: 36, k: 1.5 })
  const pointer = Object.freeze({ x: 139.5, y: 156 })
  assert.deepEqual(screenToWorld(camera, pointer), { x: 125, y: 80 })
})

test('valid pan offsets survive clamping', () => {
  assert.deepEqual(clampCamera(panned, 390, 420), panned)
})

for (const [width, height] of [[390, 420], [900, 640]]) {
  test(`${width}×${height}: dragging past any corner keeps the map reachable`, () => {
    for (const [k, expected] of [[0.1, 0.6], [1, 1], [3, 3], [100, 8]]) {
      for (const x of [-1e6, 1e6]) {
        for (const y of [-1e6, 1e6]) {
          const result = clampCamera(Object.freeze({ x, y, k }), width, height)
          assert.equal(result.k, expected)
          assertVisible(result, width, height)
        }
      }
    }
  })
}

test('pinching about an off-centre midpoint keeps the same star under it', () => {
  // Fingers move from (120,100)/(200,160) to (100,85)/(220,175).
  // Their separation grows from 100 to 150 px around world point (120,75).
  const camera = zoomAt(panned, 1.5, pinch, 390, 420)
  assert.deepEqual(camera, { x: -200, y: -95, k: 3 })
  assert.deepEqual(screenToWorld(camera, pinch), { x: 120, y: 75 })
})

test('wheel zoom anchors the pointer using the effective scale at both limits', () => {
  const pointer = Object.freeze({ x: 150, y: 200 })
  for (const [factor, k] of [[0.01, 0.6], [40, 8]]) {
    const camera = zoomAt(origin, factor, pointer, 390, 420)
    assert.equal(camera.k, k)
    assert.ok(Math.abs(150 * k + camera.x - 150) < 1e-8)
    assert.ok(Math.abs(200 * k + camera.y - 200) < 1e-8)
  }
})

test('zooming into empty space after a drag cannot push the map out of reach', () => {
  const camera = zoomAt({ x: 300, y: 300, k: 1 }, 8, { x: 10, y: 10 }, 390, 420)
  assert.equal(camera.k, 8)
  assertVisible(camera, 390, 420)
})

test('a star is selectable at its new screen position after zoom, not its old one', () => {
  const star = Object.freeze({ id: 'a', x: 150, y: 90, r: 3 })
  const points = Object.freeze([star])
  const camera = zoomAt(panned, 1.5, pinch, 390, 420)
  assert.equal(pickNode(points, panned, { x: 220, y: 160 }), star)
  assert.equal(pickNode(points, camera, { x: 250, y: 175 }), star)
  assert.equal(pickNode(points, camera, { x: 220, y: 160 }), null)
  assert.equal(pickNode([], camera, pinch), null)
})

test('the star radius scales with the map but the default six-pixel hit margin does not', () => {
  const star = Object.freeze({ id: 'a', x: 100, y: 100, r: 5 })
  // Both cameras place the centre at (100,100). Visible radii are 3 and 40 px.
  for (const [camera, edge] of [[{ x: 40, y: 40, k: 0.6 }, 103], [{ x: -700, y: -700, k: 8 }, 140]]) {
    assert.equal(pickNode([star], camera, { x: edge + 5.9, y: 100 }), star)
    assert.equal(pickNode([star], camera, { x: edge + 6.1, y: 100 }), null)
    assert.equal(pickNode([star], camera, { x: edge + 1, y: 100 }, 0), null)
  }
})

test('overlapping circles select the closest eligible centre in either draw order', () => {
  const small = Object.freeze({ id: 'small', x: 100, y: 100, r: 2 })
  const large = Object.freeze({ id: 'large', x: 115, y: 100, r: 11 })
  const camera = Object.freeze({ x: -120, y: -100, k: 2 })
  // Centres at (80,100) and (110,100), hit radii 10 and 28 CSS px.
  for (const points of [Object.freeze([large, small]), Object.freeze([small, large])]) {
    assert.equal(pickNode(points, camera, Object.freeze({ x: 84, y: 100 })), small)
    assert.equal(pickNode(points, camera, { x: 92, y: 100 }), large)
  }
  assert.equal(pickNode([small], camera, { x: 88, y: 108 }), null)
})
