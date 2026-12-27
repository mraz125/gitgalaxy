import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadSnapshot } from '../src/snapshot.js'
import { packGraph } from '../src/payload.js'
import { prepareDiscovery, packDiscovery, recommendations, facets, taskSuggestions } from '../src/discovery.js'
import { getSearchMatches } from '../src/graphUtils.js'
import { parseView, viewURL, DEFAULT_VIEW } from '../src/viewState.js'
import { mapResults } from '../src/results.js'

const source = JSON.parse(readFileSync(new URL('../public/data/graph.json',import.meta.url)))
const atlas = packGraph(source)
const index = packDiscovery(source.nodes, source.generated_at)
const graph = prepareDiscovery(source, index)
const ids = nodes => nodes.map(n => n.id)
const ol = 'ollama/ollama', ui = 'open-webui/open-webui'
const byId = id => graph.nodes.find(n=>n.id===id)
const tool = (id, description, topics=[], stars=1000) => {
  const [owner, name] = id.split('/')
  return {id, owner, name, description, topics, stars, language:'Go', categories:[]}
}

test('the published corpus uses one job, composable techniques, and truthful reasons', () => {
  assert.deepEqual(ids(source.nodes),ids(graph.nodes))
  assert.equal(graph.nodes.length,source.stats.repo_count)
  assert.equal(graph.stats.link_count,graph.links.length)
  assert.ok(graph.nodes.every(n=>n.purpose && n.task && Array.isArray(n.tags)))
  const originals=new Set(source.nodes)
  assert.ok(graph.nodes.every(n=>!originals.has(n)))
  assert.ok(graph.nodes.every(n=>new Set(n.tags).size===n.tags.length))
  const known=new Set(ids(graph.nodes))
  const unique=new Set()
  for(const e of graph.links) {
    const pair=[e.source,e.target].sort().join('/')
    assert.ok(!unique.has(pair))
    unique.add(pair)
    assert.ok(e.source!==e.target && known.has(e.source) && known.has(e.target))
    assert.ok(['similar','together'].includes(e.kind))
    assert.ok(e.weight>0 && e.reason?.trim())
    if(e.kind==='together') assert.ok(e.quote && byId(e.source).description.includes(e.quote))
  }
})

test('the named reference tools can be found by job and Korean phrases when present', () => {
  for(const [q,entries] of [
    ['로컬에서 모델 실행',[ol,'ggml-org/llama.cpp']],
    ['PDF에서 글자 추출',['PaddlePaddle/PaddleOCR','docling-project/docling']],
    ['웹사이트 수집',['D4Vinci/Scrapling','firecrawl/firecrawl']],
    ['음성을 텍스트로',['ggml-org/whisper.cpp','SYSTRAN/faster-whisper']],
    ['대화 화면',[ui,'LibreChat-AI/LibreChat']],
  ]) {
    const hits=ids(getSearchMatches(graph.nodes,q,Infinity))
    for(const id of entries) if (byId(id)) assert.ok(hits.includes(id),q+' '+id)
  }
  if (byId(ol)) assert.deepEqual(ids(getSearchMatches(graph.nodes,'https://github.com/ollama/ollama/tree/main')), [ol])
})

test('updated descriptions can add or retire a cross-purpose companion', () => {
  const runtime=tool(ol,'Run local models.')
  const chat=tool(ui,'A chat UI. Supports Ollama.', ['llm','mcp'])
  const snapshot=prepareDiscovery({nodes:[runtime, chat]})
  const companions=recommendations(snapshot,ol,'together')
  assert.ok(companions.some(r=>r.node.id===ui && r.quote.includes('Ollama')))
  assert.ok(recommendations(snapshot,ui,'together').some(r=>r.node.id===ol))
  assert.ok(!recommendations(snapshot,ol,'similar').some(r=>r.node.id===ui))
  const next=prepareDiscovery({nodes:[runtime,{...chat,description:'A chat UI.'}]})
  assert.deepEqual(recommendations(next,ol,'together'),[])
})

