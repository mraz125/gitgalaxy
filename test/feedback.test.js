import assert from 'node:assert/strict'
import test from 'node:test'
import {facets} from '../src/discovery.js'
import * as state from '../src/viewState.js'
import { mapResults, orderResults, pageOf } from '../src/results.js'

const {parseView,viewURL} = state
test('search defaults to relevance with an explicit alternative surviving shared links', () => {
  assert.equal(parseView('').sort, 'stars')
  assert.equal(parseView('?q=langchain').sort, 'relevance')
  assert.equal(parseView('?sort=relevance').sort, 'stars')
  assert.equal(parseView('?q=langchain&sort=stars').sort, 'stars')
  assert.equal(viewURL(parseView('?q=langchain')), '/?q=langchain')
  for (const sort of ['stars','name','updated','relevance','week','month']) {
    const view = parseView('?q=langchain&sort='+sort)
    assert.equal(view.sort,sort)
    assert.deepEqual(parseView(viewURL(view).slice(1)),view)
  }
  const nodes = [{stars:10,name:'matches'}, {stars:500,name:'incidental'}]
  assert.deepEqual(orderResults({nodes},'relevance'),nodes)
  assert.equal(orderResults({nodes},'stars')[0].stars,500)
})
test('new lists have 24 results, old numbered links keep 8, sizes survive returning from detail', () => {
  assert.equal(state.pageSizeFor(parseView('')),24)
  assert.equal(state.pageSizeFor(parseView('?page=10')),8)
  assert.equal(state.pageSizeFor(parseView('?size=999')),24)
  assert.equal(state.pageSizeFor(parseView('?size=7&page=2')),8)
  const entries = Array.from({length:4380}, (_,i)=>i+1)
  for (const size of [8,24,48]) {
    const seen=[]
    const pages = Math.ceil(entries.length/size)
    for(let page=1;page<=pages;page++) {
      const view = parseView('?page='+page+'&size='+size+'&repo=org%2Fproject')
      const restored = parseView(viewURL({...view,selectedId:''}).slice(1))
      assert.equal(state.pageSizeFor(restored),size)
      const out = pageOf(entries, restored.page, state.pageSizeFor(restored))
      assert.equal(out.pages, pages)
      seen.push(...out.rows)
    }
    assert.deepEqual(seen, entries)
  }
})
test('growth sorts handle positive, negative, zero, missing and ties without mutating the map', () => {
  const nodes = [
    {name:'no baseline',stars:999},
    {name:'zero',stars:80,activity:{week:0,month:-5}},
    {name:'decline',stars:50,activity:{week:-6,month:7}},
    {name:'small',stars:30,activity:{week:8,month:2}},
    {name:'large',stars:100,activity:{week:8,month:null}},
  ]
  const rank = key => orderResults({nodes}, key).map(n=>n.name)
  assert.deepEqual(rank('week'),['large','small','zero','decline','no baseline'])
  assert.deepEqual(rank('month'),['decline','small','zero','no baseline','large'])
  assert.equal(nodes[0].name, 'no baseline')
})

test('name-only search narrows map and facets and remains shareable across sorting',()=>{
  const nodes = [
    {id:'org/langchain',name:'langchain',stars:4,topics:[],language:'Go',tags:[]},
    {id:'org/langchain-kit',name:'langchain-kit',stars:3,topics:[],language:'Python',tags:[]},
    {id:'langchain-ai/other',name:'other',stars:400,topics:[],language:'Go',tags:[]},
    {id:'other/tool',name:'tool',stars:500,topics:['langchain'],language:'Go',tags:[]},
  ].map(n=>({...n,group:'run',taskId:'local',categories:['LLM']}))
  const graph = {nodes,links:[{source:'org/langchain',target:'org/langchain-kit'},{source:'org/langchain',target:'other/tool'}]}
  assert.equal(mapResults(graph,parseView('?q=langchain'),[]).nodes.length,4)
  const view = parseView('?q=langchain&names=1&sort=updated')
  const result = mapResults(graph,view,[])
  assert.equal(view.names,true)
  assert.deepEqual(result.nodes,nodes.slice(0,2))
  assert.equal(result.nameCount,2)
  assert.deepEqual(result.links,[graph.links[0]])
  assert.equal(facets(nodes,view,[]).total,2)
  assert.deepEqual(parseView(viewURL(view).slice(1)),view)
  assert.deepEqual(parseView('?q=+++&names=1'),parseView(''))
  assert.deepEqual(parseView('?names=1'),parseView(''))
})

