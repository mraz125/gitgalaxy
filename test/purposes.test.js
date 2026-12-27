import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classifyPurpose, PURPOSES, TASKS, matchIntents } from '../src/purposes.js'

const examples = [
  ['Dokploy/dokploy','deploy'], ['iOfficeAI/OfficeCLI','notes'], ['harvard-edge/cs249r_book','course'],
  ['ollama/ollama', 'local'], ['ggml-org/llama.cpp', 'local'], ['vllm-project/vllm','serve'],
  ['open-webui/open-webui','chat'], ['PaddlePaddle/PaddleOCR','ocr'], ['docling-project/docling','ocr'],
  ['firecrawl/firecrawl','crawl'], ['D4Vinci/Scrapling','crawl'], ['chroma-core/chroma','vector'],
  ['langchain-ai/langchain','agent'], ['BerriAI/litellm','gateway'], ['langfuse/langfuse','observe'],
  ['m-bain/whisperX','stt'], ['SYSTRAN/faster-whisper','stt'], ['ggml-org/whisper.cpp','stt'],
  ['harry0703/MoneyPrinterTurbo','video'], ['heygen-com/hyperframes','video'],
  ['rasbt/LLMs-from-scratch','course'], ['labmlai/annotated_deep_learning_paper_implementations','course'],
  ['Comfy-Org/ComfyUI','image'], ['AUTOMATIC1111/stable-diffusion-webui','image'],
  ['milvus-io/milvus','vector'], ['sgl-project/sglang','serve'], ['InternLM/lmdeploy','serve'],
  ['hiyouga/LlamaFactory','tune'], ['Arize-ai/phoenix','observe'],
]

test('purpose shortcuts and concrete task names are unique and internally consistent', () => {
  assert.equal(new Set(Object.values(PURPOSES)).size, Object.keys(PURPOSES).length)
  assert.equal(new Set(Object.values(TASKS).map(t => t.title)).size, Object.keys(TASKS).length)
  for (const {group} of Object.values(TASKS)) assert.ok(Object.hasOwn(PURPOSES,group))
})

test('known tools group by their job despite noisy or missing search categories', () => {
  for (const [id, taskId] of examples) {
    const n = { id, name:id.split('/')[1], topics:['ai','llm','ai-agents'], categories:['AI Apps'] }
    assert.equal(classifyPurpose(n).taskId,taskId,id)
  }
})

test('new repositories are classified from what they do, not from the old topic bucket', () => {
  const cases = [
    ['Extract text and tables from scanned PDF documents with OCR', ['rag','llm'], 'ocr'],
    ['Web crawling and scraping library for agent applications', ['llm','agents'], 'crawl'],
    ['A terminal coding agent with built-in AI code review', ['agentic-ai'], 'coding'],
    ['Run large language models locally on your own laptop', ['ai'], 'local'],
    ['High throughput inference server for LLMs', ['language-model'], 'serve'],
    ['Open-source vector database for similarity search', ['ai-agents'], 'vector'],
    ['Local text-to-speech engine and voice cloning', ['llm'], 'tts'],
    ['LLM observability and tracing for agents', ['benchmark'], 'observe'],
    ['An open-source AI chat interface with support for Ollama', ['rag','ollama'], 'chat'],
    ['Learn to fine-tune an LLM from scratch with this step-by-step tutorial', ['lora'], 'course'],
    ['面向企业的文档识别和文字识别工具', [], 'ocr'],
    ['PDF에서 텍스트를 추출할 수 있어요', ['ai'], 'ocr'],
    ['An independent storage layer', [], 'other'],
    ['A vision for the future', ['ai'], 'other'],
  ]
  for (const [description,topics,expected] of cases) {
    const fresh = {id:'test/novel',name:'novel',description,topics,categories:['LLM','Agents']}
    const saved = structuredClone(fresh)
    const task = classifyPurpose(fresh)
    assert.equal(task.taskId,expected,description)
    assert.deepEqual(saved, fresh)
    assert.deepEqual(task,classifyPurpose({...fresh,topics:[...topics].reverse(),stars:1234567,language:'Go'}))
    assert.equal(task.purpose,PURPOSES[task.group])
    assert.equal(task.task,TASKS[expected].title)
  }
})

test('Korean discovery accepts a use case without knowing a repository name', () => {
  for (const [input,task] of [
    ['로컬에서 모델 실행','local'], ['내 PC에서 AI를 돌리고 싶어요','local'],
    ['PDF에서 글자 추출','ocr'], ['PDF 텍스트 추출','ocr'],['웹사이트 수집','crawl'],
    ['음성을 텍스트로','stt'],['이미지 생성','image'],['코드 작성','coding'],
    ['문서 요약','summary'], ['PDF 요약','summary'], ['회의록 작성','meeting'], ['발표 자료','slides'],
    ['영어 번역','translate'], ['번역','translate'], ['텍스트를 음성으로 변환','tts'],
    ['웹페이지 내용 수집','crawl'], ['오디오를 텍스트로','stt'], ['LLM 평가','benchmark'], ['LLM 웹 UI','chat'],
    ['문서와 대화','rag'], ['벡터 DB','vector'], ['동영상 편집','video'],
  ]) assert.ok(matchIntents(input).includes(task),input)
  assert.deepEqual(matchIntents('not-a-real-query-554'),[])
})

