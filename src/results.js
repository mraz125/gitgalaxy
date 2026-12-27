import { filterGraph, getEndpointId, getSearchMatches } from './graphUtils.js'

const names = new Intl.Collator('en', { sensitivity: 'base', numeric: true })
const byName = (a, b) => names.compare(a.name, b.name) || names.compare(a.id, b.id)
const sorts = {
  stars: (a, b) => b.stars - a.stars || byName(a, b),
  name: byName,
  updated: (a, b) => (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0) || byName(a, b),
}

export function mapResults(graph, view, savedIds) {
  const filtered = filterGraph(graph, view)
  const saved = new Set(savedIds.map(id => id.toLowerCase()))
  const searchable = view.saved ? filtered.nodes.filter(n => saved.has(n.id.toLowerCase())) : filtered.nodes
  const nodes = view.query ? getSearchMatches(searchable, view.query, Infinity) : [...searchable]
  const ids = new Set(nodes.map(n => n.id))
  const links = nodes.length === filtered.nodes.length ? filtered.links : filtered.links.filter(edge =>
    ids.has(getEndpointId(edge.source)) && ids.has(getEndpointId(edge.target)),
  )
  return { nodes, links, filtered, searchable, saved: view.saved, emptySaved: view.saved && !saved.size }
}

export function orderResults(results, sort) {
  return [...results.nodes].sort(sorts[sort] ?? sorts.stars)
}

export function selectResults(graph, view, savedIds) {
  const results = mapResults(graph, view, savedIds)
  return { ...results, nodes: orderResults(results, view.sort) }
}

export function pageOf(nodes, requested, size) {
  const pages = Math.max(1, Math.ceil(nodes.length / size))
  const page = Math.max(1, Math.min(requested, pages))
  return { page, pages, rows: nodes.slice((page - 1) * size, page * size) }
}

const numbers = new Intl.NumberFormat('ko-KR')
export const num = value => numbers.format(value)
export const languageName = lang => !lang || lang === 'Unknown' ? '미지정' : lang

const kst = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function formatTime(iso, full = false) {
  const stamp = Date.parse(iso)
  if (!Number.isFinite(stamp)) return '시각 미상'
  const formatted = kst.format(stamp).replaceAll('-', '.')
  return (full ? formatted : formatted.slice(5)) + ' KST'
}
