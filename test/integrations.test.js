import test from 'node:test'
import assert from 'node:assert/strict'
import { integrationLinks } from '../src/integrations.js'

function repo(id, description = '', topics = []) {
  const [owner, name] = id.split('/')
  return { id, name, owner, description, topics }
}

const ollama = repo('ollama/ollama')
const web = repo('open-webui/open-webui', 'User-friendly AI Interface (Supports Ollama, OpenAI API, ...)')
const llama = repo('ggml-org/llama.cpp')
const vllm = repo('vllm-project/vllm')
const claw = repo('openclaw/openclaw')
const comfy = repo('Comfy-Org/ComfyUI')

const targets = (nodes) => integrationLinks(nodes).map(link => link.target).sort()

test('a declaration can link Open WebUI to Ollama with no shared tags or similarity edge', () => {
  const links = integrationLinks([ollama, web, repo('anasfik/openai'), repo('other/ollama')])
  assert.equal(links.length, 1)
  const [link] = links
  assert.equal(link.source, web.id)
  assert.equal(link.target, ollama.id)
  assert.match(link.reason, /Open WebUI.*Ollama.*지원/)
  assert.match(link.quote, /Supports Ollama/)
  assert.ok(web.description.includes(link.quote))
  assert.deepEqual(integrationLinks([web, repo('other/ollama')]), [])
})

test('specific clients, nodes, bindings, plugins and data destinations keep their direction', () => {
  const nodes = [
    llama, vllm, claw, comfy, ollama, repo('comet-ml/opik'),
    repo('abetlen/llama-cpp-python', 'Python bindings for llama.cpp'),
    repo('jonigl/mcp-client-for-ollama', 'Harness the power of local LLMs with this TUI MCP Client for Ollama.'),
    repo('ATH-MaaS/ComfyUI-Copilot', 'An AI-powered custom node for ComfyUI designed to enhance workflow automation'),
    repo('snowflakedb/ArcticInference', 'ArcticInference: vLLM plugin for high-throughput, low-latency inference'),
    repo('comet-ml/opik-openclaw', 'Official plugin for OpenClaw that exports agent traces to Opik.'),
  ]
  assert.deepEqual(integrationLinks(nodes).map(link => [link.source, link.target]).sort(), [
    ['abetlen/llama-cpp-python', llama.id],
    ['jonigl/mcp-client-for-ollama', ollama.id],
    ['ATH-MaaS/ComfyUI-Copilot', comfy.id],
    ['snowflakedb/ArcticInference', vllm.id],
    ['comet-ml/opik-openclaw', claw.id],
    ['comet-ml/opik-openclaw', 'comet-ml/opik'],
  ].sort())
})

test('lists attach each named integration to its author without linking providers to one another', () => {
  const source = repo('ome-projects/ome', 'Works with SGLang, vLLM, TensorRT-LLM, and Triton')
  const sg = repo('sgl-project/sglang')
  const links = integrationLinks([source, sg, vllm])
  assert.deepEqual(links.map(link => link.target).sort(), [sg.id, vllm.id])
  assert.ok(links.every(link => link.source === source.id && source.description.includes(link.quote)))
  assert.deepEqual(targets([ollama, llama, repo('demo/search', 'Supports all local and cloud LLMs (llama.cpp, Ollama, Google, ...).')]), [llama.id, ollama.id])
  assert.deepEqual(targets([web, repo('microsoft/graphrag'), repo('win4r/GraphRAG4OpenWebUI',
    "GraphRAG4OpenWebUI integrates Microsoft's GraphRAG technology into Open WebUI.")]),
  ['microsoft/graphrag', web.id])
})

test('common non-English declarations preserve the original text and resolve the precise target', () => {
  for (const description of [
    '【兼容ollama和其他模型】', '可离线用，支持 Ollama 私有部署', 'Ollama와 연동합니다.',
    'Ollama를 지원하는 앱', 'Ollamaに対応したクライアント', 'Compatible avec Ollama',
  ]) {
    const links = integrationLinks([ollama, repo('test/client', description)])
    assert.equal(links.length, 1, description)
    assert.ok(description.includes(links[0].quote))
  }
  assert.deepEqual(targets([claw, repo('NousResearch/hermes-agent'),
    repo('itq5/OpenClaw-Admin', '同时支持 OpenClaw Gateway 和 Hermes Agent 两大 AI 智能体网关')]),
  ['NousResearch/hermes-agent', claw.id])
})

