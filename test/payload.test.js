import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import test from 'node:test'

import { packGraph, unpackGraph } from '../src/payload.js'

const graph = {
  generated_at: '2026-12-26T00:02:14.123456+00:00',
  min_stars: 510,
  stats: { repo_count: 4, link_count: 3, category_count: 2 },
  nodes: [
    {
      id: 'orbit/Reader', name: 'Reader', owner: 'orbit', stars: 9304, language: 'Python',
      categories: ['RAG', 'LLM'], primary_category: 'RAG', topics: ['llm', 'rag'],
      description: '한국어 "검색" 도구\n문서와 답변', updated_at: '2026-12-25T10:15:00Z',
      html_url: 'https://github.com/orbit/Reader', homepage: 'https://example.org/reader',
      fork: false, archived: false, size: 14.92, keywords: ['llm', 'rag'], category_scores: { RAG: 3, LLM: 1 },
    },
    {
      id: 'orbit/writer', name: 'writer', owner: 'orbit', stars: 9304, language: 'Python',
      categories: ['LLM', 'RAG'], primary_category: 'LLM', topics: ['llm', 'rag'],
      description: '문서 작성', updated_at: '2026-12-23T11:20:00Z',
      html_url: 'https://github.com/orbit/writer', homepage: null,
      fork: false, archived: false, size: 14.92, keywords: ['llm', 'rag'], category_scores: { LLM: 3, RAG: 1 },
    },
    {
      id: 'moon/Reader', name: 'Reader', owner: 'moon', stars: 520, language: null,
      categories: ['RAG'], primary_category: 'RAG', topics: ['rag'],
      description: '', updated_at: null,
      html_url: 'https://github.com/moon/Reader', homepage: null,
      fork: false, archived: false, size: 11.79, keywords: ['rag'], category_scores: { RAG: 1 },
    },
    {
      id: 'sky/index', name: 'index', owner: 'sky', stars: 511, language: 'Kotlin',
      categories: ['LLM'], primary_category: 'LLM', topics: [],
      description: '자료 목록', updated_at: '2026-12-24T09:01:00Z',
      html_url: 'https://github.com/sky/index', homepage: '',
      fork: false, archived: false, size: 11.77, keywords: [], category_scores: { LLM: 1 },
    },
  ],
  links: [
    { source: 'moon/Reader', target: 'orbit/Reader', weight: 4.2 },
    { source: 'moon/Reader', target: 'orbit/writer', weight: 4.2 },
    { source: 'orbit/Reader', target: 'orbit/writer', weight: 9.1 },
  ],
}

// A published v1 file must remain readable even if the encoder and decoder change together.
const v1 = {
  version: 1,
  generated_at: graph.generated_at,
  min_stars: 510,
  stats: { repo_count: 4, link_count: 3, category_count: 2 },
  nodes: [
    ['orbit/Reader', 9304, 'Python', ['RAG', 'LLM'], 'RAG', '한국어 "검색" 도구\n문서와 답변',
      ['llm', 'rag'], '2026-12-25T10:15:00Z', 'https://example.org/reader'],
    ['orbit/writer', 9304, 'Python', ['LLM', 'RAG'], 'LLM', '문서 작성',
      ['llm', 'rag'], '2026-12-23T11:20:00Z', null],
    ['moon/Reader', 520, null, ['RAG'], 'RAG', '', ['rag'], null, null],
    ['sky/index', 511, 'Kotlin', ['LLM'], 'LLM', '자료 목록', [], '2026-12-24T09:01:00Z', ''],
  ],
  links: [[2, 0, 4.2], [2, 1, 4.2], [0, 1, 9.1]],
}

function assertGraph(actual) {
  assert.equal(actual.generated_at, graph.generated_at)
  assert.equal(actual.min_stars, graph.min_stars)
  assert.deepEqual(actual.stats, graph.stats)
  assert.deepEqual(actual.links, graph.links)
  assert.equal(actual.nodes.length, graph.nodes.length)
  const fields = [
    'id', 'name', 'owner', 'stars', 'language', 'categories', 'primary_category',
    'topics', 'description', 'updated_at', 'html_url', 'homepage',
  ]
  graph.nodes.forEach((node, i) => {
    for (const field of fields) assert.deepEqual(actual.nodes[i][field], node[field], `${node.id}.${field}`)
  })
}

test('compact JSON preserves Korean, nulls, tied stars and equal edge weights without editing graph.json', () => {
  const input = structuredClone(graph)
  const json = JSON.stringify(packGraph(input))
  assert.deepEqual(input, graph)
  assert.ok(Buffer.byteLength(json) < Buffer.byteLength(JSON.stringify(graph)))
  const payload = JSON.parse(json)
  assert.deepEqual(payload, v1)
  assertGraph(unpackGraph(payload))
})

test('a standalone v1 payload restores repository URLs, exact IDs and edge direction', () => {
  assertGraph(unpackGraph(structuredClone(v1)))
})

test('packing force-graph node references produces the same indices without replacing the endpoints', () => {
  const input = structuredClone(graph)
  const byId = new Map(input.nodes.map(node => [node.id, node]))
  for (const link of input.links) {
    link.source = byId.get(link.source)
    link.target = byId.get(link.target)
  }
  const before = structuredClone(input)
  assert.deepEqual(packGraph(input), v1)
  assert.deepEqual(input, before)
  assert.equal(input.links[0].source, input.nodes[2])
  assert.equal(input.links[0].target, input.nodes[0])
})

test('packing rejects duplicate repository IDs even when all links resolve', () => {
  const input = structuredClone(graph)
  input.nodes.push(structuredClone(input.nodes[0]))
  input.stats.repo_count += 1
  assert.throws(() => packGraph(input))
})

for (const [column, endpoint] of ['source', 'target'].entries()) {
  test(`packing rejects an unknown ${endpoint} ID or node reference`, () => {
    for (const value of ['missing/repo', { id: 'missing/repo' }]) {
      const input = structuredClone(graph)
      input.links[0][endpoint] = value
      assert.throws(() => packGraph(input))
    }
  })

  test(`unpacking rejects invalid ${endpoint} indices instead of silently changing the edge`, () => {
    for (const value of [-1, v1.nodes.length, 1.5, '3', null]) {
      const payload = structuredClone(v1)
      payload.links[0][column] = value
      assert.throws(() => unpackGraph(payload), `${endpoint} index ${JSON.stringify(value)}`)
    }
  })
}

test('unpacking rejects a missing or unsupported payload version', () => {
  const payload = structuredClone(v1)
  delete payload.version
  assert.throws(() => unpackGraph(payload))
  assert.throws(() => unpackGraph({ ...structuredClone(v1), version: 2 }))
})
