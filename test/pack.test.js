import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

function snapshot(generated_at = '2026-12-26T00:02:00+00:00') {
  const nodes = [
    {
      id: 'orbit/Reader', owner: 'orbit', name: 'Reader', html_url: 'https://github.com/orbit/Reader',
      stars: 980, language: 'Python', categories: ['RAG', 'LLM'], primary_category: 'RAG',
      topics: ['rag'], description: '문서 검색', updated_at: '2026-12-25T08:00:00Z', homepage: null,
    },
    {
      id: 'sky/agent', owner: 'sky', name: 'agent', html_url: 'https://github.com/sky/agent',
      stars: 520, language: null, categories: ['Agents'], primary_category: 'Agents',
      topics: [], description: null, updated_at: null, homepage: 'https://example.org',
    },
  ]
  return {
    graph: {
      generated_at, min_stars: 500, nodes,
      stats: { repo_count: 2, link_count: 1, category_count: 3 },
      links: [{ source: 'sky/agent', target: 'orbit/Reader', weight: 3.25 }],
    },
    repos: structuredClone(nodes),
    summary: {
      generated_at, min_stars: 500, repo_count: 2,
      primary_category_distribution: { RAG: 1, Agents: 1 },
    },
  }
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'gitgalaxy-pack-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(join(root, 'package.json'), '{"type":"module"}')
  for (const path of ['scripts/pack.mjs', 'src/payload.js']) {
    mkdirSync(join(root, path.split('/')[0]))
    copyFileSync(new URL(`../${path}`, import.meta.url), join(root, path))
  }
  return root
}

function writeSnapshot(root, target, data) {
  const directory = join(root, target, 'data')
  mkdirSync(directory, { recursive: true })
  for (const [name, value] of Object.entries(data)) {
    writeFileSync(join(directory, `${name}.json`), JSON.stringify(value, null, 2) + '\n')
  }
}

// Also catch a same-content rewrite of the source files.
function files(root) {
  const result = new Map()
  for (const path of readdirSync(root, { recursive: true })) {
    const file = join(root, path)
    const stat = statSync(file, { bigint: true })
    if (stat.isFile()) result.set(path, [stat.mtimeNs, readFileSync(file)])
  }
  return result
}

function pack(root, ...args) {
  const result = spawnSync(process.execPath, ['scripts/pack.mjs', ...args], {
    cwd: root, encoding: 'utf8', timeout: 10_000,
  })
  assert.ifError(result.error)
  assert.equal(result.signal, null)
  return result
}

test('--check validates public/data without a build or any file writes', t => {
  const root = fixture(t)
  addActivity(root, 'public', snapshot())
  const before = files(root)
  const result = pack(root, '--check')
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(files(root), before)
})

test('default packing creates only a smaller dist/data/atlas.json from the built snapshot', t => {
  const root = fixture(t)
  writeSnapshot(root, 'public', snapshot())
  const built = snapshot('2026-12-27T00:05:00Z')
  writeSnapshot(root, 'dist', built)
  const before = files(root)
  const result = pack(root)
  assert.equal(result.status, 0, result.stderr)
  const after = files(root)
  const atlasPath = join('dist', 'data', 'atlas.json')
  assert.ok(after.delete(atlasPath), 'missing built atlas')
  assert.deepEqual(after, before)
  const bytes = readFileSync(join(root, atlasPath))
  assert.ok(bytes.length < statSync(join(root, 'dist/data/graph.json')).size)
  assert.deepEqual(JSON.parse(bytes), {
    version: 1, generated_at: '2026-12-27T00:05:00Z', min_stars: 500,
    stats: { repo_count: 2, link_count: 1, category_count: 3 },
    nodes: [
      ['orbit/Reader', 980, 'Python', ['RAG', 'LLM'], 'RAG', '문서 검색', ['rag'], '2026-12-25T08:00:00Z', null],
      ['sky/agent', 520, null, ['Agents'], 'Agents', null, [], null, 'https://example.org'],
    ],
    links: [[1, 0, 3.25]],
  })
})

const invalid = [
  ['changed field with identical IDs', ({ repos }) => { repos[0].description = '다른 자료' }, /repos\.json/],
  ['reordered repositories', ({ repos }) => { repos.reverse() }, /repos\.json/],
  ['stale summary date', ({ summary }) => { summary.generated_at = '2026-12-25T00:02:00Z' }, /timestamp/i],
  ['matching invalid dates', ({ summary, graph }) => {
    summary.generated_at = graph.generated_at = '2026-13-01T00:00:00Z'
  }, /timestamp/i],
  ['wrong summary count', ({ summary }) => { summary.repo_count = 1 }, /repositor/i],
  ['wrong graph count', ({ graph }) => { graph.stats.repo_count = 1 }, /repositor/i],
  ['wrong star threshold', ({ summary }) => { summary.min_stars = 100 }, /threshold/i],
  ['uncounted secondary category', ({ graph }) => { graph.stats.category_count = 2 }, /category/i],
  ['wrong category totals with correct sum', ({ summary }) => {
    summary.primary_category_distribution = { RAG: 2 }
  }, /category/i],
  ['wrong link count', ({ graph }) => { graph.stats.link_count = 0 }, /link count/i],
  ['unknown endpoint', ({ graph }) => { graph.links[0].target = 'missing/repo' }, /endpoint/i],
  ['repository name lost on compact round trip', ({ graph, repos }) => {
    graph.nodes[0].name = repos[0].name = 'InconsistentName'
  }, /name/i],
]

