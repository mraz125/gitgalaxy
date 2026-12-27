// Product names do not necessarily identify their repositories. For example,
// the indexed "openai" and "ChatGPT" projects are third-party clients.
// Only resolve reviewed product aliases when the exact project is present.
const platforms = [
  ['ollama/ollama', 'Ollama'],
  ['open-webui/open-webui', 'Open WebUI', 'OpenWebUI', 'open-webui'],
  ['ggml-org/llama.cpp', 'llama.cpp', 'llamacpp'],
  ['ggml-org/whisper.cpp', 'whisper.cpp'],
  ['vllm-project/vllm', 'vLLM'],
  ['vllm-project/vllm-omni', 'vLLM-Omni'],
  ['sgl-project/sglang', 'SGLang'],
  ['BerriAI/litellm', 'LiteLLM'],
  ['mudler/LocalAI', 'LocalAI'],
  ['openvinotoolkit/openvino', 'OpenVINO'],
  ['deepspeedai/DeepSpeed', 'DeepSpeed'],
  ['unslothai/unsloth', 'Unsloth'],
  ['InternLM/lmdeploy', 'LMDeploy'],
  ['Comfy-Org/ComfyUI', 'ComfyUI'],
  ['openclaw/openclaw', 'OpenClaw'],
  ['NousResearch/hermes-agent', 'Hermes Agent', 'hermes-agent'],
  ['google-gemini/gemini-cli', 'Gemini CLI', 'gemini-cli'],
  ['crewAIInc/crewAI', 'CrewAI'],
  ['Significant-Gravitas/AutoGPT', 'AutoGPT'],
  ['OpenHands/OpenHands', 'OpenHands'],
  ['pydantic/pydantic-ai', 'Pydantic AI', 'pydantic-ai'],
  ['n8n-io/n8n', 'n8n'],
  ['langgenius/dify', 'Dify'],
  ['langflow-ai/langflow', 'Langflow'],
  ['langchain-ai/langchain', 'LangChain'],
  ['langchain4j/langchain4j', 'LangChain4j'],
  ['langchain-ai/langgraph', 'LangGraph'],
  ['run-llama/llama_index', 'LlamaIndex', 'llama_index'],
  ['infiniflow/ragflow', 'RAGFlow'],
  ['labring/FastGPT', 'FastGPT'],
  ['Mintplex-Labs/anything-llm', 'AnythingLLM'],
  ['microsoft/graphrag', 'Microsoft GraphRAG', "Microsoft's GraphRAG", 'Microsoft’s GraphRAG'],
  ['HKUDS/LightRAG', 'LightRAG'],
  ['mem0ai/mem0', 'Mem0'],
  ['comet-ml/opik', 'Opik'],
  ['langfuse/langfuse', 'Langfuse'],
  ['mlflow/mlflow', 'MLflow'],
  ['docling-project/docling', 'Docling'],
  ['PaddlePaddle/PaddleOCR', 'PaddleOCR'],
  ['paperless-ngx/paperless-ngx', 'Paperless-ngx'],
  ['firecrawl/firecrawl', 'Firecrawl'],
  ['unclecode/crawl4ai', 'Crawl4AI'],
  ['supabase/supabase', 'Supabase'],
  ['milvus-io/milvus', 'Milvus'],
  ['ClickHouse/ClickHouse', 'ClickHouse'],
  ['streamlit/streamlit', 'Streamlit'],
  ['google-ai-edge/mediapipe', 'MediaPipe'],
  ['SYSTRAN/faster-whisper', 'faster-whisper'],
]

const aliases = new Map()
const titles = new Map()
for (const [id, title, ...names] of platforms) {
  const key = id.toLowerCase()
  titles.set(key, title)
  for (const name of [title, ...names]) aliases.set(name.toLowerCase(), key)
}

const names = [...aliases.keys()].sort((a, b) => b.length - a.length)
  .map(name => name.replaceAll('.', '\\.')).join('|')
const mention = new RegExp('(?<![a-z0-9_.-])(?:' + names + ')(?![a-z0-9_-]|\\.[a-z0-9])', 'gi')

