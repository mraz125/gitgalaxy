import { matchIntents } from './purposes.js'
import { TECH_ALIASES } from './technologies.js'

export function normalizeRepoQuery(input) {
  const query = String(input ?? '').trim().toLowerCase()
  const path = query.replace(/^(?:(?:https?:)?\/\/)?(?:www\.)?github\.com\//, '')
  // Ignore a repository's branch, issue path, query string or fragment.
  const repo = /^([a-z0-9-]+\/[a-z0-9._-]+)(?:[/?#]|$)/.exec(path)
  return repo ? repo[1].replace(/\.git$/, '') : path.replace(/\/+$/, '')
}

export function getEndpointId(endpoint) {
  if (!endpoint) return ''
  if (typeof endpoint === 'string') return endpoint
  return endpoint.id || ''
}

export function filterGraphByCategory(graph, activeCategory = 'All') {
  if (!graph) return null
  if (activeCategory === 'All') return graph
  return filterGraph(graph, { category: activeCategory })
}

export function filterGraph(graph, { category = 'All', language = 'All', minStars = 0, linked, purpose, task, tags = [] } = {}) {
  if (!graph) return null

  const nodes = graph.nodes.filter((node) =>
    (category === 'All' || node.categories?.includes(category)) &&
    (!linked || node.companions > 0) &&
    (!purpose || node.group === purpose) && (!task || node.taskId === task || node.also?.includes(task)) &&
    tags.every(tag => node.tags?.includes(tag)) &&
    (language === 'All' || (node.language || 'Unknown') === language) &&
    (node.stars || 0) >= minStars,
  )
  const allowed = new Set(nodes.map((node) => node.id))
  const links = graph.links.filter((link) =>
    (!linked || link.kind === 'together') &&
    allowed.has(getEndpointId(link.source)) && allowed.has(getEndpointId(link.target)),
  )
  return { ...graph, nodes, links }
}

export function getCategoryCounts(nodes = []) {
  const counts = new Map()
  for (const node of nodes) {
    for (const category of new Set(node.categories || [])) {
      counts.set(category, (counts.get(category) || 0) + 1)
    }
  }

  const categories = [...counts.entries()].sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  )
  return [['All', nodes.length], ...categories]
}

export function getLanguageCounts(nodes = [], limit = Infinity) {
  const counts = new Map()
  for (const node of nodes) {
    const language = node.language || 'Unknown'
    counts.set(language, (counts.get(language) || 0) + 1)
  }

  const languages = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return [['All', nodes.length], ...languages.slice(0, limit)]
}

function compareByStars(left, right) {
  return (right.stars || 0) - (left.stars || 0) || left.id.localeCompare(right.id)
}

function matchRepositories(nodes, input) {
  const query = normalizeRepoQuery(input)
  const partial = []
  let exact = null
  if (!query) return { exact, partial }

  // A pasted GitHub URL names one project even if filters hide it.
  const exactLink = /^(?:(?:https?:)?\/\/)?(?:www\.)?github\.com\//i.test(String(input).trim()) && query.includes('/')
  const intents = new Set(matchIntents(query))
  const required = intents.size ? ['LLM','MCP','RAG','OCR'].filter(tag => query.includes(tag.toLowerCase())) : []
  const techniques = new Set(Object.keys(TECH_ALIASES).filter(tag =>
    tag.toLowerCase() === query || TECH_ALIASES[tag].some(a => a.toLowerCase() === query)))
  const abbreviation = !intents.size && techniques.size > 0 && /^[a-z]{2,4}$/.test(query)
  const contains = (value) => String(value ?? '').toLowerCase().includes(query)
  for (const node of nodes) {
    const id = node.id.toLowerCase()
    if (id === query) {
      exact = node
    } else if (abbreviation && node.taskId) {
      // For a technical abbreviation, "storage" is not a RAG match.
      if (node.name?.toLowerCase() === query || node.tags?.some(tag => techniques.has(tag))) partial.push(node)
    } else if (!exactLink && (
      id.includes(query) ||
      contains(node.name) ||
      contains(node.owner) ||
      contains(node.language || 'Unknown') ||
      ((!node.language || node.language === 'Unknown') && contains('미지정')) ||
      ((intents.has(node.taskId) || node.also?.some(task => intents.has(task))) &&
        required.every(tag => node.tags?.includes(tag))) ||
      (!intents.size && node.tags?.some(tag => techniques.has(tag) || contains(tag))) ||
      (!node.taskId && node.categories?.some(contains)) ||
      node.topics?.some(contains)
    )) {
      partial.push(node)
    }
  }
  return { exact, partial }
}

export function findRepoByQuery(nodes = [], input = '') {
  // Ambiguity depends on all matches, even when the UI shows one suggestion.
  const { exact, partial } = matchRepositories(nodes, input)
  return exact ?? (partial.length === 1 ? partial[0] : null)
}

export function getSearchMatches(nodes = [], input = '', limit = 8) {
  if (limit <= 0) return []
  const { exact, partial } = matchRepositories(nodes, input)
  partial.sort(compareByStars)
  if (exact) partial.unshift(exact)
  return partial.length <= limit ? partial : partial.slice(0, limit)
}

export function getFeaturedRepositories(graph, limit = 5) {
  if (!graph?.nodes?.length) return []
  return [...graph.nodes].sort(compareByStars).slice(0, limit)
}

export function getRelatedRepositories(graph, selectedId, limit = 12) {
  if (!graph || !selectedId) return []

  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]))
  const related = []
  for (const link of graph.links) {
    const source = getEndpointId(link.source)
    const target = getEndpointId(link.target)
    if (source !== selectedId && target !== selectedId) continue
    const node = nodesById.get(source === selectedId ? target : source)
    if (node) related.push({ node, weight: Number(link.weight || 0), source, target })
  }
  return related
    .sort((left, right) => right.weight - left.weight || (left.node.id < right.node.id ? -1 : left.node.id > right.node.id ? 1 : 0))
    .slice(0, limit)
}
