import test from 'node:test'
import assert from 'node:assert/strict'

import { parseView, viewURL, isStale, readSaved, writeSaved, SAVED_KEY } from '../src/viewState.js'

const defaults = {
  category: 'All',
  language: 'All',
  minStars: 0,
  sort: 'stars',
  page: 1,
  query: '',
  selectedId: '',
  saved: false,
}

test('the default view keeps the GitHub Pages path without an empty query string', () => {
  assert.deepEqual(parseView(''), defaults)
  assert.equal(viewURL(defaults, '/gitgalaxy/'), '/gitgalaxy/')
  assert.equal(viewURL({ ...defaults, sort: 'name' }, '/'), '/?sort=name')
})

test('a shared link restores the filters, result page, query, selection and saved view', () => {
  const search = '?category=AI+Apps&lang=C%2B%2B&stars=1000&sort=updated&page=3' +
    '&q=%ED%95%9C%EA%B8%80+%26+AI%23&repo=openai%2Fopenai-cookbook&saved=1'
  assert.deepEqual(parseView(search), {
    category: 'AI Apps',
    language: 'C++',
    minStars: 1000,
    sort: 'updated',
    page: 3,
    query: '한글 & AI#',
    selectedId: 'openai/openai-cookbook',
    saved: true,
  })
})

test('sharing preserves Korean text and keeps reserved characters inside the search value', () => {
  const view = {
    category: 'Agents',
    language: 'C#',
    minStars: 500,
    sort: 'name',
    page: 2,
    query: '연구 + 개발 &page=9 #1 100%',
    selectedId: 'langchain-ai/langchain',
    saved: true,
  }
  const link = viewURL(view, '/gitgalaxy/')
  assert.ok(link.startsWith('/gitgalaxy/?'))
  const url = new URL(link, 'https://example.invalid')
  assert.equal(url.hash, '')
  assert.deepEqual([...url.searchParams].sort(), [
    ['category', 'Agents'],
    ['lang', 'C#'],
    ['stars', '500'],
    ['sort', 'name'],
    ['page', '2'],
    ['q', '연구 + 개발 &page=9 #1 100%'],
    ['repo', 'langchain-ai/langchain'],
    ['saved', '1'],
  ].sort())
  assert.deepEqual(parseView(url.search), view)
})

test('bad link values fall back independently without clearing valid search state', () => {
  for (const invalid of [
    'category=&lang=&page=0&stars=-1&sort=other&saved=0',
    'page=-2&stars=Infinity&saved=true&repo=missing-owner',
    'page=2.5&stars=100oops&repo=owner%2Frepo%2Fextra',
    'page=3oops&stars=2.5&sort=NAME',
  ]) {
    assert.deepEqual(parseView('?q=RAG&' + invalid), { ...defaults, query: 'RAG', sort:'relevance' }, invalid)
  }
})

test('returning to a list link clears detail state and retains the prior filters and page', () => {
  const list = '?category=LLM&lang=Python&sort=stars&page=4'
  const expected = { ...defaults, category: 'LLM', language: 'Python', page: 4 }
  assert.deepEqual(parseView(list + '&repo=vllm-project%2Fvllm'), { ...expected, selectedId: 'vllm-project/vllm' })
  assert.deepEqual(parseView(list), expected)
  assert.equal(viewURL({ ...expected, selectedId: '' }, '/gitgalaxy/').includes('repo='), false)
})

test('before 09:00 KST the previous day’s 09:00 snapshot is current across New Year', () => {
  const now = Date.parse('2027-01-01T08:59:59.999+09:00')
  assert.equal(isStale('2026-12-30T23:59:59.999Z', now), true)
  assert.equal(isStale('2026-12-31T00:00:00.000Z', now), false)
})

test('at 09:00 KST the cutoff advances even if the previous run was delayed', () => {
  const now = Date.parse('2027-01-01T09:00:00.000+09:00')
  assert.equal(isStale('2026-12-31T09:26:00+09:00', now), true)
  assert.equal(isStale('2026-12-31T23:59:59.999Z', now), true)
  assert.equal(isStale('2027-01-01T00:00:00.000Z', now), false)
})

test('a delayed update stays current after local midnight until the next scheduled run', () => {
  const generated = '2026-12-27T00:12:03.257061+00:00'
  assert.equal(isStale(generated, Date.parse('2026-12-28T00:01:00+09:00')), false)
  assert.equal(isStale(generated, Date.parse('2026-12-28T09:01:00+09:00')), true)
})

test('saved repositories restore as an array with one entry per repository ID', () => {
  const storage = { getItem: () => '["vllm-project/vllm","openai/openai-cookbook","vllm-project/vllm"]' }
  const ids = readSaved(storage)
  assert.ok(Array.isArray(ids))
  assert.deepEqual([...ids].sort(), ['openai/openai-cookbook', 'vllm-project/vllm'])
})

test('missing, damaged or non-array saved data produces an empty list', () => {
  for (const value of [null, '[', 'null', '{}', '"owner/repo"', '[]']) {
    assert.deepEqual(readSaved({ getItem: () => value }), [], String(value))
  }
})

test('saved IDs persist under the versioned key and can be cleared', () => {
  const data = new Map()
  const storage = {
    setItem: (key, value) => { data.set(key, String(value)) },
    getItem: (key) => data.get(key) ?? null,
  }
  assert.equal(SAVED_KEY, 'gitgalaxy:saved:v1')
  assert.equal(writeSaved(storage, ['langchain-ai/langchain']), true)
  assert.deepEqual(JSON.parse(data.get('gitgalaxy:saved:v1')), ['langchain-ai/langchain'])
  assert.deepEqual(readSaved(storage), ['langchain-ai/langchain'])
  assert.equal(writeSaved(storage, []), true)
  assert.deepEqual(readSaved(storage), [])
})

test('mixed saved data restores valid IDs once and drops damaged entries', () => {
  const raw = '[null,"owner/repo",42,{},"","bad-id","owner/repo","other/tool"]'
  const storage = { getItem: (key) => key === 'gitgalaxy:saved:v1' ? raw : null }
  assert.deepEqual(readSaved(storage).sort(), ['other/tool', 'owner/repo'])
})

test('blocked storage access returns an empty list and reports unsuccessful writes', () => {
  const denied = () => { throw new Error('Storage access denied') }
  const blocked = { getItem: denied, setItem: denied }
  assert.deepEqual(readSaved(blocked), [])
  assert.equal(writeSaved(blocked, ['owner/repo']), false)
})

test('GitHub owner and repository case variants share one bookmark', () => {
  const ids = readSaved({getItem: () => '["Owner/Tool","owner/TOOL","Owner/Other"]'})
  assert.deepEqual(ids, ['Owner/Tool', 'Owner/Other'])
})
