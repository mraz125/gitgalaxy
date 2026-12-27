import assert from 'node:assert/strict'
import test from 'node:test'
import { techTags, TECHNOLOGIES, TECH_ALIASES } from '../src/technologies.js'

function repo(id, topics = [], description = null) {
  return { id, name: id.split('/')[1], topics, description }
}

// Stable excerpts from the public dataset rather than assumptions about future snapshots.
const samples = [
  [repo('ollama/ollama', ['llm', 'llms', 'ollama', 'go']), ['LLM', 'Ollama', '로컬 추론']],
  [repo('vllm-project/vllm', ['cuda', 'pytorch', 'model-serving'],
    'A high-throughput and memory-efficient inference and serving engine for LLMs'),
  ['LLM', 'vLLM', '모델 서빙', 'CUDA', 'PyTorch']],
  [repo('open-webui/open-webui', ['llms', 'mcp', 'ollama-webui', 'rag'],
    'User-friendly AI Interface (Supports Ollama, OpenAI API, ...)'),
  ['LLM', 'RAG', 'MCP', 'Ollama', 'OpenAI API']],
  [repo('PaddlePaddle/PaddleOCR', ['paddleocr-vl', 'ocr', 'rag'],
    'A powerful, lightweight OCR toolkit that bridges the gap between images/PDFs and LLMs.'),
  ['OCR', '이미지', 'LLM', 'RAG']],
  [repo('hiyouga/LlamaFactory', ['fine-tuning', 'lora', 'qlora', 'quantization', 'rlhf', 'transformers'],
    'Unified Efficient Fine-Tuning of 100+ LLMs & VLMs'),
  ['LLM', '멀티모달', '미세 조정', 'LoRA', '양자화', '강화 학습', 'Transformers']],
  [repo('ggml-org/llama.cpp', ['ggml'], 'LLM inference in C/C++'), ['llama.cpp', 'LLM', '로컬 추론']],
]

test('repository evidence supports multiple tags without duplicating synonyms', () => {
  for (const [node, expected] of samples) {
    const tags = techTags(node)
    for (const tag of expected) assert.ok(tags.includes(tag), node.id + ' should include ' + tag)
    assert.equal(new Set(tags).size, tags.length)
    assert.deepEqual(tags, techTags({ ...node, topics: [...node.topics].reverse() }))
    assert.deepEqual(tags, TECHNOLOGIES.filter(tag => tags.includes(tag)))
  }
})

test('legacy categories, owner, language, generic AI and substring collisions cannot supply technology evidence', () => {
  const node = repo('ollama/storage', ['ai', 'python', 'open-source', 'embedded', 'fragile', 'exploration'],
    'Docker images for a video game. User-agent strings and part-of-speech tagging.')
  assert.deepEqual(techTags({ ...node, language: 'Python', categories: ['LLM', 'RAG'], primary_category: 'Agents' }), [])
  assert.deepEqual(techTags({ id: 'other/blank' }), [])
  assert.deepEqual(techTags(repo('tools/gui', ['self-hosted', 'local-first', 'ai', 'openai'])), [])
})

test('wireless LoRa is not low-rank adaptation, even with an identical GitHub topic', () => {
  const radio = repo('torlando-tech/columba', ['ble', 'lora', 'lxmf', 'mesh-networks', 'reticulum'],
    'Native Android messaging app using Bluetooth LE, TCP, or RNode (LoRa) over LXMF and Reticulum')
  assert.deepEqual(techTags(radio), [])
  assert.deepEqual(techTags(repo('network/gateway', ['lora', 'lorawan'], 'LoRa radio with an LLM assistant')), ['LLM'])
  assert.deepEqual(techTags(repo('a/bridge', ['lora'])), [])
  assert.ok(techTags(repo('microsoft/LoRA', ['lora'], 'Low-Rank Adaptation of Large Language Models')).includes('LoRA'))
  assert.ok(techTags(repo('tools/adapters', ['lora', 'stable-diffusion'])).includes('LoRA'))
})

test('explicit exclusions and alternatives override ambiguous topics without erasing supported techniques', () => {
  const cases = [
    [repo('hhhuang/CAG', ['llm', 'rag'], 'Cache-Augmented Generation: A Simple, Efficient Alternative to RAG'), ['LLM']],
    [repo('NanoNets/docext', ['llms', 'ocr', 'ocr-benchmark'], 'An on-premises, OCR-free unstructured data extraction toolkit.'), ['LLM']],
    [repo('pegainfer-project/pegainfer', ['cuda', 'openai-api'], 'Pure Rust + CUDA LLM inference engine — no PyTorch, OpenAI-compatible'), ['LLM', 'CUDA', 'OpenAI API']],
    [repo('guide/demo', ['mcp'], 'Build RAG without LangChain. No need for Ollama.'), ['RAG', 'MCP']],
    [repo('maker/widget', [], 'Supports vLLM instead of Ollama and integrates with LangChain.'), ['vLLM', 'LangChain']],
  ]
  for (const [node, expected] of cases) {
    assert.deepEqual(new Set(techTags(node)), new Set(expected), node.id)
  }
})

