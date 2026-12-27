import { PURPOSES } from './purposes.js'
import { getEndpointId } from './graphUtils.js'

// Coordinates are proportions of the drawable area. The last pair anchors a
// label outside the dense part of each field, independent of the number of hits.
export const FIELDS = {
  'Agents':      { color: '#249bff', x: .32, y: .255, rx: .264, ry: .218, tilt: -.34, label: [.235, .097] },
  'Evaluation':  { color: '#9c9aff', x: .58, y: .125, rx: .111, ry: .128, tilt: -.51, label: [.65, .031] },
  'RAG':         { color: '#22e5e1', x: .85, y: .155, rx: .131, ry: .141, tilt: .54, label: [.913, .056] },
  'LLM':         { color: '#be65ff', x: .61, y: .422, rx: .207, ry: .202, tilt: -.31, label: [.824, .417] },
  'AI Apps':     { color: '#ffb838', x: .174, y: .555, rx: .166, ry: .186, tilt: -.21, label: [.087, .454] },
  'Inference':   { color: '#64e978', x: .79, y: .69, rx: .167, ry: .173, tilt: -.55, label: [.908, .589] },
  'Multimodal':  { color: '#ff73bd', x: .46, y: .758, rx: .182, ry: .184, tilt: .54, label: [.602, .889] },
  'Fine-tuning': { color: '#ff6966', x: .2, y: .835, rx: .143, ry: .143, tilt: .1, label: [.095, .905] },
}

// Group positions are pinned to purpose, not the order of a search response.
const purposeFields = {
  [PURPOSES.agent]: { color:'#279dff', x:.32, y:.245, rx:.223, ry:.194, tilt:-.32, label:[.345,.058] },
  [PURPOSES.dev]:   { color:'#bc6dff', x:.535,y:.457,rx:.175,ry:.183, tilt:-.49, label:[.623,.354] },
  [PURPOSES.office]:{ color:'#ffb942', x:.152,y:.539,rx:.159,ry:.167, tilt:-.34, label:[.106,.408] },
  [PURPOSES.data]:  { color:'#26ece3', x:.829,y:.222,rx:.141,ry:.157, tilt:.34, label:[.89,.081] },
  [PURPOSES.run]:   { color:'#69ec73', x:.822,y:.565,rx:.137,ry:.165, tilt:-.45,label:[.914,.435] },
  [PURPOSES.media]: { color:'#ff77b8', x:.418,y:.775,rx:.132,ry:.127, tilt:.35, label:[.405,.917] },
  [PURPOSES.sound]: { color:'#ff9960', x:.666,y:.789,rx:.117,ry:.123, tilt:-.4, label:[.66,.932] },
  [PURPOSES.train]: { color:'#ff6065', x:.153,y:.824,rx:.128,ry:.112, tilt:-.26,label:[.107,.935] },
  [PURPOSES.ops]:   { color:'#9997ff', x:.594,y:.149,rx:.132,ry:.11, tilt:.39, label:[.599,.038] },
  [PURPOSES.learn]: { color:'#d5f16c', x:.09, y:.17, rx:.089,ry:.104, tilt:.36, label:[.087,.048] },
  [PURPOSES.more]:  { color:'#9db1cd', x:.875,y:.838,rx:.065,ry:.077, tilt:.2, label:[.875,.94] },
}

export const colorOf = category => purposeFields[category]?.color ?? FIELDS[category]?.color ?? '#9daec8'
const tau = 2 * Math.PI

// Stable positions avoid a force simulation and keep a repository in the
// same arm of the cluster across reloads without changing its source data.
function randomFor(id) {
  let seed = 2166136261
  for (const ch of id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619)
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function clusters(nodes, width, height) {
  const grouped = new Map()
  for (const node of nodes) {
    const key = node.purpose || node.primary_category
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key).push(node)
  }
  const names = [...grouped.keys()].sort()
  return names.map((name, index) => {
    const items = grouped.get(name).sort((a, b) => b.stars - a.stars || a.id.localeCompare(b.id))
    const field = purposeFields[name] ?? FIELDS[name] ?? { ...FIELDS['AI Apps'], color: colorOf(name) }
    let { x, y, rx, ry, label } = field
    if (names.length === 1) {
      x = .5
      y = .5
      rx = .445
      ry = .44
      label = [.5, .062]
    } else if (names.length <= 3) {
      const coords = names.length === 2 ? [[.27, .4], [.73, .6]] : [[.27, .34], [.74, .34], [.5, .74]]
      ;[x, y] = coords[index]
      rx = .224
      ry = .234
      label = [x, y - .221]
    } else if (width < 570) {
      x = .5 + (x - .5) * .94
      y = .5 + (y - .5) * .92
    }
    return {
      name, items, color: field.color, tilt: field.tilt,
      x: x * width, y: y * height, rx: rx * width, ry: ry * height,
      label: { x: label[0] * width, y: label[1] * height },
    }
  })
}

