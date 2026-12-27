const TAU = Math.PI * 2
const sprites = new Map()

function dot(ctx, x, y, r, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fill()
}

// Reuse a tiny radial texture per field. Thousands of gradients and shadows
// per frame would make zooming expensive on a phone.
function glow(ctx, color, x, y, r) {
  if (!sprites.has(color)) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 96
    const brush = canvas.getContext('2d')
    const gradient = brush.createRadialGradient(48, 48, 0, 48, 48, 48)
    for (const [stop, alpha] of [[0, 'ff'], [.09, 'b0'], [.19, '54'], [.45, '16'], [1, '00']]) {
      gradient.addColorStop(stop, color + alpha)
    }
    brush.fillStyle = gradient
    brush.fillRect(0, 0, 96, 96)
    sprites.set(color, canvas)
  }
  ctx.drawImage(sprites.get(color), x - r, y - r, 2 * r, 2 * r)
}

function drawEdge(ctx, a, b, bend, color, thickness) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.bezierCurveTo(
    a.x + dx * .42 - dy * bend, a.y + dy * .42 + dx * bend,
    b.x - dx * .3 + dy * bend * .33, b.y - dy * .3 - dx * bend * .33, b.x, b.y,
  )
  ctx.strokeStyle = color
  ctx.lineWidth = thickness
  ctx.stroke()
}

function star(ctx, point, k, bright = false) {
  const { x, y, color, r } = point
  if (bright || r * k > 1.15) {
    glow(ctx, color, x, y, r * (bright ? 7.6 : 6))
  }
  dot(ctx, x, y, r, color)
  if (r * k > 1.25 || bright) dot(ctx, x, y, r * .67, bright ? '#ffffff' : '#dcecff')
}

function ring(ctx, point, radius) {
  ctx.lineWidth = 1.25
  ctx.strokeStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(point.x, point.y, radius, 0, TAU)
  ctx.stroke()
}

function drawOverview(ctx, scene, camera, focus) {
  const { width, height, groups, points, edges } = scene
  const { x, y, k } = camera
  const hidden = new Set(focus.map(point => point.id))
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  ctx.globalCompositeOperation = 'lighter'
  for (const group of groups) {
    ctx.globalAlpha = focus.length ? .14 : .27
    glow(ctx, group.color, group.x, group.y, Math.max(group.rx, group.ry) * 1.38)
  }
  for (const { from, to, weight, bend } of edges) {
    if (hidden.size && (hidden.has(from.id) || hidden.has(to.id))) continue
    const short = from.color === to.color
    ctx.globalAlpha = (short ? .125 : .068) * (focus.length ? .47 : 1) * Math.min(k, 1.8)
    drawEdge(ctx, from, to, bend, short ? from.color : '#a5a8ff', (.34 + .042 * weight) / k ** .63)
  }
  for (const point of points) {
    if (hidden.has(point.id)) continue
    const px = x + point.x * k
    const py = y + point.y * k
    if (px < -50 || py < -50 || px > width + 50 || py > height + 50) continue
    ctx.globalAlpha = (focus.length ? .44 : 1) * Math.min(1, .56 + point.r * .27)
    star(ctx, point, k)
  }
  ctx.restore()
}

function drawFocus(ctx, focus, camera) {
  const [center, ...neighbors] = focus
  ctx.save()
  ctx.translate(camera.x, camera.y)
  ctx.scale(camera.k, camera.k)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, center.color, center.x, center.y, center.r * 14)
  for (const [i, point] of neighbors.entries()) {
    const stroke = ctx.createLinearGradient(center.x, center.y, point.x, point.y)
    stroke.addColorStop(0, center.color)
    stroke.addColorStop(1, point.color)
    ctx.globalAlpha = .78
    drawEdge(ctx, center, point, i % 2 === 0 ? .18 : -.18, stroke, .65 + point.weight * .09)
    ctx.globalAlpha = 1
    star(ctx, point, camera.k, true)
  }
  star(ctx, center, camera.k, true)
  ring(ctx, center, center.r * 2)
  ring(ctx, center, center.r * 2.44)
  ctx.restore()
}

function text(ctx, label, x, y, accent = false) {
  ctx.shadowBlur = 6
  ctx.shadowColor = '#030914'
  ctx.lineWidth = accent ? 5 : 4
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#030914dc'
  ctx.strokeText(label, x, y)
  ctx.fillStyle = accent ? '#fff' : '#e4ebfb'
  ctx.fillText(label, x, y)
  ctx.shadowBlur = 0
}