test('bookmark edits re-read the latest list and avoid writing to inaccessible or damaged storage',()=>{
  const old = ['local/old']
  for (const mode of ['other tab','blocked','damaged','quota','normal']){
    let value = mode==='damaged'?'[':JSON.stringify(mode==='other tab'?[...old,'other/other']:old)
    const previous=value
    const storage={getItem(){if(mode==='blocked')throw Error();return value},setItem(_,v){if(mode==='quota')throw Error();value=v}}
    const result = state.editSaved(storage,{base:old,ids:old},{add:['new/project','LOCAL/old']})
    assert.equal(result.saved,['other tab','normal'].includes(mode))
    if(!result.saved)assert.equal(value,previous)
    assert.deepEqual(result.ids,mode==='other tab'?['local/old','other/other','new/project']:['local/old','new/project'])
    const removed = state.editSaved(storage,result,{remove:'LOCAL/OLD'})
    assert.ok(!removed.ids.includes('local/old'))
    assert.ok(removed.ids.includes('new/project'))
  }
})

test('a queued storage event cannot resurrect a bookmark removed in another tab', () => {
  let raw = '["local/keep","local/old"]'
  const storage = {getItem: () => raw, setItem: (_,value) => { raw = value }}
  const previous = state.syncSaved(storage)
  raw = '["local/keep","remote/add"]'
  const changed = state.editSaved(storage,previous,{add:['new/tool']})
  assert.equal(changed.saved,true)
  assert.deepEqual(JSON.parse(raw),['local/keep','remote/add','new/tool'])
  assert.deepEqual(changed.base,changed.ids)
})

test('tab-only edits survive a storage event and are applied on recovery', () => {
  let raw = '["local/keep","local/old"]'
  let blocked = true
  const storage = {
    getItem: () => raw,
    setItem: (_,value) => { if (blocked) throw Error('quota'); raw = value },
  }
  const initial = state.syncSaved(storage)
  const added = state.editSaved(storage,initial,{add:['new/tool']})
  const edited = state.editSaved(storage,added,{remove:'LOCAL/OLD'})
  assert.equal(edited.saved,false)
  assert.deepEqual(edited.ids,['local/keep','new/tool'])
  assert.deepEqual(JSON.parse(raw),initial.ids)
  raw = '["other/new","LOCAL/old"]'
  const merged = state.syncSaved(storage,edited)
  assert.deepEqual(merged.ids,['other/new','new/tool'])
  assert.deepEqual(JSON.parse(raw),['other/new','LOCAL/old'])
  blocked = false
  const recovered = state.editSaved(storage,merged,{add:['new/NEXT']})
  assert.equal(recovered.saved,true)
  assert.deepEqual(JSON.parse(raw),['other/new','new/tool','new/NEXT'])
  raw = null
  assert.deepEqual(state.syncSaved(storage,recovered).ids,[])
})

test('an unreadable storage event does not discard pending additions or replace existing data', () => {
  let raw = null
  const storage = {getItem: () => raw, setItem: (_,value) => { raw = value }}
  const initial = state.syncSaved(storage)
  raw = '[incomplete'
  const pending = state.editSaved(storage,initial,{add:['new/tool']})
  assert.equal(pending.saved,false)
  assert.equal(raw,'[incomplete')
  assert.deepEqual(state.syncSaved(storage,pending).ids,['new/tool'])
  raw = '["other/new","NEW/TOOL"]'
  const merged = state.syncSaved(storage,pending)
  assert.deepEqual(merged.ids,['other/new','NEW/TOOL'])
  raw = '["other/new"]'
  assert.deepEqual(state.syncSaved(storage,merged).ids,['other/new'])
})
