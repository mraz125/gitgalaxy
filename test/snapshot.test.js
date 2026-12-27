import assert from 'node:assert/strict'
import test from 'node:test'

import { loadSnapshot } from '../src/snapshot.js'

const atlasPath = '/gitgalaxy/data/atlas.json'
const graphPath = '/gitgalaxy/data/graph.json'

// Independent fixtures keep this test sensitive to changes in the published v1 format.
const atlas = {
  version: 1, generated_at: '2026-12-26T00:03:00Z', min_stars: 510,
  stats: { repo_count: 2, link_count: 1, category_count: 2 },
  nodes: [
    ['sky/find', 900, 'Kotlin', ['RAG'], 'RAG', '검색', ['rag'], '2026-12-24T12:00:00Z', null],
    ['sky/ask', 650, null, ['LLM'], 'LLM', '질문', [], null, 'https://example.org/ask'],
  ],
  links: [[1, 0, 4.25]],
}

const graph = {
  generated_at: '2026-12-26T00:03:00Z', min_stars: 510,
  stats: { repo_count: 2, link_count: 1, category_count: 2 },
  nodes: [
    {
      id: 'sky/find', owner: 'sky', name: 'find', html_url: 'https://github.com/sky/find',
      stars: 900, language: 'Kotlin', categories: ['RAG'], primary_category: 'RAG',
      description: '검색', topics: ['rag'], updated_at: '2026-12-24T12:00:00Z', homepage: null,
    },
    {
      id: 'sky/ask', owner: 'sky', name: 'ask', html_url: 'https://github.com/sky/ask',
      stars: 650, language: null, categories: ['LLM'], primary_category: 'LLM',
      description: '질문', topics: [], updated_at: null, homepage: 'https://example.org/ask',
    },
  ],
  links: [{ source: 'sky/ask', target: 'sky/find', weight: 4.25 }],
}
const full = { ...graph, generated_at: '2026-12-27T00:04:00Z' }

function scenario(readAtlas, readGraph = () => Response.json(full)) {
  const controller = new AbortController()
  const { signal } = controller
  const calls = []
  async function mockFetch(path, options) {
    calls.push({ path, cache: options?.cache, signal: options?.signal })
    if (path === atlasPath) return readAtlas(controller)
    if (path === graphPath) return readGraph()
    throw new Error('Unexpected snapshot URL')
  }
  return {
    load: (compact = true) => loadSnapshot({ base: '/gitgalaxy/', request: mockFetch, signal, compact }),
    expectRequests(...paths) {
      assert.deepEqual(calls.map(call => call.path), paths)
      for (const call of calls) {
        assert.equal(call.cache, 'no-cache')
        assert.equal(call.signal, signal)
      }
    },
  }
}

test('loads only atlas.json and restores graph objects and directed repository IDs', async () => {
  const { load, expectRequests } = scenario(() => Response.json(atlas))
  assert.deepEqual(await load(), graph)
  expectRequests(atlasPath)
})

test('compact false goes directly to graph.json', async () => {
  const { load, expectRequests } = scenario(() => Response.json(atlas))
  assert.deepEqual(await load(false), full)
  expectRequests(graphPath)
})

for (const [reason, readAtlas] of [
  ['HTTP 404 with an otherwise valid body', () => Response.json(atlas, { status: 404 })],
  ['truncated JSON', () => new Response('{"version":')],
  ['unsupported format', () => Response.json({ ...atlas, version: 2 })],
  ['unknown link endpoint', () => Response.json({ ...atlas, links: [[1, 2, 4.25]] })],
]) {
  test(`falls back to graph.json once after atlas.json returns ${reason}`, async () => {
    const { load, expectRequests } = scenario(readAtlas)
    assert.deepEqual(await load(), full)
    expectRequests(atlasPath, graphPath)
  })
}

for (const [reason, readGraph] of [
  ['HTTP 503 with an otherwise valid body', () => Response.json(full, { status: 503 })],
  ['malformed JSON', () => new Response('<html>not a snapshot</html>')],
  ['missing graph collections', () => Response.json({ generated_at: full.generated_at })],
]) {
  test(`rejects an invalid atlas followed by graph.json with ${reason}`, async () => {
    const { load, expectRequests } = scenario(() => Response.json({ version: 1 }), readGraph)
    await assert.rejects(load())
    expectRequests(atlasPath, graphPath)
  })
}

test('aborting the compact request rejects without starting a full download', async () => {
  const { load, expectRequests } = scenario(controller => {
    controller.abort()
    throw controller.signal.reason
  })
  await assert.rejects(load(), { name: 'AbortError' })
  expectRequests(atlasPath)
})

test('a custom abort reason also stops fallback even when its name is not AbortError', async () => {
  const { load, expectRequests } = scenario(controller => {
    controller.abort(new Error('Superseded snapshot'))
    throw controller.signal.reason
  })
  await assert.rejects(load())
  expectRequests(atlasPath)
})

test('a future snapshot or damaged threshold cannot replace valid data', async () => {
  for (const patch of [{generated_at: '2099-01-01T00:00:00Z'}, {min_stars: null}, {min_stars:-1}]) {
    const {load, expectRequests} = scenario(() => Response.json({...atlas, ...patch}))
    assert.deepEqual(await load(), full)
    expectRequests(atlasPath, graphPath)
    const broken = scenario(() => Response.json({...atlas, ...patch}), () => Response.json({...full, ...patch}))
    await assert.rejects(broken.load())
  }
})

test('both fallback and compact files must be at least as recent as the manifest', async () => {
  for (const expected of [full.generated_at, '2026-12-27T00:05:00Z']) {
    const calls = []
    const request = async path => {
      calls.push(path)
      return Response.json(path === atlasPath ? atlas : full)
    }
    const result = loadSnapshot({ base: '/gitgalaxy/', request, expected })
    if (expected === full.generated_at) assert.deepEqual(await result, full)
    else await assert.rejects(result)
    assert.deepEqual(calls, [atlasPath, graphPath])
  }
})
