import test from 'node:test'
import assert from 'node:assert/strict'

import {
  filterGraph,
  findRepoByQuery,
  getCategoryCounts,
  getLanguageCounts,
  getRelatedRepositories,
  getSearchMatches,
  normalizeRepoQuery,
} from '../src/graphUtils.js'

function repo(id, stars, language, categories, topics = []) {
  const [owner, name] = id.split('/')
  return { id, owner, name, stars, language, categories, primary_category: categories[0], topics }
}

function sampleGraph() {
  return {
    min_stars: 500,
    nodes: [
      repo('orbit/map', 500, 'Rust', ['Agents', 'RAG'], ['query-planning']),
      repo('orbit/map-kit', 2500, 'Python', ['RAG']),
      repo('cedar/vector', 499, 'Python', ['RAG', 'LLM']),
      repo('kappa/atlas', 0, 'Kotlin', ['RAG']),
      repo('rivet/server', 9900, 'Kotlin', ['Inference']),
    ],
    links: [
      { source: 'orbit/map', target: { id: 'orbit/map-kit' }, weight: 2.1 },
      { source: { id: 'cedar/vector' }, target: 'orbit/map', weight: 8.4 },
      { source: 'rivet/server', target: 'cedar/vector', weight: 9.7 },
      { source: 'orbit/map', target: 'kappa/atlas', weight: 8.4 },
    ],
  }
}

const ids = (nodes) => nodes.map((node) => node.id)

for (const query of [
  '  Orbit/Map  ',
  'Orbit/Map.git',
  'https://github.com/Orbit/Map.git',
  'https://github.com/Orbit/Map/tree/main/src?tab=readme#overview',
  'github.com/Orbit/Map/issues/7',
]) {
  test(`repository input resolves the exact ID before a more popular prefix match (${query})`, () => {
    const { nodes } = sampleGraph()
    assert.equal(normalizeRepoQuery(query), 'orbit/map')
    assert.equal(getSearchMatches(nodes, query, 1)[0]?.id, 'orbit/map')
    assert.equal(findRepoByQuery(nodes, query)?.id, 'orbit/map')
  })
}

for (const [field, query, expected] of [
  ['topic', ' QUERY-Planning ', 'orbit/map'],
  ['owner', 'CeDaR', 'cedar/vector'],
  ['language', 'rust', 'orbit/map'],
  ['category', 'agents', 'orbit/map'],
]) {
  test(`suggestions and Enter agree on a unique ${field} match`, () => {
    const { nodes } = sampleGraph()
    assert.deepEqual(ids(getSearchMatches(nodes, query)), [expected])
    assert.equal(findRepoByQuery(nodes, query)?.id, expected)
  })
}

test('a suggestion limit does not turn an ambiguous query into an automatic selection', () => {
  const { nodes } = sampleGraph()
  assert.deepEqual(ids(getSearchMatches(nodes, 'python')), ['orbit/map-kit', 'cedar/vector'])
  assert.deepEqual(ids(getSearchMatches(nodes, 'python', 1)), ['orbit/map-kit'])
  assert.equal(findRepoByQuery(nodes, 'python'), null)
  assert.equal(findRepoByQuery(nodes, 'orbit'), null)
  assert.equal(findRepoByQuery(nodes, '  '), null)
  assert.deepEqual(getSearchMatches(nodes, '  '), [])
})

test('a secondary category counts once and keeps only edges between included nodes', () => {
  const graph = sampleGraph()
  const counts = new Map(getCategoryCounts(graph.nodes))
  assert.equal(counts.get('All'), 5)
  assert.equal(counts.get('Agents'), 1)
  assert.equal(counts.get('RAG'), 4)
  const filtered = filterGraph(graph, { category: 'RAG', minStars: 500 })
  assert.deepEqual(ids(filtered.nodes), ['orbit/map', 'orbit/map-kit'])
  assert.deepEqual(filtered.links, [
    { source: 'orbit/map', target: { id: 'orbit/map-kit' }, weight: 2.1 },
  ])
  const python = filterGraph(graph, { category: 'RAG', language: 'Python', minStars: 500 })
  assert.deepEqual(ids(python.nodes), ['orbit/map-kit'])
  assert.deepEqual(python.links, [])
})

