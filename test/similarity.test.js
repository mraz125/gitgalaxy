import test from 'node:test'
import assert from 'node:assert/strict'
import { similarLinks } from '../src/similarity.js'

function tool(id, task, topics = [], description = '') {
  return { id, name: id.split('/')[1], task, topics, description, tags: [], language: 'Python', stars: 500 }
}

function pair(a, b) {
  const links = similarLinks([a, b])
  assert.equal(links.length, 1, `${a.id} ↔ ${b.id}`)
  const [edge] = links
  assert.deepEqual([edge.source, edge.target], [a.id, b.id].sort())
  assert.ok(Number.isFinite(edge.weight) && edge.weight > 0)
  assert.ok(edge.reason.includes(a.task) && !/[\r\n]/.test(edge.reason))
  return edge
}

test('alternate runtimes and serving engines are found without matching languages or literal topics', () => {
  const ollama = tool('ollama/ollama', '로컬 모델 실행', ['llm', 'ollama'], 'Get up and running with Gemma and other models.')
  const llama = tool('ggml-org/llama.cpp', '로컬 모델 실행', ['ggml'], 'LLM inference in C/C++')
  pair({ ...ollama, language: 'Go' }, { ...llama, language: 'C++' })
  const engines = [
    tool('vllm-project/vllm', '모델 서빙', ['llm-serving', 'cuda'], 'An inference and serving engine for LLMs'),
    tool('sgl-project/sglang', '모델 서빙', ['inference', 'cuda'], 'Serving framework for large language models.'),
    tool('InternLM/lmdeploy', '모델 서빙', ['llm-inference'], 'A toolkit for deploying and serving LLMs.'),
  ]
  assert.equal(similarLinks(engines).length, 3)
})

test('task-specific common evidence is reflected in the reason, even across broad categories', () => {
  const web = tool('open-webui/open-webui', '대화 화면', ['llm-ui', 'ollama', 'self-hosted'])
  const libre = tool('LibreChat-AI/LibreChat', '대화 화면', ['llm-ui', 'mcp', 'ollama'])
  pair({ ...web, purpose: '대화·검색' }, { ...libre, purpose: '에이전트' })
  const transcribe = tool('m-bain/whisperX', '음성 인식', ['whisper', 'speech-recognition'])
  const cpp = tool('ggml-org/whisper.cpp', '음성 인식', ['whisper', 'speech-to-text'])
  assert.match(pair(transcribe, cpp).reason, /whisper/i)
  pair(cpp, tool('SYSTRAN/faster-whisper', '음성 인식', ['whisper']))
  pair(tool('milvus-io/milvus', '벡터 검색', ['vector-database']), tool('epsilla-cloud/vectordb', '벡터 검색', ['vector-database']))
  pair(tool('Arize-ai/phoenix', '추적·모니터링', ['ai-observability']), tool('langfuse/langfuse', '추적·모니터링', ['llm-observability']))
})

test('broad labels, generic terms, language, popularity and unclassified tasks never suffice', () => {
  const generic = ['ai', 'llm', 'llms', 'agents', 'ai-agents', 'agent', 'python', 'machine-learning', 'deep-learning', 'pytorch', 'open-source', 'openai']
  const a = { ...tool('a/code', '코드 작성', generic), purpose: '도구', tags: ['AI', 'LLM'], stars: 200000 }
  const b = { ...a, id: 'b/code' }
  assert.deepEqual(similarLinks([a, b]), [])
  for (const task of ['기타', '', undefined]) {
    assert.deepEqual(similarLinks([{ ...a, task, tags: ['Whisper'] }, { ...b, task, tags: ['Whisper'] }]), [])
  }
  assert.deepEqual(similarLinks([]), [])
})

test('learning resources and different uses stay out of the tool recommendations', () => {
  const web = tool('open-webui/open-webui', '대화 화면', ['llm-ui', 'ollama'])
  for (const other of [
    tool('WangRongsheng/awesome-LLM-resources', '대화 화면', ['awesome-list', 'llm-ui', 'ollama']),
    tool('sample/course', '대화 화면', ['llm-ui'], 'Step-by-step tutorial on building a chat UI'),
    tool('sample/model', '로컬 모델 실행', ['llm-ui', 'ollama']),
    tool('travisvn/openai-edge-tts', '음성 합성', ['llm-ui', 'ollama']),
  ]) assert.deepEqual(similarLinks([web, other]), [])
  const art = tool('Comfy-Org/ComfyUI', '이미지 생성', ['stable-diffusion', 'pytorch'])
  const book = tool('rasbt/reasoning-from-scratch', '이미지 생성', ['stable-diffusion', 'pytorch'], 'Implement an LLM from scratch, step by step')
  assert.deepEqual(similarLinks([art, book]), [])
  pair(art, tool('AUTOMATIC1111/stable-diffusion-webui', '이미지 생성', ['stable-diffusion']))
})