test('shared topics, homonyms, alternatives, future plans, comparisons and negations are not integrations', () => {
  for (const description of [
    null, '', 'Works with OllamaBox.', 'No llama.cpp.', 'Supports AI. Faster than llama.cpp.',
    'A vLLM fork', 'OpenClaw rebuilt in Go', 'Drop-in replacement for OpenClaw.',
    'ComfyUI-style nodes', 'Ollama/OpenAI-compatible HTTP APIs', 'Supports Ollama-compatible APIs.',
    'Does not support Ollama.', 'No support for Ollama', 'No longer works with Ollama.',
    'Works without Ollama', 'Plans to support Ollama.', 'Ollama support coming soon.',
    'Built to replace Ollama', 'Ollama plugin not supported.', 'Not a plugin for OpenClaw.',
    '不支持 Ollama', '暂不兼容Ollama', 'Ollama 미지원', 'Ollama를 지원하지 않습니다.',
    'Ollamaには対応していません', 'Supports ChatGPT and OpenAI APIs.', 'Works with a generic GraphRAG approach',
    'Supports image uploads. Benchmarking against vLLM.', 'Use another/ollama instead.',
  ]) {
    const nodes = [ollama, llama, vllm, comfy, claw, repo('anasfik/openai'), repo('lencx/ChatGPT'),
      repo('microsoft/graphrag'), repo('example/ollama-plugin', description, ['ollama', 'vllm', 'llamacpp'])]
    assert.deepEqual(integrationLinks(nodes), [], description)
  }
  assert.deepEqual(targets([ollama, vllm, repo('demo/one', 'Supports Ollama but not vLLM.')]), [ollama.id])
})

test('self links, repeated claims and reciprocal declarations cannot duplicate a pair', () => {
  const nodes = [
    repo(ollama.id, 'Supports Ollama. Compatible with Open WebUI.'),
    repo(web.id, 'Supports Ollama. Works with Ollama.'),
    repo('demo/assistant', 'Works with Ollama and Open WebUI.'),
  ]
  const links = integrationLinks(nodes)
  assert.deepEqual(integrationLinks([...nodes].reverse()), links)
  assert.equal(links.length, 3)
  assert.equal(new Set(links.map(link => [link.source, link.target].sort().join('|'))).size, 3)
  for (const link of links) {
    assert.notEqual(link.source, link.target)
    assert.ok(link.quote && link.quote.length <= 120)
    assert.ok(nodes.find(node => node.id === link.source).description.includes(link.quote))
    assert.match(link.reason, /[가-힣]/)
    assert.doesNotMatch(link.reason, /[\r\n]/)
  }
})

