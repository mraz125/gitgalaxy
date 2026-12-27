import test from 'node:test'
import assert from 'node:assert/strict'
import { selectResults, pageOf } from '../src/results.js'
import { DEFAULT_VIEW } from '../src/viewState.js'

const graph = {
  nodes: [
    { id: 'aa/echo', name: 'echo', owner: 'aa', stars: 2, language: 'Go', categories: ['LLM', 'Agents'], updated_at: '2026-02-01' },
    { id: 'cc/alpha', name: 'alpha', owner: 'cc', stars: 80, language: 'Go', categories: ['Agents'], updated_at: '2026-01-01' },
    { id: 'bb/zulu', name: 'zulu', owner: 'bb', stars: 99, language: 'C', categories: ['LLM'], updated_at: null },
  ],
  links: [
    { source: 'aa/echo', target: 'bb/zulu', weight: 5.1 },
    { source: 'aa/echo', target: 'cc/alpha', weight: 5.2 },
  ],
}

function results(patch, saved = []) {
  return selectResults(graph, { ...DEFAULT_VIEW, ...patch }, saved)
}

test('ranking, repository name and activity order do not mutate source or drop unstarred exceptions', () => {
  const original = structuredClone(graph)
  assert.deepEqual(results({}).nodes.map(n => n.name), ['zulu', 'alpha', 'echo'])
  assert.deepEqual(results({sort:'name'}).nodes.map(n => n.name), ['alpha', 'echo', 'zulu'])
  assert.deepEqual(results({sort:'updated'}).nodes.map(n => n.name), ['echo', 'alpha', 'zulu'])
  assert.deepEqual(graph, original)
})

test('query, saved set and primary or secondary fields intersect on both endpoints', () => {
  const view = results({ category:'Agents', query:'Go', saved:true }, ['aa/echo','CC/ALPHA','bb/zulu','gone/repo'])
  assert.deepEqual(view.nodes.map(n => n.name), ['alpha','echo'])
  assert.deepEqual(view.links, [graph.links[1]])
  assert.deepEqual(results({category:'Agents', language:'Go', minStars:10}).nodes, [graph.nodes[1]])
  assert.deepEqual(results({saved:true}).nodes, [])
})

test('out-of-range page after filtering clamps to the last page with results', () => {
  const result = pageOf(graph.nodes, 500, 2)
  assert.deepEqual(result, {page: 2, pages: 2, rows: [graph.nodes[2]]})
  assert.deepEqual(pageOf([], 999, 8), {page: 1, pages: 1, rows: []})
})

test('saved empty state is distinct from ordinary zero matches', () => {
  assert.equal(results({saved:true}).saved, true)
  assert.equal(results({}).saved, false)
})

test('the displayed Korean language label is searchable alongside Unknown', () => {
  const data = {nodes: [{...graph.nodes[0], language:null}, graph.nodes[1]], links:[]}
  for (const query of ['Unknown', '미지정']) {
    assert.deepEqual(selectResults(data, {...DEFAULT_VIEW, query}, []).nodes, [data.nodes[0]])
  }
})
