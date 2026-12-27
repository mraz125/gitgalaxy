import { packGraph, unpackGraph } from './payload.js'

export async function loadSnapshot({ base, request = fetch, signal, compact = true, expected, prepare } = {}) {
  async function read(name) {
    const file = base + 'data/' + name + '.json'
    const response = await request(file, { cache: 'no-cache', signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = await response.json()
    // Project both paths through the same field and endpoint checks.
    const graph = unpackGraph(name === 'atlas' ? data : packGraph(data))
    const stamp = Date.parse(graph.generated_at)
    if (!graph.nodes.length || !Number.isFinite(stamp) || stamp > Date.now() || (expected && stamp < Date.parse(expected))) {
      throw new Error('Invalid or outdated snapshot')
    }
    return prepare ? prepare(graph, data.discovery) : graph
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