test('a purpose, technology intersection, language, stars and saves compose; counts follow facets', () => {
  const view={...DEFAULT_VIEW,task:'chat',tags:['LLM','MCP'],minStars:500}
  const hits=mapResults(graph,view,[]).nodes
  const expected=graph.nodes.filter(n=>n.taskId==='chat' && n.tags.includes('LLM') && n.tags.includes('MCP') && n.stars>=500)
  assert.deepEqual(ids(hits),ids(expected))
  const fixture=prepareDiscovery({nodes:[
    tool(ui,'A chat UI.',['llm','mcp']), tool('demo/chat','A chat UI.',['llm']),
    tool('new/tiny','A chat UI.',['llm','mcp'],1),
  ]})
  assert.deepEqual(ids(mapResults(fixture,view,[]).nodes),[ui])
  const catalog=facets(graph.nodes,view,[])
  assert.equal(catalog.total,hits.length)
  for(const [name,count] of catalog.tags) assert.equal(count,hits.filter(n=>n.tags.includes(name)).length)
  for(const [id,count] of catalog.tasks) assert.equal(count,mapResults(graph,{...view,task:id},[]).nodes.length)
  assert.deepEqual(ids(mapResults(fixture,{...view,language:'Go',saved:true},[ui]).nodes),[ui])
  assert.deepEqual(ids(mapResults(fixture,{...view,language:'Rust',saved:true},[ui]).nodes),[])
  const old={...DEFAULT_VIEW,category:'RAG'}
  assert.deepEqual(ids(mapResults(graph,old,[]).nodes),ids(source.nodes.filter(n=>n.categories.includes('RAG'))))
})

test('new filters, relation view and existing links survive a URL round trip', () => {
  const view={...DEFAULT_VIEW,task:'local',tags:['LLM','GGUF'],selectedId:ol,rel:'together'}
  const link=viewURL(view,'/gitgalaxy/')
  assert.deepEqual(parseView(new URL(link,'https://example.org').search),view)
  assert.equal(parseView('?purpose=data').purpose,'data')
  assert.equal(parseView('?task=crawl').task,'crawl')
  assert.deepEqual(parseView('?task=unknown&purpose=bogus&tag=oops&rel=together'),DEFAULT_VIEW)
  assert.deepEqual(parseView('?tag=RAG&tag=RAG&tag=LLM').tags,['RAG','LLM'])
  assert.equal(parseView('?category=AI+Apps').category,'AI Apps')
})

test('compact, legacy and fallback loads derive equivalent discovery without extra requests', async () => {
  async function read(variant) {
    return loadSnapshot({ base:'/',prepare:prepareDiscovery, request:async name=>{
      if (name.endsWith('atlas.json')) return Response.json(variant)
      return Response.json(source)
    }})
  }
  const compact=await read({...atlas,discovery:index})
  const digest=({nodes,links})=>[nodes.map(n=>[n.id,n.purpose,n.task,n.tags]),links]
  assert.deepEqual(digest(compact),digest(graph))
  assert.deepEqual(digest(await read({...atlas,discovery:{version:0}})),digest(graph))
  assert.deepEqual(digest(await read({version:999})),digest(graph))
  const unrelated=structuredClone(index)
  unrelated.rows.reverse()
  assert.deepEqual(digest(prepareDiscovery(source,unrelated)),digest(graph))
})

test('task suggestions stay separate from named companions and skip empty destinations', () => {
  const counts = new Map([['local',2],['chat',12],['rag',3],['gateway',0],['ocr',1]])
  assert.deepEqual(taskSuggestions('local', counts), ['chat','rag'])
  assert.ok(taskSuggestions('ocr', counts).includes('rag'))
  assert.deepEqual(taskSuggestions('other', counts), [])
  assert.deepEqual(taskSuggestions('local', new Map()), [])
  assert.equal(graph.tasks.get('local')||0,graph.nodes.filter(n=>n.taskId==='local').length)
})

