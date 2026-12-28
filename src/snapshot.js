import { packGraph, timestamp, unpackGraph } from './payload.js'

function decode(payload, prepare, expected) {
  const graph = unpackGraph(payload)
  const stamp = timestamp(graph.generated_at)
  if (!graph.nodes.length || !Number.isFinite(stamp) || stamp > Date.now() ||
      (expected !== undefined && !(stamp >= timestamp(expected)))) {
    throw new Error('Invalid or outdated snapshot')
  }
  return prepare ? prepare(graph, payload.discovery) : graph
}

export async function restoreSnapshot({ cache, signal, prepare }) {
  try {
    const payload = await cache.read()
    return payload && !signal?.aborted ? decode(payload, prepare) : null
  } catch {
    return null
  }
}

export async function loadSnapshot({ base, request = fetch, signal, compact = true, expected, prepare, cache } = {}) {
  async function read(name) {
    const file = base + 'data/' + name + '.json'
    const response = await request(file, { cache: 'no-cache', signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = await response.json()
    // All three sources, including persistent storage, go through the same
    // checks for repository IDs, fields, counts and link endpoints.
    const payload = name === 'atlas' ? data : packGraph(data)
    if (name === 'graph' && data.discovery) payload.discovery = data.discovery
    const graph = decode(payload, prepare, expected)
    if (cache && !signal?.aborted) {
      void Promise.resolve().then(() => cache.write(payload)).catch(() => {})
    }
    return graph
  }
  if (compact) {
    try {
      return await read('atlas')
    } catch (error) {
      if (signal?.aborted || error.name === 'AbortError') throw error
    }
  }
  return read('graph')
}