test('zero includes manual entries and a 500-star minimum includes exactly 500', () => {
  const graph = sampleGraph()
  assert.deepEqual(ids(filterGraph(graph, { minStars: 0 }).nodes), [
    'orbit/map', 'orbit/map-kit', 'cedar/vector', 'kappa/atlas', 'rivet/server',
  ])
  assert.deepEqual(ids(filterGraph(graph, { minStars: 500 }).nodes), [
    'orbit/map', 'orbit/map-kit', 'rivet/server',
  ])
})

test('the default language list includes a selectable tenth language', () => {
  const common = ['C', 'Go', 'Java', 'Kotlin', 'Python', 'Ruby', 'Rust', 'Swift', 'TypeScript']
  const nodes = common.flatMap((language, i) => [
    repo(`one/repo-${i}`, 500, language, ['Agents']),
    repo(`two/repo-${i}`, 500, language, ['Agents']),
  ])
  nodes.push(repo('rare/compiler', 500, 'Zig', ['Agents']))
  const languages = getLanguageCounts(nodes)
  assert.deepEqual(languages[0], ['All', 19])
  assert.equal(languages.length, 11)
  assert.deepEqual(languages[10], ['Zig', 1])
  const filtered = filterGraph({ nodes, links: [] }, { language: 'Zig' })
  assert.deepEqual(ids(filtered.nodes), ['rare/compiler'])
})

test('related repositories rank both incoming and outgoing neighbors by edge score', () => {
  const graph = sampleGraph()
  const related = getRelatedRepositories(graph, 'orbit/map')
  assert.deepEqual(related.map(({ node, weight }) => [node.id, weight]), [
    ['cedar/vector', 8.4],
    ['kappa/atlas', 8.4],
    ['orbit/map-kit', 2.1],
  ])
  assert.deepEqual(getRelatedRepositories(graph, 'absent/repo'), [])
})

test('the default related list takes the twelve highest scores after sorting', () => {
  const nodes = Array.from({ length: 13 }, (_, i) => repo(`lab/item-${i}`, 500, 'Go', ['RAG']))
  const links = nodes.map((node, i) => ({ source: 'lab/center', target: node.id, weight: i + 1 }))
  nodes.push(repo('lab/center', 500, 'Go', ['RAG']))
  const related = getRelatedRepositories({ nodes, links }, 'lab/center')
  assert.deepEqual(related.map(({ weight }) => weight), [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
})

test('search, filtering and related ranking preserve the original graph and its order', () => {
  const graph = sampleGraph()
  const original = sampleGraph()
  getSearchMatches(graph.nodes, 'orbit')
  findRepoByQuery(graph.nodes, 'query-planning')
  getLanguageCounts(graph.nodes)
  getCategoryCounts(graph.nodes)
  filterGraph(graph, { category: 'RAG', minStars: 500 })
  getRelatedRepositories(graph, 'orbit/map')
  assert.deepEqual(graph, original)
})

test('an explicit GitHub URL cannot silently resolve to a different repository', () => {
  const { nodes } = sampleGraph()
  const link = 'https://github.com/ORBIT/map/issues/77'
  const python = nodes.filter(n => n.language === 'Python')
  assert.equal(findRepoByQuery(python, link), null)
  assert.deepEqual(getSearchMatches(python, link), [])
  assert.equal(findRepoByQuery(python, 'map-kit')?.id, 'orbit/map-kit')
  assert.equal(findRepoByQuery(nodes, link)?.id, 'orbit/map')
})

test('equal scores use the same ID order as the collector', () => {
  const nodes = ['a/start','Z/finish','b/middle'].map(id => repo(id, 500, 'Go', ['LLM']))
  const links = nodes.slice(1).map(n => ({ source: nodes[0].id, target:n.id, weight:5 }))
  assert.equal(getRelatedRepositories({ nodes, links }, nodes[0].id, 1)[0].node.id, 'Z/finish')
})
