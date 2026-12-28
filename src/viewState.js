import { PURPOSES, TASKS } from './purposes.js'
import { TECHNOLOGIES } from './technologies.js'

export const DEFAULT_VIEW = Object.freeze({
  category: 'All',
  language: 'All',
  minStars: 0,
  sort: 'stars',
  page: 1,
  query: '',
  selectedId: '',
  saved: false,
})

export const SAVED_KEY = 'gitgalaxy:saved:v1'

export function isRepoId(value) {
  return typeof value === 'string' &&
    /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/(?!\.{1,2}$)[a-z0-9._-]{1,100}$/i.test(value)
}

function integer(value, minimum) {
  if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value)
  return Number.isSafeInteger(value) && value >= minimum ? value : minimum
}

function text(value, limit) {
  if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\uFFFD]/u.test(value)) return ''
  return value
}

function filterName(value) {
  const name = text(value, 100).trim()
  return name && !/[<>]/.test(name) ? name : 'All'
}

// Page links shared before the size control shipped used eight rows.
export const pageSizeFor = view => view.pageSize || (view.page > 1 ? 8 : 24)
export const defaultSort = query => query?.trim() ? 'relevance' : 'stars'

function normalize(view) {
  const query = text(view.query, 1024).trim()
  const pageSize = integer(view.pageSize, 0)
  const sort = ['stars', 'updated', 'name', 'week', 'month'].includes(view.sort) ? view.sort : defaultSort(query)
  const tags = [...new Set(Array.isArray(view.tags) ? view.tags.filter(t => TECHNOLOGIES.includes(t)) : [])]
  const task = typeof view.task === 'string' && Object.hasOwn(TASKS, view.task) ? view.task : ''
  const purpose = !task && typeof view.purpose === 'string' && Object.hasOwn(PURPOSES, view.purpose) ? view.purpose : ''
  const relation = isRepoId(view.selectedId) && view.rel === 'together'
  return {
    ...(view.names === true && query ? {names:true} : {}),
    ...(view.linked === true ? { linked:true } : {}),
    ...(tags.length ? {tags} : {}),
    ...(purpose ? {purpose} : {}),
    ...(task ? {task} : {}),
    ...(relation ? {rel:'together'} : {}),
    category: filterName(view.category),
    language: filterName(view.language),
    minStars: integer(view.minStars, 0),
    sort,
    ...([8,24,48].includes(pageSize) ? {pageSize} : {}),
    page: integer(view.page, 1),
    query,
    selectedId: isRepoId(view.selectedId) ? view.selectedId : '',
    saved: view.saved === true,
  }
}

export function parseView(search) {
  const params = new URLSearchParams(typeof search === 'string' ? search : '')
  return normalize({
    category: params.get('category'),
    names: params.get('names') === '1',
    linked: params.get('linked') === '1',
    purpose: params.get('purpose'),
    task: params.get('task'),
    tags: params.getAll('tag'),
    rel: params.get('rel'),
    language: params.get('lang'),
    minStars: params.get('stars'),
    sort: params.get('sort'),
    page: params.get('page'),
    pageSize: params.get('size'),
    query: params.get('q'),
    selectedId: params.get('repo'),
    saved: params.get('saved') === '1',
  })
}

export function viewURL(view, pathname = '/') {
  const path = typeof pathname === 'string' && /^\/(?!\/)[^\\?#\p{Cc}]*$/u.test(pathname) ? pathname : '/'
  const current = normalize(view ?? DEFAULT_VIEW)
  const params = new URLSearchParams()
  if (current.names) params.set('names', '1')
  if (current.linked) params.set('linked', '1')
  if (current.purpose) params.set('purpose', current.purpose)
  if (current.task) params.set('task', current.task)
  for (const tag of current.tags || []) params.append('tag', tag)
  if (current.rel) params.set('rel', current.rel)
  if (current.category !== DEFAULT_VIEW.category) params.set('category', current.category)
  if (current.language !== DEFAULT_VIEW.language) params.set('lang', current.language)
  if (current.minStars) params.set('stars', current.minStars)
  if (current.sort !== defaultSort(current.query)) params.set('sort', current.sort)
  if (current.pageSize && (current.pageSize !== 24 || current.page > 1)) params.set('size', current.pageSize)
  if (current.page > 1) params.set('page', current.page)
  if (current.query) params.set('q', current.query)
  if (current.selectedId) params.set('repo', current.selectedId)
  if (current.saved) params.set('saved', '1')
  const search = params.toString()
  return search ? path + '?' + search : path
}

export function isStale(iso, nowMs = Date.now()) {
  if (typeof iso !== 'string' || !Number.isFinite(nowMs)) return true
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(iso)) return true
  // Python's isoformat() may include microseconds. JS date precision is milliseconds.
  const generated = Date.parse(iso.replace(/(\.\d{3})\d+/, '$1'))
  // The daily 09:00 KST boundary is midnight UTC, independent of the visitor's timezone.
  const day = 86_400_000
  const cutoff = Math.floor(nowMs / day) * day
  return !Number.isFinite(generated) || generated < cutoff || generated > nowMs
}

function uniqueIds(ids) {
  const unique = new Map()
  for (const id of ids) {
    if (isRepoId(id) && !unique.has(id.toLowerCase())) unique.set(id.toLowerCase(), id)
  }
  return [...unique.values()]
}

function storedIds(storage) {
  try {
    const source = storage === undefined ? globalThis.localStorage : storage
    const raw = source.getItem(SAVED_KEY)
    if (raw === null) return []
    const ids = JSON.parse(raw)
    return Array.isArray(ids) ? uniqueIds(ids) : null
  } catch {
    return null
  }
}

export function readSaved(storage) {
  return storedIds(storage) ?? []
}

// Carry only this tab's unsaved changes over the latest stored snapshot.
// Replaying the entire visible list would restore deletions from other tabs.
function reconcileSaved(latest, previous) {
  if (latest === null) return previous ?? { base: [], ids: [] }
  if (!previous || previous.base === previous.ids) return { base: latest, ids: latest }
  const keys = ids => new Set(ids.map(id => id.toLowerCase()))
  const original = keys(previous.base)
  const visible = keys(previous.ids)
  const additions = previous.ids.filter(id => !original.has(id.toLowerCase()))
  const retained = latest.filter(id => !original.has(id.toLowerCase()) || visible.has(id.toLowerCase()))
  return { base: latest, ids: uniqueIds([...retained, ...additions]) }
}

export function syncSaved(storage, previous) {
  return reconcileSaved(storedIds(storage), previous)
}

export function editSaved(storage, previous, { add = [], remove, tooLarge }) {
  // Read again in case the other tab's storage event is still queued.
  const latest = storedIds(storage)
  const { base, ids: current } = reconcileSaved(latest, previous)
  const ids = remove ? current.filter(id => id.toLowerCase() !== remove.toLowerCase())
    : uniqueIds([...current, ...add])
  if (!remove && tooLarge?.(ids)) return { overflow: true, saved: false, ids: current, base }
  const saved = latest !== null && writeSaved(storage, ids)
  return { ids, base: saved ? ids : base, added: ids.length - current.length, saved }
}

export function writeSaved(storage, ids) {
  try {
    const target = storage === undefined ? globalThis.localStorage : storage
    const list = ids instanceof Set ? [...ids] : ids
    if (!Array.isArray(list)) return false
    target.setItem(SAVED_KEY, JSON.stringify(uniqueIds(list)))
    return true
  } catch {
    return false
  }
}
