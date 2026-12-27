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

function isRepoId(value) {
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

function normalize(view) {
  const tags = [...new Set(Array.isArray(view.tags) ? view.tags.filter(t => TECHNOLOGIES.includes(t)) : [])]
  const task = typeof view.task === 'string' && Object.hasOwn(TASKS, view.task) ? view.task : ''
  const purpose = !task && typeof view.purpose === 'string' && Object.hasOwn(PURPOSES, view.purpose) ? view.purpose : ''
  const relation = isRepoId(view.selectedId) && view.rel === 'together'
  return {
    ...(view.linked === true ? { linked:true } : {}),
    ...(tags.length ? {tags} : {}),
    ...(purpose ? {purpose} : {}),
    ...(task ? {task} : {}),
    ...(relation ? {rel:'together'} : {}),
    category: filterName(view.category),
    language: filterName(view.language),
    minStars: integer(view.minStars, 0),
    sort: ['stars', 'updated', 'name'].includes(view.sort) ? view.sort : DEFAULT_VIEW.sort,
    page: integer(view.page, 1),
    query: text(view.query, 1024),
    selectedId: isRepoId(view.selectedId) ? view.selectedId : '',
    saved: view.saved === true,
  }
}

export function parseView(search) {
  const params = new URLSearchParams(typeof search === 'string' ? search : '')
  return normalize({
    category: params.get('category'),
    linked: params.get('linked') === '1',
    purpose: params.get('purpose'),
    task: params.get('task'),
    tags: params.getAll('tag'),
    rel: params.get('rel'),
    language: params.get('lang'),
    minStars: params.get('stars'),
    sort: params.get('sort'),
    page: params.get('page'),
    query: params.get('q'),
    selectedId: params.get('repo'),
    saved: params.get('saved') === '1',
  })
}

export function viewURL(view, pathname = '/') {
  const path = typeof pathname === 'string' && /^\/(?!\/)[^\\?#\p{Cc}]*$/u.test(pathname) ? pathname : '/'
  const current = normalize(view ?? DEFAULT_VIEW)
  const params = new URLSearchParams()
  if (current.linked) params.set('linked', '1')
  if (current.purpose) params.set('purpose', current.purpose)
  if (current.task) params.set('task', current.task)
  for (const tag of current.tags || []) params.append('tag', tag)
  if (current.rel) params.set('rel', current.rel)
  if (current.category !== DEFAULT_VIEW.category) params.set('category', current.category)
  if (current.language !== DEFAULT_VIEW.language) params.set('lang', current.language)
  if (current.minStars) params.set('stars', current.minStars)
  if (current.sort !== DEFAULT_VIEW.sort) params.set('sort', current.sort)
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

export function readSaved(storage) {
  try {
    const source = storage === undefined ? globalThis.localStorage : storage
    const ids = JSON.parse(source.getItem(SAVED_KEY))
    return Array.isArray(ids) ? uniqueIds(ids) : []
  } catch {
    return []
  }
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