// Each match quotes both an assertion and its object, never a topic alone.
// Keep the window local so an assertion cannot cross into another sentence.
const quoteLimit = 120
const integration = ' 연동을 지원합니다.'
const extension = '용 확장 기능을 제공합니다.'
const dependency = ' 기능을 사용합니다.'
const claims = [
  [/\b(?:plug-?ins?|extensions?|(?:custom )?nodes?) for\b/gi, extension],
  [/\b(?:clients?|apps?|g?ui|interfaces?|wrappers?|connectors?|companions?|monitors?|routers?|bindings?|libraries|library|MCP servers?|adapters?) for\b/gi, '용 도구를 제공합니다.'],
  [/\btemplates? for\b/gi, '용 템플릿을 제공합니다.'],
  [/\bskills? for\b/gi, '용 스킬을 제공합니다.'],
  [/\b(?:built|designed) for\b/gi, '용 도구를 제공합니다.'],
  [/\bexports? (?:agent )?traces to\b/gi, '에 추적 데이터를 보냅니다.'],
  [/\b(?:built (?:with|on(?: top of)?)|powered by|backed by|using|uses|runs? on|via|interacting with|interfacing with)\b|基于/gi, dependency],
  [/\b(?:inference (?:with|in)|directly (?:in|inside)|with local|extracted with|for running|invoking)\b/gi, dependency],
  [/\b(?:supports?|supporting|support for|works? (?:with|across)|compatible (?:with|avec|con)|integrat(?:e[sd]?|ing|ion)(?: with| for)?|connects? (?:it )?to|access to)\b/gi, integration],
  [/\b(?:multi-provider LLMs|LLM providers)\s*\(/gi, integration],
  [/支持(?:接入)?|兼容|集成|接入|对接|适配|整合/g, integration],
]
const roles = [
  [/^(?:\s+(?:plug-?ins?|extensions?|(?:custom )?nodes?)\b|\s*(?::\s*\d+ nodes\b|插件|扩展|용 플러그인))/i, extension],
  [/^\s+(?:companions?|MCP servers?|integration|support|is supported|bindings?|backends?)\b/i, integration],
  [/^\s*(?:集成|接入|支持|(?:와|과|를|을)?\s*(?:지원|연동|호환)|に対応|と連携|をサポート)/, integration],
]

// These expressions qualify a whole phrase. Keep the qualifying words in the
// excerpt, especially when they follow a list or describe an indirect route.
const qualifiedClaims = [
  [/\b(?:separate )?[\w.-]+(?:,\s*[\w.-]+)*(?:,?\s+(?:and|or)\s+[\w.-]+)? deployment paths?\b/i, ' 배포 경로를 소개합니다.'],
  [/\bfor (?:production |LLM )?inference (?:with|in) [\w.-]+/i, '용 추론 작업을 돕습니다.'],
  [/\bOpenAI (?:Chat Completions|API) 兼容\*{0,2}\s*[(（][^）)\n;]{1,80}[)）]/i, ' 연결에 OpenAI 호환 API를 씁니다.'],
  [/\b(?:using either|powered by|runs? on) [\w.-]+(?:,\s*[\w.-]+){0,5} or (?:local )?[\w.-]+(?: as a backend| models)?/i, ' 백엔드를 선택할 수 있습니다.'],
  [/\b(?:application )?examples?\b[^.!?;\n]{0,75}\busing [\w.-]+/i, ' 활용 예제를 제공합니다.'],
]

const referenceMaterial = /\b(?:tutorials?|courses?|guides? to|curated (?:list|collection)|paste-in (?:contract|prompt|instructions?)|skills? to help (?:developers|users)|practical\s+notebooks)\b|本教程/i

