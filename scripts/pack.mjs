import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readFile, writeFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'

import { packGraph, unpackGraph } from '../src/payload.js'

// Validate the source snapshot before publishing, or pack Vite's built copy.
const args = process.argv.slice(2)
const checkOnly = args.length === 1 && args[0] === '--check'
const discovery = args.length === 1 && args[0] === '--discovery'
assert.ok(args.length === 0 || checkOnly || discovery, 'Usage: node scripts/pack.mjs [--check|--discovery]')
const data = new URL(checkOnly ? '../public/data/' : '../dist/data/', import.meta.url)
const [source, summaryText, reposText] = await Promise.all([
  readFile(new URL('graph.json', data), 'utf8'),
  readFile(new URL('summary.json', data), 'utf8'),
  readFile(new URL('repos.json', data), 'utf8'),
])
const graph = JSON.parse(source)
const summary = JSON.parse(summaryText)
const { generated_at, min_stars, stats, nodes, links } = graph

assert.ok(typeof generated_at === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(generated_at) &&
  Number.isFinite(Date.parse(generated_at)) &&
  generated_at === summary.generated_at, 'Snapshot timestamps are invalid or inconsistent')
assert.ok(Number.isSafeInteger(min_stars) && min_stars >= 0 && min_stars === summary.min_stars,
  'Snapshot star thresholds are invalid or inconsistent')
assert.ok(Array.isArray(nodes) && nodes.length > 0 && nodes.length === summary.repo_count &&
  nodes.length === stats.repo_count, 'Inconsistent or empty repository list')
assert.ok(isDeepStrictEqual(JSON.parse(reposText), nodes),
  'repos.json differs from graph.nodes in content or order')
assert.ok(Array.isArray(links) && links.length === stats.link_count, 'Inconsistent link count')
assert.equal(new Set(nodes.flatMap(node => node.categories)).size, stats.category_count,
  'Inconsistent category count')

const distribution = new Map()
for (const { primary_category: category } of nodes) {
  distribution.set(category, (distribution.get(category) ?? 0) + 1)
}
assert.ok(isDeepStrictEqual(Object.fromEntries(distribution), summary.primary_category_distribution),
  'Inconsistent primary category totals')

// Keep the reference graph independent of the encoder and check the actual output bytes.
if (checkOnly || discovery || Object.hasOwn(summary,'activity_version')) {
  const activityText = await readFile(new URL('../data/activity.json', import.meta.url), 'utf8')
  const { projectActivity, parseActivity } = await import('./activity.mjs')
  graph.activity = projectActivity(graph, summary, parseActivity(activityText))
}
const payload = packGraph(graph)
if (discovery) {
  const { packDiscovery } = await import('../src/discovery.js')
  payload.discovery = packDiscovery(nodes, generated_at)
}
const atlas = Buffer.from(JSON.stringify(payload) + '\n')
const restored = unpackGraph(JSON.parse(atlas.toString('utf8')))
assert.ok(restored.generated_at === generated_at && restored.min_stars === min_stars &&
  isDeepStrictEqual(restored.stats, stats), 'Atlas metadata changed')
assert.ok(isDeepStrictEqual(restored.links, links), 'Atlas link order, endpoints or weights changed')
assert.equal(restored.nodes.length, nodes.length, 'Atlas repository count changed')
assert.deepEqual(restored.activity,graph.activity,'Atlas activity changed')


const fields = [
  'id', 'name', 'owner', 'stars', 'language', 'categories', 'primary_category',
  'topics', 'description', 'updated_at', 'html_url', 'homepage',
]
for (const [index, node] of nodes.entries()) {
  for (const field of fields) {
    assert.ok(isDeepStrictEqual(restored.nodes[index][field], node[field]),
      `Atlas mismatch at repository ${index}, field ${field}`)
  }
}

const originalBytes = Buffer.byteLength(source)
assert.ok(atlas.length < originalBytes, 'Atlas must be smaller than graph.json')
if (!checkOnly) {
  if (graph.activity) {
    const fullGraph = JSON.stringify(graph, null, 2) + '\n'
    assert.deepEqual(unpackGraph(packGraph(JSON.parse(fullGraph))), restored, 'Activity fallback mismatch')
    await writeFile(new URL('graph.json', data), fullGraph)
  }
  await writeFile(new URL('atlas.json', data), atlas)
}
const result = checkOnly ? 'Verified public/data (no files written)' : 'Wrote dist/data/atlas.json'
console.log(`${result}: ${originalBytes} -> ${atlas.length} bytes, ${nodes.length} repositories, ${links.length} links, ${generated_at}`)
