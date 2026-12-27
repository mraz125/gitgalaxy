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