test('one technology earns credit once even if it recurs in tags, topics and keywords', () => {
  const a = tool('test/a', 'PDF·글자 추출', ['ocr'])
  const b = tool('test/b', 'PDF·글자 추출', ['ocr'])
  const repeat = node => ({ ...node, topics: ['OCR', 'ocr'], tags: ['OCR', 'OCR'], keywords: ['ocr'], stars: 100000, language: 'Dart' })
  assert.equal(pair(a, b).weight, pair(repeat(a), repeat(b)).weight)
  pair({ ...a, topics: [], tags: ['OCR'] }, b)
})

test('top ten per repository are merged, with stable ties, stronger evidence first and no input edits', () => {
  const nodes = Array.from('ABCDEFGHIJKLM', name => tool('test/' + name, 'PDF·글자 추출', ['ocr']))
  const snapshot = structuredClone(nodes)
  const links = similarLinks(nodes)
  assert.deepEqual(nodes, snapshot)
  assert.deepEqual(links, similarLinks([...nodes].reverse()))
  // A through J are preferred. Each of K,L,M still chooses those ten.
  assert.equal(links.length, 75)
  assert.equal(links.filter(e => e.source === 'test/A').length, 12)
  assert.ok(links.every(e => e.source < e.target && e.source < 'test/K'))
  assert.equal(new Set(links.map(e => e.source + ':' + e.target)).size, links.length)
  nodes[11].tags = nodes[12].tags = ['Tesseract']
  const better = similarLinks(nodes).find(e => e.source === 'test/L' && e.target === 'test/M')
  assert.ok(better && better.weight > links[0].weight)
  assert.match(better.reason, /tesseract/i)
})

test('stale GitHub topics cannot reinstate explicitly excluded technologies', () => {
  const on = tool('lab/scanner', 'PDF·글자 추출', ['ocr'])
  const off = tool('lab/parser', 'PDF·글자 추출', ['ocr'], 'An OCR-free layout parser.')
  assert.deepEqual(similarLinks([on, off]), [])
  const base = tool('lab/chat', '대화 화면', ['ollama'])
  const alt = tool('lab/widget', '대화 화면', ['ollama'], 'Uses vLLM instead of Ollama.')
  assert.deepEqual(similarLinks([base, alt]), [])
})

test('engine recommendations survive a crowded field of clients and bindings for the same runtime', () => {
  const local = '로컬 모델 실행'
  const first = { ...tool('ollama/ollama', local, ['ollama'], 'Get up and running with Gemma and other models.'), tags: ['Ollama', '로컬 추론'] }
  const second = { ...tool('ggml-org/llama.cpp', local, ['ggml'], 'LLM inference in C/C++'), tags: ['llama.cpp', '로컬 추론'] }
  const clients = Array.from({ length: 15 }, (_, index) => ({
    ...tool('app/ui-' + index, local, [], 'Chat app for a local LLM with bindings for llama.cpp and Ollama.'),
    tags: ['Ollama', 'llama.cpp', '로컬 추론'],
  }))
  const links = similarLinks([...clients, first, second])
  assert.ok(links.some(e => e.source === second.id && e.target === first.id))
  assert.ok(!links.some(e => e.source.startsWith('app/') && !e.target.startsWith('app/')))
})

test('model serving frameworks are closer to one another than their optional GPU plugins', () => {
  const task = '모델 서빙'
  const vllm = { ...tool('vllm-project/vllm', task, [], 'A high-throughput inference and serving engine for LLMs'), tags: ['CUDA', 'vLLM', '모델 서빙'] }
  const sglang = { ...tool('sgl-project/sglang', task, [], 'Serving framework for large language models.'), tags: ['CUDA', '확산 모델'] }
  const plugin = { ...tool('tools/turbo', task, [], 'Optional CUDA plugin for a vLLM inference server.'), tags: ['CUDA', 'vLLM', '모델 서빙'] }
  const result = similarLinks([vllm, sglang, plugin])
  assert.deepEqual(result.map(e => [e.source, e.target]), [[sglang.id, vllm.id]])
})