test('a product cannot inherit a different tool’s claim or a different repository’s ID', () => {
  for (const description of [
    'Works with other/ollama', 'Works with https://github.com/other/ollama.',
    'Supports Ollama / OpenAI-compatible HTTP APIs.', 'LLM 大模型接入、Ollama 本地部署',
    '不会支持 Ollama', 'No plans for Ollama support.', 'Ollama integration is unavailable.',
    'Supports AI development, including guides to using Ollama.', 'Ollama integration is on the roadmap.',
    'Supports many LLMs supported by Ollama/vLLM.', 'Tutorial for developing AI agents using Ollama.',
    '基于 Ollama 原生架构的增强版', 'An alternative with support planned for Ollama.',
  ]) {
    assert.deepEqual(integrationLinks([repo('demo/client', description), ollama, vllm]), [], description)
  }
  const client = repo('demo/editor', 'An agentic plugin for IntelliJ IDEA that uses local LLMs (Ollama, LM Studio).')
  const [link] = integrationLinks([client, ollama])
  assert.match(link.quote, /uses local LLMs \(Ollama/)
  assert.doesNotMatch(link.reason, /확장 기능/)
  assert.deepEqual(targets([repo('suite/ui', 'Supports Ollama/vLLM.'), ollama, vllm]), [ollama.id, vllm.id])
})

test('plug-ins and native tools can describe their host after or before the integration term', () => {
  const nodes = [
    repo('demo/runners', 'Directly inside ComfyUI for custom themes.'),
    repo('demo/extension', 'LLM compression, built for production inference with vLLM.'),
    repo('demo/parser', 'Scans documents with local PaddleOCR (CPU/GPU).'),
    repo('demo/join', 'Built on Langflow, Docling and Dify.'),
    repo('PaddlePaddle/PaddleOCR'), repo('langflow-ai/langflow'), repo('docling-project/docling'),
    repo('langgenius/dify'), comfy, vllm,
  ]
  assert.deepEqual(targets(nodes), [
    comfy.id, vllm.id, 'PaddlePaddle/PaddleOCR', 'langflow-ai/langflow', 'docling-project/docling', 'langgenius/dify',
  ].sort())
})

test('management interfaces, workflow nodes and provider lists give direct evidence', () => {
  for (const description of [
    'Desktop GUI for Ollama', 'Ollama is supported.', 'Designed for Ollama.',
    'Agentic chat, multi-provider LLMs (OpenAI, Ollama, llama.cpp).', 'Ollamaと連携',
  ]) {
    assert.deepEqual(targets([repo('demo/client', description), ollama]), [ollama.id], description)
  }
  for (const [description, host] of [
    ['860+ nodes for ComfyUI, 200+ example workflows', comfy],
    ['ComfyUI : 163 nodes : Display and edit text, images, and videos.', comfy],
    ['The agentic coding framework built for Hermes Agent', repo('NousResearch/hermes-agent')],
    ['A GitHub Action invoking the Gemini CLI.', repo('google-gemini/gemini-cli')],
    ['Docker configuration for running vLLM on dual DGX Sparks', vllm],
    ['Data from web pages extracted with Firecrawl.', repo('firecrawl/firecrawl')],
    ['Connect it to Claude / OpenClaw / etc', claw],
  ]) {
    assert.deepEqual(targets([repo('demo/tool', description), host]), [host.id], description)
  }
})

test('an emulated protocol, a model reference, a question or a fork path does not name a supported host', () => {
  for (const description of [
    'Extraction and parse API using modern OCRs + Ollama supported models.',
    'Ollama support? Not yet.', 'Ollama integration?', 'Ollama support is planned.',
    'Supports Ollama/fake.', 'Plugin for ollama/unrelated.', '未来将支持 Ollama。',
    '1:1 clone of Ollama.', 'Ollama 지원 예정입니다.', 'Supports Ollama but only as an example.',
    'Provides scripts for Ollama-compatible services.', 'Supports other LLM providers, excluding Ollama.',
    'No longer using Ollama.', 'Ollamaをサポートしません。',
  ]) {
    assert.deepEqual(targets([repo('demo/client', description), ollama]), [], description)
  }
})

test('VS Code context preserves an explicit provider list while a versus comparison does not', () => {
  const editor = repo('PawanOsman/OpenCursor',
    'Open-source Cursor-like AI coding agent for VS Code - agentic chat, multi-provider LLMs (OpenAI, Ollama, llama.cpp), semantic search, and MCP support')
  assert.deepEqual(targets([editor, ollama, llama]), [llama.id, ollama.id])
  assert.deepEqual(targets([repo('demo/compare', 'FastAI vs Ollama integration benchmark'), ollama]), [])
})

test('reading lists, pasted guidance, intended users and architecture examples are not software connections', () => {
  const hosts = [
    repo('google-gemini/gemini-cli'), repo('crewAIInc/crewAI'), repo('langchain-ai/langgraph'),
    repo('supabase/supabase'), claw,
  ]
  for (const description of [
    'A curated list of awesome LLM and AI Agent Skills, resources and tools that works with Claude Code, Codex, Gemini CLI.',
    'A paste-in contract that stops them. Works with Claude Code, Codex, Antigravity, Cursor, Copilot, Windsurf, Gemini CLI.',
    'Agent Skills to help developers using AI agents with Supabase',
    'Open-source persistent memory for AI agent pipelines (LangGraph, CrewAI, AutoGen) and Claude.',
    'Curated collection of 2700+ best agent skills. Harness-agnostic: works with Claude Code, Gemini CLI, OpenClaw.',
  ]) {
    assert.deepEqual(integrationLinks([...hosts, repo('demo/item', description)]), [], description)
  }
  assert.deepEqual(targets([...hosts, repo('demo/sdk', 'Integrates with LangGraph, CrewAI')]),
    ['crewAIInc/crewAI', 'langchain-ai/langgraph'])
})

test('the evidence distinguishes deployment paths, inference tools and indirect API access', () => {
  const paths = repo('demo/speech',
    'Speech recognition models, with native Hugging Face Transformers support for text and separate FunASR, vLLM and llama.cpp deployment paths.')
  const deployments = integrationLinks([paths, vllm, llama])
  assert.equal(deployments.length, 2)
  for (const link of deployments) {
    assert.match(link.reason, /배포/)
    assert.match(link.quote, /vLLM and llama\.cpp deployment paths/)
    assert.ok(paths.description.includes(link.quote))
  }
  for (const description of [
    'LLM compression, built for production inference with vLLM',
    'A library of speculative decoding algorithms for LLM inference in vLLM',
  ]) {
    const [link] = integrationLinks([repo('demo/optimizer', description), vllm])
    assert.match(link.reason, /vLLM용.*추론/)
    assert.match(link.quote, /for (?:production|LLM) inference (?:in|with) vLLM/)
  }
  const proxy = repo('demo/gateway', '提供通用 provider 机制，**OpenAI Chat Completions 兼容**（Qwen / GLM / Kimi / 本地 vLLM / Ollama / LM Studio …）')
  const indirect = integrationLinks([proxy, ollama, vllm])
  assert.deepEqual(indirect.map(l => l.target).sort(), [ollama.id, vllm.id])
  for (const link of indirect) {
    assert.match(link.reason, /OpenAI 호환 API/)
    assert.match(link.quote, /OpenAI Chat Completions 兼容/)
    assert.ok(proxy.description.includes(link.quote))
  }
})

test('optional backends, example applications and templates explain their specific roles', () => {
  for (const [host, description, expected, evidence] of [
    [ollama, 'Powered by Gemini or local Ollama models.', /선택/, /Gemini or local Ollama/],
    [comfy, 'A plug-in using either Automatic or ComfyUI as a backend.', /선택/, /either Automatic or ComfyUI as a backend/],
    [repo('firecrawl/firecrawl'), 'This repository contains complete application examples, including websites and other projects, developed using Firecrawl.', /예제/, /examples.*using Firecrawl/],
    [claw, '197 production-ready AI agent templates for OpenClaw.', /템플릿/, /templates for OpenClaw/],
  ]) {
    const links = integrationLinks([repo('demo/candidate', description), host])
    assert.equal(links.length, 1, description)
    const [link] = links
    assert.match(link.reason, expected)
    assert.match(link.quote, evidence)
    assert.ok(description.includes(link.quote) && link.quote.length <= 120)
    assert.doesNotMatch(link.reason, /연동을 지원|기능을 사용/)
  }
})

test('a skill working in a host is distinguished from a native plugin and a standalone app', () => {
  const [skill] = integrationLinks([claw, repo('demo/notes',
    'A Markdown planning skill for AI coding agents. Works with Claude Code, Codex, OpenClaw.')])
  assert.match(skill.reason, /스킬.*OpenClaw/)
  assert.doesNotMatch(skill.reason, /연동/)
  const [plugin] = integrationLinks([claw, repo('demo/plugin', 'OpenClaw plugin for text editing.')])
  assert.match(plugin.reason, /확장/)
  const [app] = integrationLinks([ollama, repo('demo/app', 'A chat app for Skills, MCP, and local models. Supports Ollama.')])
  assert.doesNotMatch(app.reason, /스킬/)
})

test('do not emit a long or trimmed quotation when its key qualifier is too far from the product', () => {
  const description = 'Speech models with separate ' + Array(10).fill('Provider').join(', ') + ', OpenClaw and Foo deployment paths.'
  const links = integrationLinks([claw, repo('demo/speech', description)])
  assert.deepEqual(links, [])
})
