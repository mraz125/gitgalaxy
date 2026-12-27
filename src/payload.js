// v1 uses the original node order as the link index. Never sort or round here.
const VERSION = 1

function metadata({ generated_at, min_stars, stats, nodes, links }) {
  if (!Number.isSafeInteger(min_stars) || min_stars < 0 || !Array.isArray(nodes) || !Array.isArray(links) ||
      stats?.repo_count !== nodes.length || stats?.link_count !== links.length) {
    throw new TypeError('Invalid graph collections or counts')
  }
  return { generated_at, min_stars, stats }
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