test('concrete document, database and observability uses survive sparse or incidental tags', () => {
  const doc = tool('docling-project/docling', 'PDF·글자 추출', ['document-parser', 'document-parsing', 'pdf'])
  const ocr = tool('PaddlePaddle/PaddleOCR', 'PDF·글자 추출', ['ocr', 'document-parsing', 'pdf-parser'])
  assert.match(pair(ocr, doc).reason, /문서/)
  const observability = tool('langfuse/langfuse', '추적·모니터링', ['llm-observability'], 'AI engineering platform built on OpenTelemetry.')
  pair(observability, tool('Arize-ai/phoenix', '추적·모니터링', ['ai-observability']))
  const database = tool('a/db', '벡터 검색', ['vector-database'], 'High-performance vector database.')
  const store = tool('b/db', '벡터 검색', ['vector-database'], 'An embeddable vector database for Go.')
  const app = tool('app/memory', '벡터 검색', ['vector-database'], 'An app using a local vector database.')
  assert.deepEqual(similarLinks([database, store, app]).map(e => [e.source, e.target]), [[database.id, store.id]])
})

test('an educational collection of projects does not compete with an application', () => {
  const guide = tool('lab/examples', 'PDF·글자 추출', ['ocr'], 'A curated collection of practical AI projects implementing OCR.')
  assert.deepEqual(similarLinks([guide, tool('lab/extract', 'PDF·글자 추출', ['ocr'])]), [])
})

test('a common protocol alone does not substitute for evidence of a shared operation', () => {
  const connect = (id, topic) => ({
    ...tool(id, '외부 도구 연결', ['mcp-server', topic]), tags: ['MCP'],
  })
  const one = connect('a/browser', 'playwright')
  const two = connect('b/browser', 'playwright')
  const three = connect('c/db', 'postgresql')
  assert.deepEqual(similarLinks([one, two, three]).map(e => [e.source, e.target]), [[one.id, two.id]])
})

test('shared document parsing ranks ahead of a shared generic stack', () => {
  const task = 'PDF·글자 추출'
  const first = { ...tool('scan/a', task, ['document-parsing', 'ocr']), tags: ['OCR','RAG'] }
  const second = tool('parse/b', task, ['document-parser'])
  const other = { ...tool('other/c', task, ['ocr']), tags: ['OCR','RAG'] }
  const nodes = [first, second, other, ...Array.from({length: 12}, (_,i) => tool('scan/extra' + i, task, ['ocr']))]
  const links = similarLinks(nodes)
  const score = id => links.find(e => [e.source, e.target].includes(first.id) && [e.source, e.target].includes(id))?.weight
  assert.ok(score(second.id) > score(other.id))
})

test('MCP endpoints need compatible roles and a specific shared target', () => {
  const mcp = (id, description, topics = []) => ({ ...tool(id, '외부 도구 연결', topics, description), tags: ['MCP'] })
  const a = mcp('one/addon', 'MCP server for interfacing with the Godot game engine.')
  const b = mcp('two/addon', 'Production-grade MCP server and AI tools for the Godot engine.')
  const client = mcp('three/client', 'MCP client for the Godot game engine.')
  const c = mcp('four/addon', 'A database MCP server for PostgreSQL.')
  assert.deepEqual(similarLinks([a,b,c,client]).map(e => [e.source, e.target]), [[a.id,b.id]])
  assert.match(pair(a,b).reason, /Godot/)
  pair(c, mcp('other/sql', 'Postgres connector', ['mcp-server']))
  pair(mcp('first/builder', 'Build MCP servers and clients.'), mcp('second/sdk', 'Framework for creating MCP servers'))
})

test('specific work matches across descriptions and topics, without using names as evidence', () => {
  const examples = [
    ['UI 디자인', 'An AI skill for building UI/UX', ['agent-skills','design'], ''],
    ['코드 작성', 'An AI coding agent for your terminal', ['cli','ai-agents'], ''],
    ['스킬·확장', 'A skill for Claude Code', ['claude-code-skills'], ''],
    ['에이전트 개발', 'Framework for orchestrating autonomous AI agents.', ['agents','framework'], 'Build resilient agents.'],
    ['성능 평가', 'Framework for evaluating LLMs', ['evaluation-framework'], 'A framework for few-shot evaluation of language models.'],
    ['작업 자동화', 'Build agentic workflows.', ['workflow-automation'], ''],
    ['API 연결·라우팅', 'A gateway for LLM APIs', ['llm-gateway'], ''],
    ['웹 수집', 'A hosted web scraping and extraction API', ['web-crawler'], ''],
  ]
  for (const [task, description, topics, next] of examples) {
    pair(tool('one/first', task, [], description), tool('two/second', task, topics, next))
  }
  const code = tool('one/claude-code-skills','스킬·확장')
  const skills = tool('two/claude-code-skills','스킬·확장')
  assert.deepEqual(similarLinks([code, skills]), [])
  assert.deepEqual(similarLinks([{...code, description:'Skills for Claude Code.'}, {...skills, description:'Skills for Codex.'}]), [])
})

