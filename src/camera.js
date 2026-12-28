export const HOME = Object.freeze({ x: 0, y: 0, k: 1 })
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const scale = n => clamp(n, 0.6, 8)

export function clampCamera(camera, width, height) {
  const k = scale(camera.k)
  const offset = (value, size) => {
    const margin = Math.min(k, 1) * size * 0.2
    return clamp(value, margin - k * size, size - margin)
  }
  return { x: offset(camera.x, width), y: offset(camera.y, height), k }
}

export function screenToWorld(camera, { x, y }) {
  return { x: (x - camera.x) / camera.k, y: (y - camera.y) / camera.k }
}

export function zoomAt(camera, factor, point, width, height) {
  const k = scale(camera.k * factor)
  const origin = screenToWorld(camera, point)
  return clampCamera({ x: point.x - k * origin.x, y: point.y - k * origin.y, k }, width, height)
}

export function pickNode(points, camera, point, padding = 6) {
  const target = screenToWorld(camera, point)
  const margin = padding / camera.k
  let best = null
  let nearest = Infinity
  for (const star of points) {
    const distance = (star.x - target.x) ** 2 + (star.y - target.y) ** 2
    if (distance <= (star.r + margin) ** 2 && distance < nearest) {
      nearest = distance
      best = star
    }
  }
  return best
}

// Hit padding lets a pointer miss a small dot slightly. Only ask the user
// to choose when multiple centres are almost as close in screen pixels.
export function pickChoices(points, camera, point, touch = false) {
  const padding = touch ? 12 : 5
  const nearest = pickNode(points, camera, point, padding)
  if (!nearest) return []
  // galaxy.js deliberately clears the area around these stars.
  if (points.length <= 28 || nearest.rank < 6) return [nearest]

  const at = screenToWorld(camera, point)
  const distance = p => Math.hypot(p.x - at.x, p.y - at.y) * camera.k
  const limit = distance(nearest) + (touch ? 2.5 : 1.5)
  const close = []
  for (const star of points) {
    const d = distance(star)
    if (star === nearest || (d <= limit && d <= star.r * camera.k + padding)) {
      close.push({ star, d })
    }
  }
  return close.sort((a, b) => a.d - b.d).map(hit => hit.star)
}