test('spelling variants, localized descriptions and acronyms resolve to the same selectable technologies', () => {
  const cases = [
    [['model-context-protocol', 'agentic-ai', 'retrieval-augmented-generation'], ['MCP', '에이전트', 'RAG']],
    [['text_to_speech', 'automatic-speech-recognition'], ['음성', '음성 인식', '음성 합성']],
    [['text-to-image', 'image-to-video', 'stable-diffusion'], ['이미지', '영상', '확산 모델']],
    [['computer-vision', 'multimodal', 'knowledge-graph', 'vector-database', 'embeddings'],
      ['컴퓨터 비전', '멀티모달', '지식 그래프', '벡터 검색', '임베딩']],
    [['gguf', 'llama-cpp', 'local-llm', 'onnxruntime', 'mlx', 'tensorflow'], ['GGUF', 'llama.cpp', '로컬 추론', 'ONNX', 'MLX', 'TensorFlow']],
  ]
  for (const [topics, expected] of cases) {
    const tags = techTags(repo('app/demo', topics))
    for (const tag of expected) assert.ok(tags.includes(tag), topics.join(' ') + ' should include ' + tag)
  }
  const localized = techTags(repo('app/demo', [], '문자 인식과 음성 합성, 임베딩을 지원하는 멀티모달 에이전트'))
  for (const tag of ['OCR', '음성 합성', '임베딩', '멀티모달', '에이전트']) assert.ok(localized.includes(tag), tag)
  assert.ok(TECH_ALIASES.OCR.includes('광학 문자 인식'))
  assert.ok(TECH_ALIASES.LLM.includes('대규모 언어 모델'))
})

test('new evidence for the same repository replaces stale tags and leaves source fields intact', () => {
  const node = Object.freeze(repo('app/demo', Object.freeze(['mcp', 'MCP'])))
  assert.deepEqual(techTags(node), ['MCP'])
  assert.deepEqual(techTags({ ...node, topics: ['ocr'] }), ['OCR'])
  assert.deepEqual(techTags({ ...node, topics: [] }), [])
  assert.deepEqual(techTags({ id: 'app/fastmcp' }), ['MCP'])
})

test('benchmarks and missing dependencies do not tag the comparison target', () => {
  assert.deepEqual(techTags(repo('OmniJev/Flide', ['cuda'], 'Up to 9.5x faster than vLLM and SGLang')), ['CUDA'])
  assert.deepEqual(techTags(repo('a/test', ['mcp'], 'No support for MCP. Supports PyTorch.')), ['PyTorch'])
  assert.deepEqual(techTags(repo('a/doc', [], 'Local inference without OpenAI API or LangChain.')), ['로컬 추론'])
  assert.deepEqual(techTags(repo('a/doc', ['ocr'], 'OCR 미지원. MCP 서버를 제공합니다.')), ['MCP'])
})

test('an unrelated exclusion must not hide an explicitly supported concept', () => {
  const agent = repo('Gentleman-Programming/gentle-ai', ['ai-agents'], 'Configures AI coding agents. Open source, no agent lock-in.')
  const course = repo('calmrocks/ai-engineer-notebooks', ['ai-agents'], 'Build RAG, AI agents, and LLM evals from scratch with raw APIs, without LangChain or agent frameworks.')
  assert.deepEqual(techTags(agent), ['에이전트'])
  assert.deepEqual(techTags(course), ['LLM', 'RAG', '에이전트'])
})

test('code embeds, language processing and inference servers are distinguished by their actual evidence', () => {
  assert.deepEqual(techTags(repo('viebel/klipse', [], 'A JavaScript plugin for embedding interactive code snippets in tech blogs.')), [])
  assert.deepEqual(techTags(repo('a/nlp', ['natural-language-processing'], 'Word embedding for text analysis.')), ['자연어 처리', '임베딩'])
  assert.deepEqual(techTags(repo('triton-inference-server/server', [], 'The Triton Inference Server provides an optimized cloud and edge inferencing solution.')), ['모델 서빙'])
  assert.ok(techTags(repo('tloen/alpaca-lora', [], 'Instruct-tune LLaMA on consumer hardware')).includes('LoRA'))
})

test('alternative labels identify the replaced technique, not a supported one', () => {
  const wiki = repo('axoviq-ai/synthadoc', ['rag', 'rag-alternative'], 'A RAG alternative with MCP, Obsidian and team sign-in.')
  const agent = repo('swarmclawai/swarmclaw', ['mcp', 'langchain-alternative'])
  const local = repo('xNul/code-llama-for-vscode', [], 'A local LLM alternative to GitHub Copilot.')
  assert.deepEqual(techTags(wiki), ['MCP'])
  assert.deepEqual(techTags(agent), ['MCP'])
  assert.deepEqual(techTags(local), ['LLM', '로컬 추론'])
  assert.deepEqual(techTags(repo('app/local', ['llm-free', 'ocr'])), ['OCR'])
})

test('training evidence qualifies LoRA alongside an image generation workflow', () => {
  const node = repo('agentheroes/agentheroes', ['ai', 'generate', 'image', 'lora', 'train', 'video'])
  assert.deepEqual(techTags(node), ['이미지', '영상', 'LoRA'])
})

test('a model or tool named as a comparison is not a supported technique', () => {
  const description='Autoregressive Model Beats Diffusion: Scalable Image Generation'
  assert.ok(!techTags(repo('demo/model',['diffusion-models','image-generation'],description)).includes('확산 모델'))
  assert.ok(techTags(repo('demo/model',['image-generation'],'Diffusion model for image generation.')).includes('확산 모델'))
})

test('in-browser inference counts as local, unlike a web client connecting to a server', () => {
  assert.ok(techTags(repo('demo/browser', [], 'In-browser LLM inference engine')).includes('로컬 추론'))
  assert.ok(!techTags(repo('demo/client', [], 'A web client connecting to an LLM server')).includes('로컬 추론'))
})