test('incidental pricing language and unrelated exclusions do not erase a positive target', () => {
  const a = tool('one/mcp', '외부 도구 연결', ['godot','mcp'], 'MCP server for the Godot game engine.')
  const b = tool('two/mcp', '외부 도구 연결', ['godot','mcp'], 'MCP server and AI tools for the Godot engine. Totally free and fun.')
  pair(a, b)
  pair(tool('one/scraper', '웹 수집', ['web-crawler']), tool('two/scraper', '웹 수집', [], 'Hosted web scraping API. Free API key, no card.'))
  const ocr = { ...tool('lab/scan', 'PDF·글자 추출', ['ocr']), tags: ['OCR'] }
  const off = { ...tool('lab/no-ocr', 'PDF·글자 추출', ['ocr'], 'An OCR-free layout parser.'), tags: ['OCR'] }
  assert.deepEqual(similarLinks([ocr, off]), [])
})

test('generic CLI projects are not treated as terminal coding agents', () => {
  const first = tool('dev/a', '코드 작성', ['cli'])
  const second = tool('dev/b', '코드 작성', ['cli'])
  assert.deepEqual(similarLinks([first, second]), [])
})

test('reasons name the shared endpoint role and target rather than just a protocol', () => {
  const task = '외부 도구 연결'
  for (const [type, word] of [['server', '서버'], ['client', '클라이언트']]) {
    const a = tool('sample/a', task, ['mcp-' + type, 'postgresql'])
    const b = tool('sample/b', task, [], 'Postgres MCP ' + type)
    const { reason } = pair(a, b)
    assert.ok(reason.includes(word) && reason.includes('PostgreSQL'))
  }
})

test('language model runtimes rank above generic local engines for another kind of model', () => {
  const runtime = (id, description, tags) => ({...tool(id, '로컬 모델 실행', [], description), tags})
  const a = runtime('a/local', 'LLM inference on CPU.', ['LLM', '로컬 추론'])
  const b = runtime('b/infer', 'Run models on your laptop.', ['LLM','로컬 추론'])
  const c = runtime('c/infer', 'Offline inference engine for visual art.', ['이미지','로컬 추론'])
  const links = similarLinks([a,b,c])
  assert.ok(links.find(e=>e.source===a.id&&e.target===b.id).weight > links.find(e=>e.source===a.id&&e.target===c.id).weight)
})

test('an image-generation interface is not a stack installer, benchmark opponent, or science notebook', () => {
  const task = '이미지 생성'
  const app = { ...tool('image/graph', task, ['stable-diffusion'], 'Modular diffusion model GUI, API and backend with local inference.'), tags: ['확산 모델', '로컬 추론'] }
  const other = tool('image/studio', task, ['stable-diffusion'], 'Stable Diffusion web UI')
  const unrelated = [
    { ...tool('host/stack', task, ['local-llm'], 'One-command installer for a self-hosted AI stack including the drawing app.'), tags: ['로컬 추론'] },
    { ...tool('research/autoregressive', task, ['diffusion', 'diffusion-models'], 'Autoregressive Model Beats Diffusion: scalable image generation.'), tags: ['확산 모델'] },
    { ...tool('lab/samples', task, ['jupyter-notebooks', 'protein-design'], 'Colab Notebooks covering deep learning tools for biomolecular structure prediction and design.'), tags: ['확산 모델'] },
    tool('vendor/package', task, ['stable-diffusion'], 'Multi-platform Package Manager for Stable Diffusion'),
    tool('learn/fit', task, ['stable-diffusion'], 'LoRA training scripts and GUI for a diffusion model'),
    { ...tool('generic/helper', task, ['local-llm']), tags: ['로컬 추론'] },
  ]
  const related = similarLinks([app,other,...unrelated]).filter(e => [e.source, e.target].includes(app.id))
  assert.deepEqual(related.map(e => [e.source, e.target]), [[app.id, other.id]])
  assert.match(related[0].reason, /확산 모델/)
})