test('changing an old category to a purpose previews the resulting count', () => {
  const view={...DEFAULT_VIEW,category:'RAG',language:'Python'}
  const catalog=facets(graph.nodes,view,[])
  assert.equal(catalog.allPurposes,graph.nodes.filter(n=>n.language==='Python').length)
  assert.equal(catalog.total,mapResults(graph,view,[]).nodes.length)
  assert.equal(catalog.tasks.get('ocr'),mapResults(graph,{...view,category:'All',task:'ocr'},[]).nodes.length)
})

test('a previous day’s index cannot override a new job for the same ID', () => {
  const before=tool('demo/sample','Optical character recognition.',['ocr'])
  const after=tool('demo/sample','Speech recognition toolkit.',['speech-to-text'])
  const old=packDiscovery([before],'2026-12-26T00:00:00Z')
  const current={nodes:[after], generated_at:'2026-12-27T00:00:00Z'}
  assert.equal(old.rows[0][1],'ocr')
  assert.equal(prepareDiscovery(current, old).nodes[0].taskId,'stt')
  assert.deepEqual(prepareDiscovery(current, old),prepareDiscovery(current))
})

test('the companion filter finds both directions and composes with a job and tags', () => {
  const nodes = [
    tool(ol,'Local LLM inference.'), tool(ui,'LLM chat UI. Supports Ollama.'),
    tool('ggml-org/llama.cpp','Local LLM inference.'),
    tool('demo/study','A tutorial about Ollama.'),
  ]
  const data=prepareDiscovery({nodes})
  const view={...DEFAULT_VIEW,linked:true}
  const list=mapResults(data,view,[])
  assert.deepEqual(ids(list.nodes),[ol,ui])
  assert.equal(list.links.length,1)
  assert.equal(list.links[0].kind,'together')
  assert.equal(list.nodes[0].companions,1)
  assert.equal(list.nodes[1].companions,1)
  const scoped={...view,task:'local',tags:['LLM']}
  assert.deepEqual(ids(mapResults(data,scoped,[]).nodes),[ol])
  assert.equal(facets(data.nodes,scoped,[]).total,1)
  assert.equal(facets(data.nodes,scoped,[]).tasks.get('chat'),1)
  assert.deepEqual(parseView(viewURL(scoped).slice(1)),scoped)
  assert.deepEqual(parseView('?linked=maybe'),DEFAULT_VIEW)
  assert.deepEqual(ids(mapResults(data,DEFAULT_VIEW,[]).nodes),ids(nodes))
})

test('tied recommendations show more widely used projects before alphabetical IDs', () => {
  const nodes=[tool(ol,''),tool('a/small','',[],10),tool('z/large','',[],300)]
  const links=nodes.slice(1).map(n=>({source:ol,target:n.id,kind:'similar',weight:2}))
  assert.deepEqual(recommendations({nodes,links},ol,'similar').map(r=>r.node.id),['z/large','a/small'])
})

test('a stated secondary job is searchable without changing the main colour or counting a benchmark', () => {
  const nodes=[
    tool('demo/meeting','AI meeting note taker with on-device speech recognition.',['transcription']),
    tool('demo/notes','AI knowledge base. Collect PDFs and notes. Summarize, chat with citations.',['knowledge-base']),
    tool('demo/evaluation','Benchmark for summarizing short documents.',['summarization','evaluation']),
    tool('demo/slides','Create slide decks and presentations.',['ppt']),
    tool('demo/translate','OCR and translation software.',['translation']),
    tool('demo/writer','AI writing assistant.',['writing']),
  ]
  const data=prepareDiscovery({nodes})
  assert.equal(data.nodes[1].taskId,'rag')
  assert.equal(data.nodes[1].purpose,'검색·데이터')
  const catalog=facets(data.nodes,DEFAULT_VIEW,[])
  for(const [query,task,expected] of [['문서 요약','summary','demo/notes'],['회의록','meeting','demo/meeting'],
    ['발표 자료','slides','demo/slides'],['번역','translate','demo/translate'],['글쓰기','write','demo/writer']]){
    assert.deepEqual(ids(getSearchMatches(data.nodes,query,Infinity)),[expected],query)
    assert.deepEqual(ids(mapResults(data,{...DEFAULT_VIEW,task},[]).nodes),[expected])
    assert.equal(catalog.tasks.get(task),1)
  }
  assert.equal(catalog.tasks.get('stt'),1)
  assert.equal(catalog.tasks.get('ocr'),1)
  assert.equal([...catalog.groups.values()].reduce((a,b)=>a+b),nodes.length)
})

