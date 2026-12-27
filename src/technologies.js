// Match repository evidence, not the collector's categories or the owner's name.
// Search aliases are deliberately separate: e.g. "비전" is helpful in a query,
// but "our vision" in a description does not imply computer vision.
const rules = [
  ['LLM', /\b(?:llms?|large language models?|llmops)\b|대규모 언어 모델|거대 언어 모델|大语言模型|大語言模型/, ['대규모 언어 모델', '거대 언어 모델', '언어모델', 'large language model']],
  ['RAG', /\b(?:rag|ragflow|graphrag|lightrag|retrieval augmented generation)\b|검색 증강 생성|检索增强生成/, ['검색 증강 생성', '검색증강', 'retrieval augmented generation']],
  ['MCP', /\b(?:mcps?|fastmcp|webmcp|model context protocol)\b|모델 컨텍스트 프로토콜/, ['모델 컨텍스트 프로토콜', 'model context protocol']],
  ['OCR', /\b(?:ocrs?|paddleocr|easyocr|tesseract|optical character recognition)\b|문자 인식|文字识别|文字識別/, ['광학 문자 인식', '문자 인식', '문자인식', 'optical character recognition']],
  ['자연어 처리', /\b(?:nlp|natural language processing)\b|자연어 처리|自然语言处理/, ['자연어처리', 'nlp', 'natural language processing']],
  ['임베딩', /\b(?:embeddings|embedders?|sentence transformers|embedding(?=[|,.;:]|$| (?:models?|spaces?|use cases?))|(?:word|sentence|text|image|token|graph|vector|document) embedding)\b|임베딩|文本嵌入/, ['embedding', '벡터화']],
  ['벡터 검색', /\b(?:vector ?(?:search|databases?|db|stores?|similarity|index)|pgvector|faiss)\b|벡터 (?:검색|데이터베이스)|向量(?:检索|搜索|数据库)/, ['벡터 DB', '벡터 데이터베이스', 'vector search', 'vector database', 'vectordb']],
  ['지식 그래프', /\bknowledge graphs?\b|지식 그래프|知识图谱/, ['지식그래프', 'knowledge graph']],
  ['에이전트', /\b(?:agents?|agentic|multiagents?|deepagents?)\b|에이전트|智能体/, ['agent', 'agentic', '멀티에이전트']],
  ['멀티모달', /\b(?:multi modal|multimodal(?:ity)?|mllms?|vlms?|vision (?:and )?language)\b|멀티모달|多模态/, ['multimodal', '멀티 모달', '다중 모달']],
  ['컴퓨터 비전', /\b(?:computer ?vision|vision (?:and )?language|vlms?|vision transformer|object detection|image (?:recognition|segmentation|classification)|visual question answering|opencv)\b|컴퓨터 비전|计算机视觉/, ['비전', 'computer vision', '컴퓨터비전']],
  ['음성', /\b(?:speech|voice|asr|stt|tts|chattts|funasr)\b|음성|语音/, ['voice', 'speech', '오디오']],
  ['음성 인식', /\b(?:asr|stt|funasr|speech (?:recognition|to text|transcription)|voice recognition)\b|음성 인식|语音识别/, ['asr', 'stt', 'speech recognition', 'speech to text', '음성인식']],
  ['음성 합성', /\b(?:tts|chattts|text to speech|speech synthesis|voice (?:cloning|synthesis))\b|음성 합성|语音合成/, ['tts', 'text to speech', 'speech synthesis', '음성합성']],
  ['이미지', /\b(?:images?|text2image|imagegeneration|stable ?diffusion)\b|이미지|图像(?:生成|识别|处理)/, ['image', '그림']],
  ['영상', /\b(?:videos?|text2video)\b|동영상|영상 생성|视频/, ['video', '동영상', '비디오']],
  ['확산 모델', /\b(?:diffusion|diffusers|stablediffusion)\b|확산 모델|扩散模型/, ['diffusion', '디퓨전']],
  ['미세 조정', /\b(?:fine ?tun(?:e[ds]?|ing)|instruction tuning|peft|qlora)\b|미세 조정|파인튜닝|微调/, ['파인튜닝', '파인 튜닝', 'fine tuning', 'finetuning']],
  ['LoRA', /\b(?:loras?|qlora|longlora|adalora|low rank adaptation)\b/, ['로라', 'qlora', 'low rank adaptation']],
  ['양자화', /\b(?:quanti[sz](?:ation|e[ds]?|ing)|awq|gptq|qlora)\b|양자화|模型量化/, ['quantization', 'quantisation']],
  ['로컬 추론', /\b(?:in browser (?:llm |model )?inference|(?:local|offline|on device) (?:llms?|inference|language models?)|localllm|localai)\b|로컬 (?:모델|추론)|本地推理/, ['로컬 LLM', '온디바이스', 'local inference', 'local llm', 'on device inference']],
  ['GGUF', /\bgguf\b/, ['지지유에프']],
  ['Ollama', /\bollama\b|올라마/, ['올라마']],
  ['vLLM', /\bvllm\b/, ['브이엘엘엠']],
  ['llama.cpp', /\bllama[. ]?cpp\b/, ['llamacpp', 'llama-cpp', '라마cpp']],
  ['PyTorch', /\bpytorch\b|파이토치/, ['파이토치']],
  ['TensorFlow', /\btensorflow\b|텐서플로/, ['텐서플로', '텐서플로우']],
  ['Transformers', /\btransformers\b|트랜스포머/, ['트랜스포머', '허깅페이스 트랜스포머']],
  ['LangChain', /\blangchain(?:4j)?\b|랭체인/, ['랭체인']],
  ['CUDA', /\bcuda\b/, ['쿠다']],
  ['ONNX', /\bonnx(?:runtime)?\b/, ['onnx runtime']],
  ['MLX', /\bmlx\b/, ['애플 MLX']],
  ['강화 학습', /\b(?:reinforcement learning|rlhf|grpo|rlvr)\b|강화 학습|强化学习/, ['강화학습', 'reinforcement learning', 'rlhf']],
  ['모델 서빙', /\b(?:(?:models?|llms?|inference) (?:and )?(?:serving|servers?)|serving engine)\b|모델 서빙|模型服务/, ['model serving', 'llm serving', '추론 서버']],
  ['OpenAI API', /\bopenai ?(?:apis?|compatible)\b/, ['오픈AI API', 'openai-compatible']],
]