test('a comparison cannot reinstate a competing technology from tags or topics', () => {
  const model = description => ({ ...tool('model/one', '이미지 생성', ['diffusion', 'stable-diffusion'], description), tags:['확산 모델'] })
  const baseline = { ...model('Latent diffusion model for images.'), id: 'model/two' }
  for (const text of ['Autoregressive model beats Diffusion.', 'Architecture outperforms Stable Diffusion.', 'A faster alternative to diffusion.']) {
    assert.deepEqual(similarLinks([model(text), baseline]), [], text)
  }
  pair(model('A diffusion model beats an autoregressive baseline.'), baseline)
})

test('resource sharing and framework lists do not become coding agents or RAG tools', () => {
  const coding = description => ({...tool('app/cli','코드 작성',['cli','ai-agents','coding-agent'],description),tags:['MCP']})
  const registry = { ...coding('Share and discover coding agent resources across your team.'), id:'lab/registry', topics:['cli-tool','registry','claude-code'] }
  assert.deepEqual(similarLinks([coding('AI coding agent for the terminal'),registry]),[])
  const rag = description => ({...tool('lab/rag','문서 검색·질의응답',['rag'],description),tags:['RAG']})
  const list = { ...rag('A community-driven collection of RAG frameworks, projects, and resources.'), id:'lab/list' }
  assert.deepEqual(similarLinks([rag('Ask questions of your own documents.'),list]),[])
})

test('gateways for MCP servers are proxies, and do not advertise themselves as the servers', () => {
  const proxy = (id,description) => ({ ...tool(id, '외부 도구 연결', ['mcp', 'kubernetes'], description), tags:['MCP'] })
  const first = proxy('one/edge','MCP Gateway is a reverse proxy and management layer for MCP servers')
  const second = proxy('two/edge','Next generation agentic proxy for AI agents and MCP servers')
  const server = proxy('third/api','MCP server for controlling Kubernetes.')
  const result = similarLinks([first,second,server])
  assert.deepEqual(result.map(e => [e.source, e.target]), [[first.id, second.id]])
  assert.match(result[0].reason, /프록시|게이트웨이/)
  assert.doesNotMatch(result[0].reason, /MCP 서버입니다/)
})

test('reasons include common model evidence and omit unshared model names', () => {
  const local = (id,topics) => ({ ...tool(id, '로컬 모델 실행', topics, 'Run large language models locally.'), tags:['LLM','로컬 추론'] })
  const a = local('one/engine',['qwen','gemma','mistral','deepseek'])
  const b = local('two/runner',['qwen','gemma'])
  const c = local('three/client',['mistral'])
  assert.match(pair(a,b).reason, /Qwen|Gemma/)
  assert.doesNotMatch(pair(a,b).reason, /Mistral|DeepSeek/)
  assert.match(pair(a,c).reason, /Mistral/)
  assert.match(pair(a,local('four/empty',[])).reason, /LLM|언어 모델/)
})

test('repositories with different content keep their neighbours if only their ID changes', () => {
  const make = (id, i) => ({ ...tool(id, '문서 검색·질의응답', ['rag'], 'Search collection number ' + i + ' with local documents.'), tags:['RAG'] })
  const samples = Array.from({length:42}, (_, i) => make('lab/rag-' + i, i))
  const before = similarLinks(samples)
  const after = similarLinks([{...samples[0],id:'zzz/renamed',name:'renamed'}, ...samples.slice(1)])
  const keys = links => links.map(({source,target}) =>
    [source,target].map(v=>v==='zzz/renamed'?samples[0].id:v).sort().join('|')).sort()
  assert.deepEqual(keys(after),keys(before))
})

test('specific, shared details count only after a shared task and concrete evidence exist', () => {
  const make = (id, text) => ({ ...tool(id, '문서 검색·질의응답', ['rag'], text), tags:['RAG'] })
  const a = make('lab/a', 'Document retrieval for insurance contracts and claims')
  const close = make('lab/b', 'Extract insurance claims from contracts')
  const distant = make('lab/c', 'Find research articles and biomedical abstracts')
  const results = similarLinks([a,close,distant])
  const weight = node => results.find(e=>e.source===a.id&&e.target===node.id).weight
  assert.ok(weight(close)>weight(distant))
  assert.deepEqual(similarLinks([a, {...close, tags:[], topics:[]}]),[])
})