function drawLabels(ctx, scene, camera, focus) {
  const { width, height, groups, points } = scene
  const { k } = camera
  const scaleX = x => camera.x + x * k
  const scaleY = y => camera.y + y * k
  const compact = width < 590
  // Labels must not cover the selectable centres of the leading stars.
  const occupied = (focus.length ? focus : points.filter(p => p.rank < 6 || points.length <= 28))
    .map(p => ({x: scaleX(p.x) - p.r * k, y: scaleY(p.y), w: 2 * p.r * k, h: 2 * p.r * k}))
  const targets = []
  function reserve(x, y, w, h) {
    if (x < 1 || x + w > width - 1 || y - h / 2 < 0 || y + h / 2 > height) return false
    if (occupied.some(b => x + w + 5 > b.x && b.x + b.w + 5 > x && Math.abs(y - b.y) < (h + b.h) / 2 + 4)) return false
    occupied.push({ x, y, w, h })
    return true
  }
  ctx.save()
  ctx.textBaseline = 'middle'
  if (!focus.length && k >= .75) {
    const size = Math.max(11.25, Math.min(width * .028, 20, height * .042))
    ctx.font = `760 ${size}px system-ui, sans-serif`
    for (const { label, color, name } of groups) {
      const gap = size * .98
      const w = ctx.measureText(name).width + gap
      const cx = scaleX(label.x)
      const cy = scaleY(label.y)
      if (cx < 0 || cx > width || cy < 0 || cy > height) continue
      // Try small offsets around the intended position before giving up a
      // field label. The set of bright repositories changes with each filter.
      const clampX = value => Math.max(6, Math.min(value, width - w - 6))
      const clampY = value => Math.max(size, Math.min(value, height - size))
      const left = clampX(cx - w / 2)
      const top = clampY(cy)
      for (let i = 0; i <= 80; i++) {
        const angle = i * 2.4
        const distance = Math.sqrt(i) * size * .48
        const x = clampX(left + Math.cos(angle) * distance)
        const y = clampY(top + Math.sin(angle) * distance)
        if (!reserve(x, y, w, size * 1.45)) continue
        dot(ctx, x + size * .32, y - .5, size * .31, color)
        text(ctx, name, x + gap, y, true)
        targets.push({ category: name, x, y, w, h: size * 1.45 })
        break
      }
    }
  }
  const sparse = points.length <= 28
  const show = focus.length ? (compact ? 3 : 5) : sparse ? 28 : compact && k < 1.65 ? 0 : k > 1.6 ? 100 : 7
  if (show) {
    const candidates = focus.length ? focus : scene.byStars
    const fieldLabels = targets.length
    for (const [i, point] of candidates.entries()) {
      if (i >= show && focus.length) break
      if (targets.length - fieldLabels >= show) break
      if (!focus.length && !sparse && k <= 1.6 && (point.rank >= 2 || point.node.stars < 30000)) continue
      const px = scaleX(point.x)
      const py = scaleY(point.y)
      if (px < 0 || py < 0 || px > width || py > height) continue
      const centre = focus.length && i === 0
      const size = centre ? compact ? 17 : 25 : focus.length ? compact ? 12 : 18 : compact ? 11 : 13
      ctx.font = `${focus.length ? 720 : 600} ${size}px system-ui, sans-serif`
      const gap = point.r * k * (centre ? 2.5 : 1) + 6
      const max = Math.max(6, Math.floor((width / (compact ? 3.2 : 4)) / (size * .58)))
      const label = point.node.name.length > max ? point.node.name.slice(0, max - 1) + '…' : point.node.name
      const w = ctx.measureText(label).width
      const positions = [[px + gap, py], [px - w - gap, py], [px - w / 2, py - gap - size * .55],
        [px - w / 2, py + gap + size * .55]]
      for (const [x, y] of positions) {
        if (!reserve(x, y, w, size * 1.16)) continue
        text(ctx, label, x, y, !!focus.length)
        targets.push({ point, x, y, w, h: size * 1.45 })
        break
      }
    }
  }
  ctx.restore()
  return targets
}

export function drawSky(canvas, scene, camera, focus) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return []
  const { width, height } = scene
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
  if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr)
  if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  drawOverview(ctx, scene, camera, focus)
  if (focus.length) drawFocus(ctx, focus, camera)
  return drawLabels(ctx, scene, camera, focus)
}