for (const [target, args] of [['public', ['--check']], ['dist', []]]) {
  for (const [reason, corrupt, error] of invalid) {
    test(`${target} validation rejects ${reason} without replacing any files`, t => {
      const root = fixture(t)
      const data = snapshot()
      corrupt(data)
      if (target === 'public') addActivity(root, target, data)
      else writeSnapshot(root, target, data)
      writeSnapshot(root, target === 'public' ? 'dist' : 'public', snapshot())
      writeFileSync(join(root, 'dist/data/atlas.json'), '{"previous":true}\n')
      const before = files(root)
      const result = pack(root, ...args)
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, error)
      assert.deepEqual(files(root), before)
    })
  }
}

test('the production build can precompute the purpose and technology index without changing v1 links', t => {
  const root = fixture(t)
  for(const name of ['discovery','purposes','technologies','graphUtils','similarity','integrations']) {
    copyFileSync(new URL('../src/'+name+'.js',import.meta.url),join(root,'src',name+'.js'))
  }
  const data = snapshot()
  addActivity(root,'dist',data)
  const result = pack(root,'--discovery')
  assert.equal(result.status,0,result.stderr)
  const atlas = JSON.parse(readFileSync(join(root,'dist/data/atlas.json')))
  assert.equal(atlas.version,1)
  assert.deepEqual(atlas.links,[[1,0,3.25]])
  assert.equal(atlas.discovery.generated_at,data.graph.generated_at)
  assert.deepEqual(atlas.discovery.rows.map(row=>row[0]),data.repos.map(n=>n.id))
  assert.ok(atlas.discovery.rows[0].includes('RAG'))
})

function addActivity(root, target, data) {
  copyFileSync(new URL('../scripts/activity.mjs',import.meta.url),join(root,'scripts/activity.mjs'))
  mkdirSync(join(root,'data'))
  const record = {
    version:1, generated_at:data.graph.generated_at,
    repos:{'orbit/Reader':[42,'MIT',10,2,null],'sky/agent':[55,'NOASSERTION',5,0,null]},
    history:[{started_at:'2026-12-26T00:00:00Z',stars:{42:980,55:520}}],
  }
  data.summary.collection_started_at = record.history[0].started_at
  data.summary.activity_version = 1
  writeSnapshot(root,target,data)
  writeFileSync(join(root,'data/activity.json'),JSON.stringify(record))
}
test('build injects identical activity into both loading paths and exposes only projected fields',t=>{
  const root = fixture(t)
  addActivity(root,'dist',snapshot())
  for(const name of ['discovery','purposes','technologies','graphUtils','similarity','integrations']) {
    copyFileSync(new URL('../src/'+name+'.js',import.meta.url),join(root,'src',name+'.js'))
  }
  const out = pack(root,'--discovery')
  assert.equal(out.status,0,out.stderr)
  const [atlas, raw] = ['atlas','graph'].map(n=>JSON.parse(readFileSync(join(root,'dist/data/'+n+'.json'))))
  assert.deepEqual(atlas.activity.rows,[['orbit/Reader','MIT',10,2,null,null,null],['sky/agent','NOASSERTION',5,0,null,null,null]])
  assert.deepEqual(raw.activity,atlas.activity)
  assert.deepEqual(raw.nodes,snapshot().repos)
  assert.ok(!Object.hasOwn(atlas.activity,'history'))
})
test('activity-aware checks reject missing, stale or inconsistent history and never touch input files', t=>{
  const root=fixture(t)
  addActivity(root,'public',snapshot())
  const before=files(root)
  const ok=pack(root,'--check')
  assert.equal(ok.status,0,ok.stderr)
  assert.deepEqual(files(root),before)
  const path = join(root,'data/activity.json')
  const data = readFileSync(path,'utf8')
  for(const invalid of [data.replace('00:02:00','00:01:00'),data.replace('980','981'),'{}',null]) {
    if (invalid === null) rmSync(path)
    else writeFileSync(path,invalid)
    const result=pack(root,'--check')
    assert.notEqual(result.status,0)
    assert.match(result.stderr,/activity/i)
  }
})

test('deployment with a legacy data day still requires one intact activity source without duplicate keys', t=>{
  const root=fixture(t)
  addActivity(root,'public',snapshot())
  const target = join(root,'public/data/summary.json')
  const summary = JSON.parse(readFileSync(target))
  delete summary.activity_version
  writeFileSync(target,JSON.stringify(summary))
  const path=join(root,'data/activity.json')
  const original=readFileSync(path,'utf8')
  assert.equal(pack(root,'--check').status,0)
  for (const invalid of [original.replace('"42":980','"42":1,"42":980'), original.replace('"version":1','"version":2,"version":1'),null]) {
    if (invalid===null) rmSync(path)
    else writeFileSync(path,invalid)
    const output=pack(root,'--check')
    assert.notEqual(output.status,0,'the production validator accepted a missing or ambiguous activity source')
    assert.match(output.stderr,/activity/i)
  }
})
