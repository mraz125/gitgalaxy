import assert from 'node:assert/strict'
import test from 'node:test'
import * as snapshots from '../src/snapshot.js'

const base = '/gitgalaxy/'
const build = '/gitgalaxy/assets/index-123.js'
const atlas = {
  version: 1, generated_at: '2026-12-25T15:00:00Z', min_stars: 500,
  stats: { repo_count: 2, link_count: 1 },
  nodes: [
    ['test/chat', 900, 'Go', ['AI Apps'], 'AI Apps', '대화 도구', [], null, null],
    ['test/local', 750, null, ['LLM'], 'LLM', '로컬 실행', [], null, null],
  ],
  links: [[0, 1, 3.5]],
  discovery: { version: 1, generated_at: '2026-12-25T15:00:00Z', rows: [['test/chat','chat'],['test/local','local']] },
}
const request = async () => Response.json(atlas)
const prepare = (graph, discovery) => ({ ...graph, tasks: discovery?.rows.map(row => row[1]) })

test('cold visit gets the atlas without requiring persistent storage', async () => {
  const graph = await snapshots.loadSnapshot({base, request, prepare})
  assert.equal(graph.nodes[0].id, 'test/chat')
  assert.deepEqual(graph.tasks, ['chat', 'local'])
})

test('only the verified publication reaches the revisit cache, including the discovery index', async () => {
  const saved = []
  const cache = {write: async payload => saved.push(payload)}
  const graph = await snapshots.loadSnapshot({base, request, prepare, cache})
  assert.deepEqual(saved, [atlas])
  assert.deepEqual(await snapshots.restoreSnapshot({cache:{read:async()=>saved[0]},prepare}), graph)
  const bad = async () => Response.json({...atlas,links:[[0, 9, 1]]})
  await assert.rejects(snapshots.loadSnapshot({base, request:bad, prepare, cache}))
  await assert.rejects(snapshots.loadSnapshot({base, request, prepare:()=>{throw new Error('invalid discovery')}, cache}))
  assert.deepEqual(saved, [atlas])
})

test('a valid full graph fallback is cached with the same checked node fields and endpoints', async () => {
  const raw = await snapshots.loadSnapshot({base,request})
  const saved = []
  const cache = {write:async payload => saved.push(payload),read:async()=>saved[0]}
  const reply = async path => path.endsWith('atlas.json') ? Response.json({version:500}) : Response.json(raw)
  const graph = await snapshots.loadSnapshot({base,request:reply,cache})
  assert.equal(saved.length, 1)
  assert.deepEqual(graph, raw)
  assert.deepEqual(await snapshots.restoreSnapshot({cache}), raw)
})

test('the optional activity table and discovery index survive compact and full graph restores', async () => {
  const activity = {
    generated_at:atlas.generated_at,started_at:'2026-12-25T14:00:00Z',first_at:'2026-12-25T14:00:00Z',
    week:null,month:null,rows:[['test/chat','MIT',2,3,null,null,null],['test/local',null,0,2,null,null,null]],
  }
  const packed={...atlas,activity}
  const raw=await snapshots.loadSnapshot({base,request:async()=>Response.json(packed)})
  for(const compact of [true,false]){
    let saved
    const cache={write:async payload=>{saved=payload},read:async()=>saved}
    const graph=await snapshots.loadSnapshot({
      base,compact,cache,prepare,request:async()=>Response.json(compact?packed:{...raw,discovery:atlas.discovery}),
    })
    assert.deepEqual(graph.tasks,['chat','local'])
    assert.equal(graph.nodes[0].activity.license,'MIT')
    assert.deepEqual(await snapshots.restoreSnapshot({cache,prepare}),graph)
    saved.activity.rows.reverse()
    assert.equal(await snapshots.restoreSnapshot({cache,prepare}),null)
  }
})

test('invalid dates, unsupported payloads, forged paths and bad endpoints cannot become a cached graph', async () => {
  const broken = [
    {...atlas,version:99}, {...atlas,generated_at:'2099-02-10T01:00:00Z'},
    {...atlas,generated_at:'bad'}, {...atlas,generated_at:0},
    {...atlas,generated_at:'12/24/2026'}, {...atlas,generated_at:'2026-02-30T12:00:00Z'},
    {...atlas,stats:{repo_count:0,link_count:0},nodes:[],links:[]},
    {...atlas,links:[[1,-1,1]]}, {...atlas,links:[['test/local','test/chat',1]]},
    {...atlas,nodes:[atlas.nodes[0],atlas.nodes[0]]},
    {...atlas,nodes:[['../escape', ...atlas.nodes[0].slice(1)],atlas.nodes[1]]},
  ]
  for (const payload of broken) {
    const cache = {read:async()=>payload}
    assert.equal(await snapshots.restoreSnapshot({cache}), null)
  }
  const controller=new AbortController()
  const cache={read:async()=>{ controller.abort(); return atlas }}
  assert.equal(await snapshots.restoreSnapshot({cache,signal:controller.signal}),null)
})

test('failed reads and slow or failed writes leave the normal network result usable', async () => {
  const cache={read:async()=>{throw new Error('blocked')},write:async()=>{throw new Error('quota')}}
  assert.equal(await snapshots.restoreSnapshot({cache}), null)
  assert.equal((await snapshots.loadSnapshot({base,request,cache})).nodes.length, 2)
  cache.write=()=>new Promise(()=>{})
  assert.equal((await snapshots.loadSnapshot({base,request,cache})).nodes.length, 2)
})

async function fixture() {
  const {createSnapshotCache} = await import('../src/snapshotCache.js')
  const items = new Map(), metadata = new Map()
  const storage = {getItem:key=>metadata.get(key), setItem:(k,v)=>metadata.set(k,v)}
  const records = {
    read:async key=>items.get(key),
    write:async(key,value)=>{items.set(key, value);return true},
  }
  const create = options => createSnapshotCache({base,build,storage,records,...options})
  const cache=create()
  await cache.write(atlas)
  assert.equal(items.size,1)
  return {cache,items,create,metadata}
}

test('path, build and checksum isolate one publication and detect valid-looking substitutions', async () => {
  const {cache,items,create}=await fixture()
  assert.deepEqual(await cache.read(), atlas)
  assert.equal(await create({base:'/other/'}).read(),null)
  assert.equal(await create({build:'/gitgalaxy/assets/index-old.js'}).read(),null)
  const record=[...items.values()][0]
  record.body=record.body.replaceAll('test/chat','fake/chat')
  assert.equal(await cache.read(),null)
  await cache.write(atlas)
  assert.deepEqual(await cache.read(),atlas)
  assert.equal(items.size,1)
})

test('a blocked or hanging database never delays a cold visit or replaces a live result later', async () => {
  const {create}=await fixture()
  const cache=create({records:{read:()=>new Promise(()=>{})},timeoutMs:10})
  assert.equal(await cache.read(),null)
  const blocked=create({storage:{getItem(){throw new Error('blocked')}}})
  assert.equal(await blocked.read(),null)
  await blocked.write(atlas)
})
