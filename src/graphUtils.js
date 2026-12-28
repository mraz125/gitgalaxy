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

// The same evidence determines position and the reason shown in both lists.
const evidence = {
  id: { rank: 0, reason: '저장소 일치' },
  name: { rank: 1, reason: '이름 일치' },
  alias: { rank: 1, reason: '이름 별칭' },
  partial: { rank: 2, reason: '이름 일부' },
  path: { rank: 2, reason: '경로 일부' },
  owner: { rank: 3, reason: '소유자 일치' },
  topic: { rank: 4, reason: '토픽 일치' },
  purpose: { rank: 4, reason: '용도 일치' },
  language: { rank: 4, reason: '언어 일치' },
  tech: { rank: 4, reason: '기술 일치' },
  category: { rank: 4, reason: '분야 일치' },
  description: { rank: 5, reason: '설명 일치' },
}
const describedTech = { rank: evidence.tech.rank, reason: evidence.description.reason }
const nameMatches = new Set([evidence.id, evidence.name, evidence.partial, evidence.alias])

function mentions(description, phrase) {
  if (!description || description.length > 4096) return false
  const text = description.toLowerCase().replace(/\s+/g, ' ')
  for (let i = text.indexOf(phrase); i !== -1; i = text.indexOf(phrase, i + phrase.length)) {
    const end = i + phrase.length
    if (/[\p{L}\p{N}_]/u.test((text[i - 1] || '') + (text[end] || ''))) continue
    const before = text.slice(Math.max(0, i - 64), i)
    const after = text.slice(end, end + 36)
    if (/\b(?:without|no(?: need for| support for)?|not(?: using| supporting)?|does(?:n't| not) (?:use|support)|instead of|alternative to|unlike|vs\.?|compared (?:to|with)) (?:an? |the |any |using )?$/.test(before)) continue
    if (/^(?:[- ](?:free|unsupported|alternative)\b| (?:is |are )?not supported| (?:미지원|없이|지원 안 함))/.test(after)) continue
    return true
  }
  return false
}

// Filtering by name checks many rows for one query. Reuse only the parsed
// input, never repository data. A URL and a bare path have different rules.
let lastQuery
function matcher(input) {
  const value = String(input ?? '')
  if (value !== lastQuery?.value) lastQuery = { value, match: compileQuery(value) }
  return lastQuery.match
}

function compileQuery(input) {
  const query = normalizeRepoQuery(input)
  if (!query) return () => null
  // Never fall through from a pasted address to a similarly named project.
  const exactLink = /^(?:(?:https?:)?\/\/)?(?:www\.)?github\.com\//i.test(String(input).trim()) && query.includes('/')
  const intents = new Set(matchIntents(query))
  const required = intents.size ? ['LLM','MCP','RAG','OCR'].filter(tag => query.includes(tag.toLowerCase())) : []
  const techniques = new Set(Object.keys(TECH_ALIASES).filter(tag =>
    tag.toLowerCase() === query || TECH_ALIASES[tag].some(a => a.toLowerCase() === query)))
  const abbreviation = !intents.size && techniques.size > 0 && /^[a-z]{2,4}$/.test(query)
  const contains = value => String(value ?? '').toLowerCase().includes(query)
  const phrase = query.replace(/\s+/g, ' ')
  const descriptive = !intents.size && !query.includes('/') && !['미지정', 'unknown'].includes(query) &&
    query.replace(/[^\p{L}\p{N}]/gu, '').length >= (/[가-힣]/.test(query) ? 2 : 3)

  return node => {
    const id = node.id.toLowerCase()
    if (id === query) return evidence.id
    if (exactLink) return null
    if (query.includes('/')) return id.includes(query) ? evidence.path : null

    const name = node.name?.toLowerCase() ?? id.slice(id.indexOf('/') + 1)
    if (name === query) return evidence.name
    const tech = !intents.size && node.tags?.find(tag => techniques.has(tag))
    // Short technology names require independent evidence, so "storage"
    // alone is not a hit for RAG and "socratic" is not a hit for OCR.
    if (abbreviation && node.taskId && !tech) return null
    if (tech && name === tech.toLowerCase()) return evidence.alias
    if (name.includes(query)) return evidence.partial
    if (contains(node.owner ?? id.split('/')[0])) return evidence.owner
    if (node.topics?.some(contains)) return evidence.topic
    if ((intents.has(node.taskId) || node.also?.some(task => intents.has(task))) &&
        required.every(tag => node.tags?.includes(tag))) return evidence.purpose
    if (contains(node.language || 'Unknown') ||
        ((!node.language || node.language === 'Unknown') && contains('미지정'))) return evidence.language
    if (!node.taskId && node.categories?.some(contains)) return evidence.category

    // A known task or technology is constrained by its existing classifier.
    // A literal mention explains a tag without demoting it to text-only rank.
    const tagged = tech || (!intents.size && node.tags?.some(contains))
    if (descriptive && (!techniques.size || tech || !node.taskId) &&
        mentions(node.description, phrase)) return tagged ? describedTech : evidence.description
    if (tagged) return evidence.tech
    return null
  }
}

export function searchReason(node, input) {
  return matcher(input)(node)?.reason ?? ''
}

export function matchesRepoName(node, input) {
  return nameMatches.has(matcher(input)(node))
}

export function findRepoByQuery(nodes = [], input = '') {
  const match = matcher(input)
  let found = null
  let count = 0
  for (const node of nodes) {
    const hit = match(node)
    if (hit === evidence.id) return node
    if (hit) {
      found = node
      count++
    }
  }
  // A clipped suggestion list must not make an ambiguous query unique.
  return count === 1 ? found : null
}

export function getSearchMatches(nodes = [], input = '', limit = 8) {
  if (limit <= 0) return []
  const match = matcher(input)
  const hits = []
  for (const node of nodes) {
    const hit = match(node)
    if (hit) hits.push({ node, rank: hit.rank })
  }
  hits.sort((a, b) => a.rank - b.rank || compareByStars(a.node, b.node))
  return hits.slice(0, limit).map(hit => hit.node)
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