test('a proxy and an unrelated server mentioned separately cannot imply an MCP gateway', () => {
  const n = (id,description,topics=[]) => ({...tool(id, '외부 도구 연결',topics,description), tags:['MCP']})
  const gateway = n('one/proxy','A reverse proxy for MCP servers')
  const analyzer = n('two/inspect','Browser capture, built-in MITM proxy and MCP server for AI assistants')
  const api = n('three/api','Self-hosted API Management',['api-gateway','mcp-server'])
  assert.deepEqual(similarLinks([gateway,analyzer,api]),[])
})

test('shared model names cannot crowd out a dedicated runtime with sparse metadata', () => {
  const runtime = (id,topics,tags) => ({...tool(id,'로컬 모델 실행',topics,'Run LLMs locally.'), tags:['LLM','로컬 추론', ...tags]})
  const models = ['gemma','qwen','mistral','llama','deepseek']
  const plain = runtime('lab/a',[],[])
  const catalog = runtime('lab/b',models,[])
  const extras = Array.from({length:14}, (_,i) => runtime('app/host-'+i,models,['확산 모델','음성 합성']))
  const links = similarLinks([catalog,plain,...extras])
  const neighbours=links.filter(e=>e.source===catalog.id || e.target===catalog.id).sort((a,b)=>b.weight-a.weight)
  assert.ok(neighbours.some(e=>e.source===plain.id))
  assert.equal(neighbours[0].source, plain.id)
})

test('secondary infrastructure or a neighbouring task cannot masquerade as the working feature', () => {
  for (const [task,tag,first,second] of [
    ['전문 업무','Ollama','Job search and resume builder','Time tracking and automatic work journal'],
    ['음성 인식','vLLM','Turn long-form videos into shorts','A speech recognition model'],
    ['음성 인식','음성 합성','Audio editor','Generate an artificial voice'],
    ['음성 합성','음성 인식','Voice cloning','Speech recognition toolkit'],
    ['웹 수집','벡터 검색','Crawl and search web pages','An AI coding assistant'],
    ['글쓰기·교정','vLLM','A local gateway for LLMs','Local writing assistant'],
    ['스킬·확장','멀티 에이전트','An agent builder','A practical guide to using agents'],
    ['개발 환경·도구','Ollama','Generate a wiki for GitHub repositories','A universal provider proxy'],
  ]) {
    const a = {...tool('org/one',task,[],first),tags:[tag]}
    const b = {...tool('org/two',task,[],second),tags:[tag]}
    assert.deepEqual(similarLinks([a,b]),[],task + ' / ' + tag)
  }
})

test('a precise shared activity still qualifies when the providers differ', () => {
  for (const [task,a,b] of [
    ['전문 업무','Self-hosted resume builder for job applications', 'Generate resumes from work history'],
    ['전문 업무','Automatic time tracker', 'Time tracking for teams'],
    ['번역','An offline machine translation toolkit', 'Translate documents with a local engine'],
    ['개발 환경·도구','Automatically generate documentation from code', 'Wiki generator for repositories'],
  ]) pair({ ...tool('example/a',task,[],a), tags:['Ollama'] },{ ...tool('example/b',task,[],b), tags:['vLLM'] })
})

test('web extraction tools share a specific output even if only one uses Playwright or Markdown', () => {
  const a = tool('vendor/one','웹 수집',['web-scraping','data-extraction','html-to-markdown'])
  const b = tool('org/two','웹 수집',['web-crawler','web-data-extraction','playwright'])
  const basic = Array.from({length:15}, (_,i) => tool('simple/page-'+i,'웹 수집',['web-scraping']))
  const result = similarLinks([a,b,...basic])
  const shared = result.find(e=>e.source===b.id&&e.target===a.id)
  assert.ok(shared)
  assert.match(shared.reason, /데이터 추출/)
})

test('a local application and runtime can share an operation without both being engines', () => {
  const left = tool('demo/llm', '로컬 모델 실행', ['llm'], 'LLM inference in C/C++')
  const right = tool('demo/reader','로컬 모델 실행',['llm'],'An application for running LLMs locally on your device.')
  left.tags = ['LLM']
  right.tags = ['LLM']
  const [edge] = similarLinks([left,right])
  assert.ok(edge)
  assert.doesNotMatch(edge.reason,/엔진/)
  assert.match(edge.reason,/로컬/)
})