export const TECHNOLOGIES = rules.map(([label]) => label)
export const TECH_ALIASES = Object.fromEntries(rules.map(([label, , aliases]) => [label, aliases]))

const normalize = value => value.toLowerCase().replace(/[-_‐-―\s]+/g, ' ')

// A negated mention can coexist with a discovery topic ("OCR-free", tagged OCR).
// Limit the override to the subject of the exclusion, retaining neighboring tools.
function splitEvidence(description) {
  const terms = []
  function exclude(_, term) {
    terms.push(term)
    return '|'
  }
  const positive = description
    .replace(/\b(?:no(?: need for| support for)?|without|not using|instead of|alternative to|unlike|versus|beats?|outperforms?|vs\.?(?: [\d.]+ for)?|(?:faster|better|slower) than|compared (?:to|with)|does(?: not|n't) support) (?:(?:an?|the|any|using|external) )?([\w.]+(?: (?:apis?|inference|context protocol|language models?))?(?: or [\w.]+)*)/g, exclude)
    .replace(/\b([\w.]+) (?:free|alternative|unsupported|미지원|지원 안 함|없이)(?!\w)/g, exclude)
  return { positive, excluded: terms.join('|') }
}

function isAdaptation(text) {
  if (/\b(?:qlora|longlora|adalora|low rank adaptation)\b/.test(text)) return true
  if (/\b(?:lorawan|radio|rnode|reticulum|mesh networks?|wireless|iot|bluetooth)\b/.test(text)) return false
  return /\b(?:llms?|models?|fine ?tun(?:ing|e)|instruct tune|train(?:ing|er)?|diffusion|peft|pytorch|comfyui|adapters?|deep learning|sdxl|civitai|text to image|voice cloning)\b|微调|大模型/.test(text)
}

export function techTags(node) {
  const id = node.id?.toLowerCase()
  const name = node.name || id?.split('/')[1] || ''
  const description = splitEvidence(normalize(node.description ?? ''))
  const labels = splitEvidence(normalize([name, ...(node.topics ?? [])].join('|')))
  const excluded = [description.excluded, labels.excluded].filter(Boolean).join('|')
  const text = (labels.positive + '|' + description.positive)
    .replace(/\b(?:(?:docker|container|disk|iso) images?|video games?|(?:user|ssh) agents?|part of speech)\b/g, ' ')
  const tags = []
  for (const [label, pattern] of rules) {
    // These runtimes identify themselves by name even when their descriptions only list models.
    const localRuntime = label === '로컬 추론' && (id === 'ollama/ollama' || id === 'ggml-org/llama.cpp')
    if (!localRuntime && !pattern.test(text)) continue
    if (excluded && pattern.test(excluded) && !pattern.test(description.positive)) continue
    if (label === 'LoRA' && !isAdaptation(text)) continue
    tags.push(label)
  }
  return tags
}