const excluded = [
  /\b(?:no|not|never|without|incompatible|unsupported|unavailable|cannot|(?:can|doesn|isn|don|won)['’]t)\b/i,
  /\b(?:instead|rather than|against|versus|vs(?!\s+code\b)|than|unlike|alternative|replacement|replace[sd]?|inspired|compared?|benchmark(?:ed|s|ing)?|fork)\b/i,
  /\b(?:plans?|planned|planning|will|soon|upcoming|future|roadmap|coming|removed?|dropped|deprecated)\b/i,
  /(?:不|未|无|無|非|计划|計劃|即将|将要|暂未|无需|不会|不再|将|即將)\s*(?:支持|兼容|集成|接入|对接|适配|整合)|原生架构|增强版/,
  /(?:지원|연동|호환)\s*(?:하지|예정|안|불가)|미지원|していません|しない|しません|未対応/,
]
const ambiguousObject = /^\s*(?:supported models?\b|(?:support|integration)?\s*[?？]|(?:but )?only as an example|(?:\/\s*OpenAI)?[- ]?compatible (?:HTTP )?APIs?)/i
const breakBefore = /\.(?=\s)|[!?;。\n！？；]|—|\bbut\b/i
const breakAfter = /[.!?;。\n！？；,，、]|\b(?:and|but|or)\b/i

function evidence(description, match) {
  const end = match.index + match[0].length
  const left = description.slice(Math.max(0, end - quoteLimit), match.index).split(breakBefore).at(-1)
  const tail = description.slice(end, end + 48)
  const right = tail.split(breakAfter)[0]
  if (excluded.some(pattern => pattern.test(left) || pattern.test(right))) return null
  // An API emulating a service is not evidence of a connection to that service.
  if (ambiguousObject.test(tail)) return null
  // Distinguish author/repo references from compact lists such as Ollama/vLLM.
  const owner = /([\w.-]+)\/$/.exec(left)?.[1]
  const project = /^\/([\w-]+(?:\.[\w-]+)*)/.exec(tail)?.[1]
  if (owner && !aliases.has(owner.toLowerCase())) return null
  if (project && !aliases.has(project.toLowerCase())) return null

  const context = left + match[0] + tail
  for (const [pattern, action] of qualifiedClaims) {
    const phrase = pattern.exec(context)
    if (phrase && phrase.index <= left.length && phrase.index + phrase[0].length >= left.length + match[0].length) {
      return { quote: phrase[0], action }
    }
  }
  for (const [pattern, action] of roles) {
    const suffix = pattern.exec(right)
    if (suffix) return { quote: match[0] + suffix[0], action }
  }

  let closest = null
  for (const [pattern, action] of claims) {
    for (const verb of left.matchAll(pattern)) {
      const between = left.slice(verb.index + verb[0].length).trim()
      // Accept a direct object or a list of named tools, not a later mention
      // in free prose. Keep qualifiers that distinguish local and cloud models.
      if (between && !/(?:[,/(&+、，:：（]|\b(?:and|or|including|local|either|with|into|the|your|such as)|[和与及])$/i.test(between)) continue
      if (/^[、,，/]|(?:\b(?:while|although|except|example|examples|like|unrelated|excludes?|excluding|sup{1,2}orted by)\b)/i.test(between)) continue
      if (!closest || verb.index > closest.index) closest = { index: verb.index, action }
    }
  }
  if (!closest) return null
  return { quote: left.slice(closest.index) + match[0], action: closest.action }
}

export function integrationLinks(nodes) {
  const present = new Map(nodes.map(node => [node.id.toLowerCase(), node.id]))
  const pairs = new Map()
  for (const node of nodes) {
    const description = node.description
    if (!description) continue
    const id = node.id.toLowerCase()
    for (const match of description.matchAll(mention)) {
      if (referenceMaterial.test(description) ||
          /(?:^|[-._])(?:tutorials?|courses?)(?:$|[-._])/i.test(node.name)) break
      const platform = aliases.get(match[0].toLowerCase())
      const target = present.get(platform)
      if (!target || platform === id) continue
      const proof = evidence(description, match)
      if (!proof || proof.quote.length > quoteLimit) continue

      const key = [id, platform].sort().join('|')
      const previous = pairs.get(key)
      if (previous && previous.source <= node.id) continue
      const sourceName = titles.get(id) || node.name
      const title = titles.get(platform)
      const skill = /^(?:works? (?:with|across)|compatible with|支持)/i.test(proof.quote) &&
        /\bskills?\b/i.test(description)
      const reason = skill
        ? sourceName + '의 스킬을 ' + title + '에서 쓸 수 있습니다.'
        : sourceName + '에서 ' + title + proof.action
      pairs.set(key, { source: node.id, target, reason, quote: proof.quote })
    }
  }
  return [...pairs.values()].sort((a, b) => {
    if (a.source !== b.source) return a.source < b.source ? -1 : 1
    return a.target < b.target ? -1 : 1
  })
}