test('a role plus explicit technology narrows discovery and does not match a legacy query label alone', () => {
  const nodes=[
    tool('demo/llm-bench','Large language model benchmark.',['llm']),
    tool('demo/image-bench','Image model benchmark.',['image-generation']),
    {...tool('demo/generic','A widget.'),categories:['LLM','RAG']},
  ]
  const data=prepareDiscovery({nodes})
  assert.deepEqual(ids(getSearchMatches(data.nodes,'LLM 평가',Infinity)),['demo/llm-bench'])
  assert.deepEqual(ids(getSearchMatches(data.nodes,'RAG',Infinity)),[])
  assert.deepEqual(ids(mapResults(data,{...DEFAULT_VIEW,category:'RAG'},[]).nodes),['demo/generic'])
})

test('an exact task search stays focused when the same words also name a broad technology', () => {
  const data=prepareDiscovery({nodes:[
    tool('demo/recognition','Speech recognition toolkit.'),
    tool('demo/guide','A tutorial on speech recognition.'),
    tool('demo/unsafe','A knowledge base. Will summarize documents in a future version.'),
  ]})
  assert.deepEqual(ids(getSearchMatches(data.nodes,'음성 인식',Infinity)),['demo/recognition'])
  assert.deepEqual(ids(getSearchMatches(data.nodes,'문서 요약',Infinity)),[])
  assert.equal(data.nodes[1].taskId,'course')
})

test('outlier text is preserved for reading without creating ungrounded tools and companion claims', () => {
  const spam=tool('demo/index','Supports Ollama. Speech recognition. ' + 'OCR RAG MCP Whisper PyTorch '.repeat(270))
  const concise=tool('demo/client','OCR using PyTorch. Supports Ollama.')
  const nodes=[spam,concise,tool(ol,'Run a model locally.')]
  const result=prepareDiscovery({nodes})
  assert.equal(result.nodes[0].description,spam.description)
  assert.equal(result.nodes[0].taskId,'other')
  assert.deepEqual(result.nodes[0].tags,[])
  assert.equal(result.nodes[0].companions,0)
  assert.equal(result.nodes[1].companions,1)
  assert.deepEqual(ids(mapResults(result,{...DEFAULT_VIEW,tags:['OCR','PyTorch']},[]).nodes),['demo/client'])
})

test('known short technical terms do not match unrelated substrings', () => {
  const nodes=[
    tool('demo/storage','An SDK for app development.',['storage']),
    tool('demo/assistant','Retrieval augmented generation toolkit.',['rag']),
    tool('demo/socratic','A writing assistant.'),
    tool('demo/pages','Optical character recognition.',['ocr']),
    tool('demo/democratic','A website.',['democracy']),
  ]
  const data=prepareDiscovery({nodes})
  assert.deepEqual(ids(getSearchMatches(data.nodes,'RAG',Infinity)),['demo/assistant'])
  assert.deepEqual(ids(getSearchMatches(data.nodes,'ocr',Infinity)),['demo/pages'])
  assert.deepEqual(ids(getSearchMatches(data.nodes,'demo/storage',Infinity)),['demo/storage'])
  assert.deepEqual(ids(getSearchMatches(data.nodes,'socrat',Infinity)),['demo/socratic'])
})