function distribute(groups, width, height) {
  const points = []
  const screen = Math.max(.53, Math.min(1.24, Math.min(width / 935, height / 625) ** .56))
  for (const group of groups) {
    const { x, y, rx, ry, tilt, items, color } = group
    const main = items[0].stars || 1
    const sparse = items.length < 30
    for (const [rank, node] of items.entries()) {
      const rand = randomFor(node.id)
      const prominence = Math.max(0, Math.log10(Math.max(1, node.stars) / 500) / 3)
      const r = Math.min(width / 4, height / 4, screen * (
        .63 + 2.35 * prominence ** 1.75 + 1.05 * (node.stars / main) ** .7 +
        (sparse ? 2.4 : rank === 0 ? 1.3 : rank < 5 ? .45 : 0)
      ))
      const arm = Math.floor(rand() * 5)
      let t = sparse ? .32 + .53 * Math.sqrt(rank / items.length) : rand() ** .98
      let angle = tau * arm / 5 + t * 1.22 + (rand() - .5) * (rand() < .7 ? 1.8 : .48)
      // Separate the few brightest repositories so each remains selectable.
      if (rank === 0) t = 0
      if (rank > 0 && rank < 6) {
        angle = rank * 2.4 + .15
        t = .36 + .075 * rank
      }
      const dx = rx * t * Math.cos(angle)
      const dy = ry * t * Math.sin(angle)
      const xx = dx + tilt * dy * width / height * .58
      const yy = dy + tilt * dx * height / width * .6
      // Shrink just the outlying arm. Clamping every point to the border
      // would create an artificial straight line of repositories.
      const room = Math.min(1, (xx >= 0 ? width - r - x : x - r) / (Math.abs(xx) || 1),
        (yy >= 0 ? height - r - y : y - r) / (Math.abs(yy) || 1))
      const factor = room < 1 ? room * (.8 + .19 * rand()) : 1
      points.push({ id: node.id, node, color, rank, r, x: x + xx * factor, y: y + yy * factor })
    }
  }
  // Leave the brightest stars clear even when the pointer is rounded to
  // an integer CSS pixel. For small selections protect every repository.
  const sparse = points.length <= 28
  const anchors = []
  const ordered = [...points].sort((a, b) => a.rank - b.rank || b.r - a.r)
  for (const point of ordered) {
    const {x, y, r} = point
    const gap = sparse ? 6 : 1.6
    const blocked = (px, py) => anchors.some(a =>
      (px - a.x) ** 2 + (py - a.y) ** 2 < (r + a.r + gap) ** 2)
    if (blocked(x, y)) {
      const seed = randomFor(point.id)() * tau
      for (let step = 1; step <= 64; step++) {
        const distance = Math.sqrt(step) * (sparse ? 4 : 2)
        const angle = seed + step * 2.4
        const px = x + distance * Math.cos(angle)
        const py = y + distance * Math.sin(angle)
        if (px < r || px > width - r || py < r || py > height - r || blocked(px, py)) continue
        point.x = px
        point.y = py
        break
      }
    }
    if (sparse || point.rank < 6) anchors.push(point)
  }
  return points
}

export function layoutNodes(nodes, width, height) {
  return distribute(clusters(nodes, width, height), width, height)
}

export function buildScene({ nodes, links }, width, height) {
  const groups = clusters(nodes, width, height)
  const points = distribute(groups, width, height)
  const positions = new Map(points.map(p => [p.id, p]))
  const edges = []
  for (const { source, target, weight } of links) {
    const from = positions.get(getEndpointId(source))
    const to = positions.get(getEndpointId(target))
    if (!from || !to) continue
    const rand = randomFor(from.id + ':' + to.id)
    // Thin dense graphs deterministically. Preserve more short connections
    // within a field and show the full ranked neighbourhood on selection.
    const odds = from.color === to.color ? 1 : .125
    if (links.length > 3200 && rand() > 4250 / links.length * odds) continue
    edges.push({ from, to, weight, bend: (rand() < .5 ? -1 : 1) * (.11 + rand() * .3) })
  }
  const byStars = [...points].sort((a, b) => b.node.stars - a.node.stars)
  return { groups, points, edges, width, height, byStars }
}

export function focusPoints(selected, related, width, height) {
  if (!selected) return []
  const compact = width < 600
  const centre = { x: width / 2, y: height / 2 }
  const make = (node, x, y, r, weight) => ({ id: node.id, node, color: colorOf(node.purpose || node.primary_category), x, y, r, weight })
  const positions = [make(selected, centre.x, centre.y, compact ? 8 : 10)]
  const count = related.length
  for (const [i, { node, weight }] of related.entries()) {
    // A golden-angle step places the closest matches in different quadrants.
    const slot = count === 12 ? i * 5 % 12 : i
    const angle = tau * slot / count - 1.97
    const distance = i % 2 ? .9 : 1
    const x = centre.x + width * (compact ? .345 : .255) * Math.cos(angle) * distance
    const y = centre.y + height * .335 * Math.sin(angle) * distance
    positions.push(make(node, x, y, (compact ? 3.4 : 4.5) + Math.max(0, 4 - i) * .59, weight))
  }
  return positions
}
