// v1 uses the original node order as the link index. Never sort or round here.
const VERSION = 1

function metadata({ generated_at, min_stars, stats, nodes, links, activity }) {
  if (!Number.isSafeInteger(min_stars) || min_stars < 0 || !Array.isArray(nodes) || !Array.isArray(links) ||
      stats?.repo_count !== nodes.length || stats?.link_count !== links.length) {
    throw new TypeError('Invalid graph collections or counts')
  }
  return { generated_at, min_stars, stats, ...(activity !== undefined ? {activity} : {}) }
}

function isText(value) {
  return value === null || typeof value === 'string'
}

function isTextList(value) {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

function indexNode(row, index, indices) {
  if (!Array.isArray(row) || row.length !== 9) throw new TypeError('Invalid v1 node row')
  const [id, stars, language, categories, primary, description, topics, updated, homepage] = row
  if (typeof id !== 'string' || !/^[\w-]+\/[\w.-]+$/.test(id) || /\/\.{1,2}$/.test(id) ||
      !Number.isSafeInteger(stars) || stars < 0 || !isText(language) ||
      !isTextList(categories) || typeof primary !== 'string' || !isText(description) ||
      !isTextList(topics) || !isText(updated) || !isText(homepage)) {
    throw new TypeError(`Invalid repository at node ${index}`)
  }
  if (indices.has(id)) throw new TypeError(`Duplicate repository ID at node ${index}`)
  indices.set(id, index)
}

function checkedWeight(weight) {
  if (!Number.isFinite(weight)) throw new TypeError('Invalid link weight')
  return weight
}

export function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:[0-5]\d)$/.test(value)) return NaN
  const midnight = Date.parse(value.slice(0,10) + 'T00:00:00Z')
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0,10) !== value.slice(0,10)) return NaN
  return Date.parse(value)
}

// Calendar days in Seoul. Observations can start at different wall-clock times.
export const kstDay = value => Math.floor((timestamp(value) + 9 * 3600_000) / 86400_000)

export function validActivityFacts([,license,forks,open,pushed], generated) {
  return (license === null || (typeof license === 'string' && /^[A-Za-z0-9][A-Za-z0-9.+-]{0,99}$/.test(license))) &&
    Number.isSafeInteger(forks) && forks >= 0 && Number.isSafeInteger(open) && open >= 0 &&
    (pushed === null || timestamp(pushed) <= generated)
}

// Keep the v1 node table readable by previous clients. Extra facts and deltas
// have a dated, ordered side table. No numeric GitHub IDs are needed by the UI.
function restoreActivity({activity, generated_at}, nodes) {
  if (activity === undefined) return
  if (!activity || Object.keys(activity).length !== 6 || !Array.isArray(activity.rows) ||
      activity.rows.length !== nodes.length) throw new TypeError('Invalid activity table')
  const {rows,started_at,first_at,week,month} = activity
  const generated = timestamp(activity.generated_at)
  const day = kstDay(started_at)
  const current = activity.generated_at === generated_at
  const baseline = (value, n) => value === null || (current && kstDay(value) === day - n && timestamp(value) >= timestamp(first_at))
  if (!(timestamp(first_at) <= timestamp(started_at) && timestamp(started_at) <= generated &&
        generated <= timestamp(generated_at)) || day - kstDay(first_at) > 30 ||
      !baseline(week,7) || !baseline(month,30)) throw new TypeError('Invalid activity dates')
  rows.forEach((row,index) => {
    if (row === null && !current) return
    const node = nodes[index]
    const change = (base,value) => value === null || (base !== null && Number.isSafeInteger(value) &&
      value <= node.stars && Number.isSafeInteger(node.stars - value))
    if (!Array.isArray(row) || row.length !== 7 || row[0] !== node.id ||
        !validActivityFacts(row, generated) || !change(week,row[5]) || !change(month,row[6])) {
      throw new TypeError('Invalid activity row')
    }
    const [,license,forks,open,pushed,weekly,monthly] = row
    node[current ? 'activity' : 'pastActivity'] = {license,forks,open,pushed,week:weekly,month:monthly}
  })
}

export function packGraph(graph) {
  const header = metadata(graph)
  const indices = new Map()
  const nodes = graph.nodes.map((node, index) => {
    const row = [
      node.id, node.stars, node.language, node.categories, node.primary_category,
      node.description, node.topics, node.updated_at, node.homepage,
    ]
    indexNode(row, index, indices)
    return row
  })
  function indexOf(endpoint) {
    const id = typeof endpoint === 'string' ? endpoint : endpoint?.id
    const index = indices.get(id)
    if (index === undefined) throw new TypeError('Unknown link endpoint')
    return index
  }
  const links = graph.links.map(({ source, target, weight }) => [
    indexOf(source), indexOf(target), checkedWeight(weight),
  ])
  return { version: VERSION, ...header, nodes, links }
}

export function unpackGraph(payload) {
  if (payload?.version !== VERSION) throw new TypeError('Unsupported graph payload version')
  const header = metadata(payload)
  const indices = new Map()
  const nodes = payload.nodes.map((row, index) => {
    indexNode(row, index, indices)
    const [id, stars, language, categories, primary_category, description, topics, updated_at, homepage] = row
    const [owner, name] = id.split('/')
    return {
      id, owner, name, html_url: `https://github.com/${id}`,
      stars, language, categories, primary_category, description, topics, updated_at, homepage,
    }
  })
  restoreActivity(header, nodes)
  function idAt(index) {
    if (!Number.isInteger(index) || index < 0 || index >= nodes.length) {
      throw new RangeError('Invalid link endpoint index')
    }
    return nodes[index].id
  }
  const links = payload.links.map(row => {
    if (!Array.isArray(row) || row.length !== 3) throw new TypeError('Invalid v1 link row')
    const [source, target, weight] = row
    return { source: idAt(source), target: idAt(target), weight: checkedWeight(weight) }
  })
  return { ...header, nodes, links }
}
