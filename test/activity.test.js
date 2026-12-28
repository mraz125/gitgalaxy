import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { packGraph, unpackGraph } from '../src/payload.js'

const stamp = '2027-01-26T06:03:00Z'
const start = '2027-01-26T05:00:00Z'
const seven = '2027-01-18T16:00:00Z' // 19 January in Seoul
const thirty = '2026-12-27T03:00:00Z'
const current = {
  generated_at:stamp, min_stars:500, stats:{repo_count:2,link_count:0,category_count:1}, links:[],
  nodes:['a/new','b/other'].map((id, i)=>({
    id,stars:600+i,language:null,categories:['LLM'],primary_category:'LLM',
    description:'',topics:[],updated_at:stamp,homepage:null,
  })),
}
const summary = {collection_started_at:start,generated_at:stamp,activity_version:1}
const records = {
  version:1,generated_at:stamp,
  repos:{'a/new':[777,'MIT',3,0,seven],'b/other':[888,null,0,1,null]},
  history:[
    {started_at:thirty,stars:{'777':606,'888':601}},
    {started_at:seven,stars:{'777':577,'555':10000}},
    {started_at:start,stars:{'777':600,'888':601}},
  ],
}
const activity = {
  generated_at:stamp,started_at:start,first_at:thirty,week:seven,month:thirty,
  rows:[['a/new','MIT',3,0,seven,23,-6],['b/other',null,0,1,null,null,0]],
}

test('compact and full loaders keep push dates, SPDX and signed star changes without exposing history', () => {
  const packed = packGraph({...current, activity})
  assert.deepEqual(packed.activity,activity)
  const data = unpackGraph(JSON.parse(JSON.stringify(packed)))
  assert.deepEqual(data.nodes.map(n=>n.activity), [
    {license:'MIT',forks:3,open:0,pushed:seven,week:23,month:-6},
    {license:null,forks:0,open:1,pushed:null,week:null,month:0},
  ])
  assert.deepEqual(packGraph(data),packed)
  assert.ok(!Object.hasOwn(packGraph(current),'activity'))
})
test('stored activity must match identity, timestamps, values and comparison windows', () => {
  const base = {...packGraph(current),activity}
  assert.equal(unpackGraph(base).nodes.length,2)
  for(const corrupt of [
    x=>x.rows.reverse(),x=>x.rows.pop(),x=>x.rows[0].push('extra'),x=>x.rows[0][2]=-5,
    x=>x.rows[0][1]='<x>',x=>x.rows[0][3]=false,x=>x.rows[0][5]=1000,x=>x.rows[0][4]='bad',
    x=>x.week=null,x=>x.week=thirty,x=>x.started_at='unknown',x=>x.first_at=start,
    x=>x.generated_at='2031-01-01T00:00:00Z',x=>x.rows[0][6]='unknown',
  ]) {
    const copy=structuredClone(base)
    corrupt(copy.activity)
    assert.throws(()=>unpackGraph(copy), /activity/i,String(corrupt))
  }
})
test('trends join on numeric IDs across renames and use exact KST observation days only', async () => {
  const {projectActivity} = await import('../scripts/activity.mjs')
  const projected = projectActivity(current, summary, records)
  assert.deepEqual(projected, activity)
  const gap = structuredClone(records)
  gap.history[1].started_at='2027-01-18T10:00:00Z'
  const missing=projectActivity(current,summary,gap)
  assert.equal(missing.week,null)
  assert.deepEqual(missing.rows.map(r=>r[5]),[null,null])
  assert.equal(missing.rows[0][6],-6)
})
test('only a legacy snapshot can show earlier, separately dated details and never a stale trend', async () => {
  const {projectActivity} = await import('../scripts/activity.mjs')
  const generated_at='2027-01-27T01:06:00Z'
  const next = {...current, generated_at, nodes:[current.nodes[0],{...current.nodes[1],id:'new/name'}]}
  const later = {generated_at,collection_started_at:'2027-01-27T01:00:00Z'}
  assert.throws(()=>projectActivity(next,{...later,activity_version:1},records))
  const old=projectActivity(next,later,records)
  assert.equal(old.generated_at,stamp)
  assert.deepEqual(old.rows,[['a/new','MIT',3,0,seven,null,null],null])
  assert.equal(old.week,null)
  assert.equal(old.month,null)
  const migrated = unpackGraph(packGraph({...next,activity:old})).nodes
  assert.equal(migrated[0].activity,undefined, 'an old path does not establish current repository identity')
  assert.equal(migrated[0].pastActivity.license,'MIT')
  assert.equal(migrated[1].activity,undefined)
  assert.equal(migrated[1].pastActivity,undefined)
})
test('invalid histories, duplicated IDs, cross-day mismatches and extra data stop the build',async()=>{
  const {projectActivity} = await import('../scripts/activity.mjs')
  for(const corrupt of [
    x=>x.history.reverse(),x=>x.history[0].stars['777']=-5,x=>x.history[1].stars['invalid']=1,
    x=>x.history[1].started_at=start,x=>x.history[0].started_at='2026-12-01T12:00:00Z',
    x=>x.repos['a/new'][0]=888,x=>x.history.at(-1).stars['777']=599,
    x=>x.history.at(-1).stars['555']=0,x=>x.repos['c/unknown']=[999,null,1,1,null],
    x=>x.history[0].extra='unknown',x=>x.history[0].stars['777']=true,x=>x.private=true,
  ]) {
    const copy=structuredClone(records)
    corrupt(copy)
    assert.throws(()=>projectActivity(current,summary,copy),String(corrupt))
  }
})
test('daily workflow commits the observation file with the three public files and protects new inputs',()=>{
  const daily=readFileSync(new URL('../.github/workflows/daily-update.yml',import.meta.url),'utf8')
  const adds=daily.split('\n').filter(line=>line.trim().startsWith('git add --'))
  assert.equal(adds.length,2)
  for(const line of adds) {
    for(const f of ['public/data/graph.json','public/data/repos.json','public/data/summary.json','data/activity.json'])
      assert.ok(line.includes(f),f)
  }
  const guard=daily.slice(daily.indexOf('git diff --quiet HEAD'),daily.indexOf('then\n                echo "::error::Collection inputs'))
  assert.match(guard,/data\/activity\.json/)
  assert.match(guard,/scripts\/activity\.mjs/)
  assert.equal(daily.match(/cron:/g).length,1)
  assert.match(daily,/cron: '0 0 \* \* \*'/)
})