test('the current public index retains a single consistent purpose per repository', () => {
  const data=JSON.parse(readFileSync(new URL('../public/data/repos.json',import.meta.url)))
  const seen=new Set()
  for(const n of data) {
    const {group,purpose,task,taskId}=classifyPurpose(n)
    assert.equal(PURPOSES[group],purpose)
    assert.equal(TASKS[taskId]?.title,task)
    assert.equal(TASKS[taskId]?.group,group)
    assert.ok(!seen.has(n.id))
    seen.add(n.id)
  }
  assert.equal(seen.size,data.length)
})

test('a capability mentioned later does not replace the main operation', () => {
  for(const [description,topics,expected] of [
    ['Agent Zero AI framework', [], 'agent'],
    ['High-performance In-browser LLM Inference Engine', ['llm'], 'local'],
    ['Yet another WebUI for Nginx', ['mcp'], 'deploy'],
    ['The paper list of a large language model survey', ['llm'], 'paper'],
    ['A friendly federated AI framework', ['deep-learning'], 'train'],
    ['Experimental AI framework for YouTube shorts', ['automation'], 'video'],
    ['[TMLR 2025] A survey for the autoregressive models in vision', ['video-generation'], 'paper'],
    ['A Survey on Multimodal Retrieval-Augmented Generation', ['rag'], 'paper'],
    ['AI code-writing assistant that understands data content', [], 'coding'],
    ['Document retrieval for AI agents (PDF, Word, PowerPoint, HTML)', ['ppt'], 'rag'],
    ['Local-first browser editor for Word, Excel, PowerPoint and PDF', ['ppt'], 'notes'],
    ['Run a team of AI agents on your computer.', ['llm'], 'agent'],
    ['Python SDK for AI agent monitoring, LLM cost tracking, benchmarking, and more.', ['evaluation'], 'observe'],
    ['A Go toolkit for building, evaluating, and deploying sophisticated AI agents', ['evaluation'], 'agent'],
    ['A shared library to build LLM applications', ['summarization'], 'agent'],
    ['Code samples used on an example website', ['translate'], 'course'],
    ['Video search and summarization', ['video-summarization'], 'video'],
    ['Open-source AI humanizer: rewrite AI-generated text into natural prose. Also supports translation.', ['translation'], 'write'],
    ['Translate UI design mockups into code', [], 'coding'],
    ['A lightweight expression evaluator for .NET', ['eval'], 'editor'],
    ['Read Eval Print Loop for Java', ['eval'], 'editor'],
    ['An open-source Agent Development Kit for Go', ['evaluation'], 'agent'],
    ['Official page of a survey paper on evaluating LLMs', ['evaluation'], 'paper'],
    ['High-fidelity performance metrics for generative models', ['evaluation'], 'benchmark'],
    ['A RPA tool to automate business processes', [], 'workflow'],
    ['App builder for AI-powered full stack coding', [], 'coding'],
    ['Face detection model for lightweight devices', [], 'vision'],
    ['A fast tokenization library for NLP preprocessing', [], 'database'],
    ['Optimize inference with a KV cache layer', [], 'optimize'],
    ['A local AI meeting note taker with on-device speech recognition', ['whisper'], 'meeting'],
    ['Generate polished HTML slide decks', ['ppt'], 'slides'],
    ['OCR, AI, translation software for Windows', ['ocr'], 'translate'],
    ['Summarize and query large collections of documents', ['llm'], 'summary'],
    ['[CVPR Highlight] VBench - We Evaluate Video Generation', ['video-generation'], 'benchmark'],
    ['A community-driven collection of RAG frameworks, projects, and resources.', ['rag'], 'list'],
    ['One-command installer for a self-hosted AI stack on your own server', ['comfyui','n8n'], 'deploy'],
    ['Colab Notebooks covering deep learning tools for structure prediction', ['diffusion-models'], 'course'],
    ['Share and discover coding agent resources across your team.', ['codex','cli-tool'], 'list'],
    ['LLM Frontend for Power Users.', ['frontend'], 'chat'],
    ['Roadmap to becoming an Artificial Intelligence Expert', ['data-science'], 'course'],
    ['Translate company workflows into background agents. Includes observability.', ['observability'], 'workflow'],
    ['Route across models, fuse new capabilities', ['claude-code'], 'gateway'],
    ['Modern TypeScript framework for AI-powered applications and agents.', ['tts'], 'agent'],
    ['Tool that packs your entire repository into a single, AI-friendly file.', ['llm'], 'editor'],
    ['Hybrid RAG system combining vector search and knowledge graphs', ['vector-search'], 'rag'],
    ['Parsing-free RAG supported by VLMs', ['document-understanding'], 'rag'],
    ['A document parsing benchmark for AI agents', ['document-parsing'], 'benchmark'],
    ['Fine-tune the Whisper speech recognition model', ['speech-recognition'], 'tune'],
    ['An open source speech-synthesis training framework', ['tts'], 'train'],
    ['Native LLM inference server for Apple Silicon. Also supports video generation.', ['video-generation'], 'serve'],
    ['A list of AI agents and robots to block.', ['scraper'], 'list'],
    ['Protect yourself with an anti-scraper captcha', ['web-scraping'], 'safety'],
    ['Run LLMs inside a PDF file.', ['llm'], 'local'],
    ['Pattern matching library for TypeScript with smart type inference', ['inference'], 'editor'],
    ['Package for causal inference and data analysis', ['inference'], 'database'],
    ['Open-source LLMs running offline on your iPhone', [], 'local'],
  ]) assert.equal(classifyPurpose({id:'demo/sample',name:'sample',description,topics}).taskId,expected,description)
})
