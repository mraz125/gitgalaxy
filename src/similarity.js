// Only compare tools doing the same job. A common language, broad field or
// popularity is not evidence that one can substitute for the other.
const LIMIT = 10
const broad = /^(?:ai|ml|llms?|ai[- ]?agents?|agents?|agentic-ai|openai|open-source|machine-learning|deep-learning|python|typescript|javascript|rust|golang|pytorch|tensorflow|transformers|에이전트|멀티모달|자연어 처리|컴퓨터 비전|음성|영상|이미지|기타)$/i
const learning = /\b(?:awesome[- ]list|curated (?:list|collection)|tutorials?|step[- ]by[- ]step|roadmap for|learning roadmap|community recipes|collection of [^.!?]{0,75}\b(?:papers|projects|frameworks|resources)|(?:share|discover) [^.!?]{0,48}\bresources|(?:colab|jupyter) notebooks?|study guide)\b|학습 자료|자료 모음/i
const negatedTerm = /\b(?:no(?: need for| support for)?|without|not using|instead of|alternative to|unlike|versus|vs\.?|beats?|outperforms?|(?:better|faster) than)\s+(?:the )?(stable[- ]diffusion|[\w.]+)|\b([\w.]+)[- ](?:free|unsupported)\b/gi
const mcpSdk = /\b(?:build|create|creating|develop|building) mcp servers?\b/

// Remove the subject of each denial from every source of evidence, not the
// whole description ("MCP server for Godot. Totally free, no card required").
function signals(node) {
  const ignored = new Set()
  const description = (node.description ?? '').replace(negatedTerm, (_, before, after) => {
    const word = (before ?? after).toLowerCase().replace(/\.$/, '').replaceAll(' ', '-')
    ignored.add(word)
    if (aliases.has(word)) ignored.add(aliases.get(word).toLowerCase())
    return '|'
  })
  const allowed = value => {
    const key = value.toLowerCase()
    return !ignored.has(key) && !ignored.has(aliases.get(key)?.toLowerCase()) &&
      !key.split(/[-_ ]/).some(part => ignored.has(part))
  }
  const topics = node.topics ?? []
  const tags = node.tags ?? []
  return {
    description,
    topics: ignored.size ? topics.filter(allowed) : topics,
    tags: ignored.size ? tags.filter(allowed) : tags,
  }
}

// Aliases share one posting, even if present in topics, technical tags and
// description. The collector's keywords repeat topics and are not counted.
const modelTopics = new Map(['Gemma', 'Qwen', 'DeepSeek', 'Mistral', 'Llama', 'GPT-OSS', 'GLM', 'Mixtral']
  .map(name => [name.toLowerCase(), name]))
const supporting = new Set(['MCP', 'OpenAI API', 'CUDA', 'LangChain', '언어 모델', ...modelTopics.values()])
const taskSignals = new Map([
  ['음성 인식', new Set(['음성 인식', 'Whisper', '화자 분리'])],
  ['음성 합성', new Set(['음성 합성', '목소리 복제'])],
  ['웹 수집', new Set(['웹 수집', 'HTML 변환', 'Playwright', '웹 데이터 추출'])],
  ['이미지 생성', new Set(['확산 모델', '이미지 편집', '이미지 생성'])],
  ['코드 작성', new Set(['코드 작성', '코딩 에이전트', '터미널 코딩', '코드 자동 완성'])],
  ['PDF·글자 추출', new Set(['OCR', 'Tesseract', '표 추출', '문서 변환', '문서 구조 분석'])],
])
const aliases = new Map()
for (const [label, ...words] of [
  ['Whisper', 'openai-whisper', 'faster-whisper'], ['음성 인식', 'asr', 'speech-to-text', 'speech-recognition'],
  ['음성 합성', 'text-to-speech', 'tts'], ['확산 모델', 'stable-diffusion', 'diffusion'],
  ['벡터 검색', 'vector-search', 'vector-database', 'vector-store', 'vector-db'],
  ['추적·모니터링', 'ai-observability', 'llm-observability', 'observability'],
  ['모델 서빙', 'llm-serving', 'model-serving'], ['대화 화면', 'llm-ui', 'llm-webui', 'chat-ui'],
  ['Playwright'], ['PostgreSQL', 'postgres'], ['OpenTelemetry'], ['Prometheus'], ['FFmpeg'],
  ['브라우저 자동화', 'browser-automation', 'browser-use'], ['PC 제어', 'computer-use', 'computer-use-agent'],
  ['멀티 에이전트', 'multi-agent', 'multi-agent-systems', 'agent-orchestration'],
  ['워크플로 자동화', 'workflow-automation', 'agentic-workflow'], ['RPA'],
  ['에이전트 메모리', 'agent-memory', 'ai-memory', 'long-term-memory'],
  ['에이전트 프레임워크', 'agent-framework'], ['Claude Code 스킬', 'claude-code-skills', 'claude-skills'],
  ['LLM 평가', 'llm-evaluation', 'llm-eval'], ['에이전트 평가', 'agent-evaluation'],
  ['화자 분리', 'speaker-diarization'], ['목소리 복제', 'voice-clone', 'voice-cloning'],
  ['이미지 편집', 'image-editing'], ['영상 편집', 'video-editing', 'video-editor'],
  ['텍스트 기반 영상 생성', 'text-to-video'], ['영상 생성', 'video-generation'],
  ['표 추출', 'table-extraction'], ['문서 변환', 'pdf-converter', 'pdf-to-markdown', 'pdf2markdown'],
  ['HTML 변환', 'html-to-markdown'], ['문서 구조 분석', 'document-parsing', 'document-parser', 'pdf-parser', 'pdf-parsing'],
  ['OCR', 'optical-character-recognition'], ['Tesseract'], ['Ollama'], ['로컬 추론', 'local-llm'],
  ['웹 수집', 'web-scraping', 'web-crawling', 'web-crawler', 'web-scraper'], ['코드 작성', 'code-generation'],
  ['코드 검토', 'code-review'], ['지식 그래프', 'knowledge-graph'], ['임베딩', 'embeddings'],
  ['미세 조정', 'fine-tuning'], ['양자화', 'quantization'], ['강화 학습', 'reinforcement-learning'],
]) {
  for (const word of [label, ...words]) aliases.set(word.toLowerCase(), label)
}

// Context-dependent phrases only qualify in the corresponding task. A
// terminal alone isn't a coding assistant, and a project name isn't a claim.
const intents = new Map([
  ['에이전트 개발', [
    ['에이전트 프레임워크', /\bagents? (?:engineering |development )?(?:framework|platform)|\bframework (?:for |to ).{0,48}\bagents?\b|\bbuild(?:ing)? (?:\w+ ){0,3}agents?\b|에이전트 프레임워크/],
    ['멀티 에이전트', /\b(?:multi ?agents?|agent orchestration|orchestrating [^|]{0,36}agents)\b/],
  ]],
  ['스킬·확장', [
    ['Claude Code 스킬', /\b(?:claude code (?:plugin|skills?)|skills? (?:for|in) claude code)\b/],
    ['Codex 스킬', /\b(?:codex skills?|skills? for codex)\b/],
    ['OpenClaw 스킬', /\b(?:openclaw skills?|skills? for openclaw)\b/],
    ['Cursor 규칙', /\bcursor rules?\b/],
  ]],
  ['UI 디자인', [
    ['디자인 스킬', /\b(?:ai |agent )?skills?\b|디자인 스킬/],
    ['디자인 시스템', /\b(?:design systems?|component librar(?:y|ies)|ui components?)\b|디자인 시스템/],
    ['Figma', /\bfigma\b/],
  ]],
  ['코드 작성', [
    ['터미널 코딩', /^(?=.*\b(?:cli|terminal|command line)\b).*\b(?:coding|code|agents?|development)\b|터미널 코딩/],
    ['코드 자동 완성', /\b(?:code completions?|autocomplete|autocompletion)\b|코드 자동 완성/],
    ['코딩 에이전트', /\b(?:coding agents?|code agents?|ai coding|agentic coding)\b|코딩 에이전트/],
  ]],
  ['성능 평가', [
    ['LLM 평가', /\b(?:llms?|language models?)\b.{0,32}\b(?:evals?|evaluations?|benchmarks?)\b|\b(?:evals?|evaluat\w*|benchmark\w*)\b.{0,32}\b(?:llms?|language models?)\b/],
    ['에이전트 평가', /\bagents? (?:evals?|evaluations?|benchmarks?)\b/],
  ]],
  ['작업 자동화', [['워크플로 자동화', /\b(?:agentic workflows?|workflow automation|automate workflows?)\b|워크플로 자동화/]]],
  ['웹 수집', [
    ['웹 수집', /\bweb (?:scrap(?:er|ing)|crawl(?:er|ing))\b|웹 크롤링/],
    ['웹 데이터 추출', /\b(?:data extraction|extract data from web)\b|웹 데이터 추출/],
  ]],
  ['API 연결·라우팅', [['LLM 게이트웨이', /\b(?:(?:llm|ai) gateway|gateway for (?:llms?|ai)|llm proxy)\b/]]],
  ['기억·맥락 관리', [['에이전트 메모리', /\b(?:agent(?: native)? memory|memory for (?:\w+ ){0,3}agents?)\b/]]],
  ['조사·분석', [['심층 조사', /\bdeep ?research\b|심층 조사/]]],
  ['발표 자료 제작', [['슬라이드 제작', /\b(?:presentations?|slides?|powerpoint|pptx?)\b/]]],
  ['회의록 작성', [['회의록 정리', /\bmeeting (?:note taker|notes?|assistant|minutes|transcription)\b/]]],
  ['문서 요약', [['문서 요약', /\bsummari[zs]\w*\b/]]],
  ['노트·문서 작성', [['노트 정리', /\b(?:note taking|notes app)\b/]]],
  ['전문 업무', [
    ['이력서 작성', /\b(?:resume builders?|(?:generate|write) resumes?|resume generation)\b|이력서 작성/],
    ['시간 기록', /\btime track(?:ers?|ing)\b|시간 기록/],
    ['주식 분석', /\b(?:stock analysis|stock market analysis|stock analyzer)\b|주식 분석|股票分析/],
  ]],
  ['번역', [
    ['문서 번역', /\b(?:machine translation|document translation|translate documents?)\b|문서 번역/],
  ]],
  ['글쓰기·교정', [
    ['글 교정', /\b(?:humanizer|rewrit\w+|grammar check)\b/],
    ['소설 집필', /\b(?:creative writing|novel writ(?:ing|er)|fiction writ(?:ing|er))\b|소설 집필/],
  ]],
  ['개발 환경·도구', [
    ['코드 문서화', /\b(?:generate documentation|wiki generator|code documentation)\b|코드 문서화/],
    ['터미널 에뮬레이터', /\bterminal emulators?\b/],
    ['모델 API 프록시', /\b(?:llm|provider|openai|model api) proxy\b/],
  ]],
  ['외부 도구 연결', [
    ['MCP 서버 개발', mcpSdk],
    ['Godot', /\bgodot\b/], ['Blender', /\bblender\b/], ['Figma', /\bfigma\b/],
    ['PostgreSQL', /\bpostgres(?:ql)?\b/], ['SQLite', /\bsqlite\b/], ['MySQL', /\bmysql\b/],
    ['Excel', /\bexcel\b/], ['Kubernetes', /\bkubernetes\b/], ['Slack', /\bslack\b/],
  ]],
])

// For these heterogeneous tasks, require a specific operation. A common
// runtime or platform alone is particularly misleading here.
for (const task of ['전문 업무', '글쓰기·교정', '번역', '개발 환경·도구', '스킬·확장', 'UI 디자인', '노트·문서 작성', '조사·분석']) {
  taskSignals.set(task, new Set(intents.get(task).map(([label]) => label)))
}

// A service and its client can mention exactly the same technology. Use
// affirmative descriptions of the product itself to distinguish their jobs.
function role(task, description, text) {
  if (task === '외부 도구 연결') {
    if (/\bmcp (?:gateway|proxy)\b|\b(?:proxy|gateway|management layer) for [^.,|]{0,42}\bmcp servers?\b/.test(text)) return 'proxy'
    if (mcpSdk.test(text)) return 'sdk'
    if (/\bmcp clients?\b/.test(text)) return 'client'
    if (/\bmcp servers?\b/.test(text)) return 'endpoint'
  }
  if (/\b(?:installer|package manager|setup script|deployment stack)\b/i.test(description)) return 'installer'
  if (task === '이미지 생성') {
    if (/\b(?:training scripts?|train(?:er|ing)|fine.tuning)\b/i.test(description)) return 'training'
    if (/\b(?:gui|web[- ]?(?:ui|user[- ]interface)|user interface)\b/i.test(description)) return 'image-ui'
  }
  if (task === '코드 작성' && /\b(?:orchestration|orchestrator|workspace for|proxy for|registry|mission control)\b/i.test(description)) return 'coding-support'
  if (/\b(?:plug-?in|bindings? for|extension for|client for|addon for|app for)\b/i.test(description)) return 'extension'
  if (task === '벡터 검색' && /\bvector (?:database|db)\b/i.test(description) &&
      !/\b(?:using|on top of|built on|uses?|with)\b.{0,32}\bvector (?:database|db)\b/i.test(description)) return 'database'
  if (task === '로컬 모델 실행' && /\b(?:llms? inference|inference engine|run(?:ning)?\b.{0,110}\b(?:models?|llms?))\b/i.test(description)) return 'runtime'
  if (task === '모델 서빙' && /\b(?:(?:llms?|language models?)\b.{0,35}\b(?:serving|inference server)|serv(?:e|es|ing)\b.{0,55}\b(?:llms?|language models?))\b/i.test(description)) return 'server'
  return 'tool'
}

function evidence(node, kind, text, { description, topics, tags }) {
  const { task } = node
  const clues = new Set()
  if (!task || task === '기타' || node.purpose === '교육·자료' || /자료 모음|학습 자료|강의·실습|논문·연구 자료|프롬프트 자료/.test(task) ||
      learning.test(description) || topics.includes('awesome-list') || /^awesome[-_]/i.test(node.name)) return clues

  for (const tag of tags) {
    if (tag && !broad.test(tag)) clues.add(aliases.get(tag.toLowerCase()) ?? tag)
  }
  if (kind === 'proxy') clues.add('MCP 게이트웨이')
  if (kind === 'database') clues.add('벡터 검색')
  if (kind === 'runtime') {
    clues.add('로컬 추론')
    if (tags.includes('LLM')) clues.add('언어 모델')
  }
  if (kind === 'server') clues.add('모델 서빙')
  for (const [label, pattern] of intents.get(task) ?? []) {
    if (pattern.test(text)) clues.add(label)
  }
  for (const topic of topics) {
    const label = aliases.get(topic.toLowerCase().replaceAll('_', '-'))
    if (label) clues.add(label)
    if ((kind === 'runtime' || kind === 'server') && modelTopics.has(topic.toLowerCase())) {
      clues.add(modelTopics.get(topic.toLowerCase()))
    }
  }
  // A runtime's own product name is not an additional feature it shares
  // with clients importing it.
  if (kind === 'runtime' || kind === 'server') {
    for (const label of clues) if (label.toLowerCase() === node.name?.toLowerCase()) clues.delete(label)
  }
  return clues
}

function compareId(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

// Shared vocabulary refines an existing match. It cannot establish one.
// Count repeated words just once, regardless of topic and description overlap.
const noise = /^(?:the|with|and|for|from|your|using|that|this|you|are|can|all|our|any|into|based|use|built|build|open|source|free|model|models|powerful|tools?|projects?|platform|framework|system|app|data|powered|learning|deep|language|inference|running|java|scala|ruby|php|kotlin|swift|dart|html|css|jupyter|notebook)$/i
function vocabulary({ description, topics }, clues) {
  const words = new Set()
  const text = [description, ...topics].join(' ').toLowerCase().replace(/https?:\/\/\S+/g, '')
  const credited = new Set([...clues].map(label => label.toLowerCase()))
  for (const word of text.match(/[\p{L}][\p{L}\p{N}]{2,}/gu) ?? []) {
    if (!noise.test(word) && !broad.test(word) && !aliases.has(word) && !credited.has(word)) words.add(word)
  }
  return words
}

function sharedDetail(a, b, rarity) {
  const total = a.mass + b.mass
  if (!total) return 0
  const [small, large] = a.words.size < b.words.size ? [a.words, b.words] : [b.words, a.words]
  let common = 0
  for (const word of small) if (large.has(word)) common += rarity.get(word)
  // Even the strongest lexical overlap must not outweigh a matched technology.
  return Math.round(18000 * common / total) / 1000
}

// Do not direct every equal-scoring node to the same alphabetic first ten.
// Use a stable content-based pair order; IDs only break indistinguishable ties.
function contentKey({ description, topics, tags }) {
  const text = [description, ...[...topics, ...tags].sort()].join('|')
  let key = 0
  for (let i = 0; i < text.length; i++) key = Math.imul(key ^ text.charCodeAt(i), 16777619)
  return key
}

function offer(list, index, score, label, order) {
  let pos = list.length
  while (pos) {
    const last = list[pos - 1]
    if (score < last.score || (score === last.score && (order > last.order ||
      (order === last.order && index > last.index)))) break
    pos--
  }
  if (pos >= LIMIT) return
  list.splice(pos, 0, { index, score, label, order })
  if (list.length > LIMIT) list.pop()
}

function reason({ task, kind }, label) {
  if (kind === 'proxy') return '두 도구 모두 외부 도구 연결에 쓰이는 MCP 프록시입니다.'
  if (kind === 'endpoint' || kind === 'client') {
    const type = kind === 'endpoint' ? '서버' : '클라이언트'
    return `두 도구 모두 ${task}에 쓰이는 ${label} 관련 MCP ${type}입니다.`
  }
  if (kind === 'database') return '두 도구 모두 벡터 검색용 데이터베이스입니다.'
  if (modelTopics.has(label.toLowerCase())) return `${task}에 쓰이는 두 도구의 공통 GitHub 주제는 ${label}입니다.`
  if (kind === 'runtime' && label === '언어 모델') return '두 도구 모두 LLM의 로컬 모델 실행을 지원합니다.'
  if (kind === 'server' && label === 'CUDA') return '두 도구 모두 언어 모델 서빙에 쓰이며 공통 기술은 CUDA입니다.'
  if (kind === 'server') return '두 도구 모두 언어 모델 서빙을 지원합니다.'
  if (task === '로컬 모델 실행' && label === '로컬 추론') return '두 도구 모두 로컬 모델 실행을 지원합니다.'
  if (task === label) return `두 도구 모두 ${task}에 쓰입니다.`
  return `${task}에 쓰이는 두 도구의 공통점은 ${label}입니다.`
}

export function similarLinks(nodes) {
  const groups = new Map()
  const rows = []
  const seen = new Set()
  const rarity = new Map()
  for (const node of [...nodes].sort((a, b) => compareId(a.id, b.id))) {
    const facts = signals(node)
    const text = intents.has(node.task)
      ? [facts.description, ...facts.topics].join('|').toLowerCase().replace(/[-_]+/g, ' ')
      : ''
    const kind = role(node.task, facts.description, text)
    const clues = evidence(node, kind, text, facts)
    if (!clues.size || seen.has(node.id)) continue
    seen.add(node.id)
    const key = node.task + ':' + kind
    const group = groups.get(key) ?? new Map()
    groups.set(key, group)
    const postings = []
    const primary = taskSignals.get(node.task)
    for (const label of [...clues].sort()) {
      const ids = group.get(label) ?? []
      group.set(label, ids)
      ids.push(rows.length)
      const context = supporting.has(label) || (primary && !primary.has(label)) ||
        (label === '로컬 추론' && node.task !== '로컬 모델 실행') ||
        (label === 'RAG' && node.task !== '문서 검색·질의응답')
      postings.push({ label, ids, context })
    }
    // First establish candidates, then refine them with supporting terms.
    postings.sort((a, b) => Number(a.context) - Number(b.context))
    const breadth = postings.filter(entry => !entry.context).length
    const words = vocabulary(facts, clues)
    for (const word of words) rarity.set(word, (rarity.get(word) ?? 0) + 1)
    rows.push({ id: node.id, task: node.task, kind, postings, breadth, best: [], words, key: contentKey(facts) })
  }
  for (const [word, count] of rarity) {
    rarity.set(word, count === 1 ? 0 : Math.round(100 * Math.log2(rows.length / count)))
  }
  for (const row of rows) {
    row.mass = 0
    for (const word of row.words) row.mass += rarity.get(word)
  }

  // The index restricts comparisons to shared evidence in the same task.
  // Only one row of candidate scores and ten choices per tool are retained.
  for (const [i, row] of rows.entries()) {
    const candidates = new Map()
    for (const { label, ids, context } of row.postings) {
      if (ids.length < 2) continue
      // A protocol or platform can refine a match, but must not create one.
      if (context && !candidates.size) break
      const points = Math.round((context ? 15 : 100) * Math.log2(1 + rows.length / ids.length))
      const priority = context ? 0 : label === row.task ? 1 : points
      for (const j of ids) {
        if (j >= i) break
        const match = candidates.get(j)
        if (!match && context) continue
        if (!match) candidates.set(j, { score: points, priority, label, overlap: 1, model: 0 })
        else {
          // Several model names still describe one kind of commonality.
          // Count the best supported one once and use it in the explanation.
          if (modelTopics.has(label.toLowerCase())) {
            if (points > match.model) {
              match.model = points
              match.detail = label
            }
            continue
          }
          match.score += points
          if (!context) match.overlap++
          if (priority > match.priority) Object.assign(match, { priority, label })
          if (!match.detail && (label === '언어 모델' || label === 'CUDA')) match.detail = label
        }
      }
    }
    for (const [j, match] of candidates) {
      const other = rows[j]
      // A focused alternative should outrank a platform sharing only one of
      // many different functions. Give the overlap ratio a quarter of the vote.
      const overlap = 2 * match.overlap / (row.breadth + other.breadth)
      const score = match.score * (.75 + .25 * overlap) + match.model / 3 + sharedDetail(row, other, rarity)
      const label = match.detail && (match.label === '로컬 추론' || match.label === '모델 서빙')
        ? match.detail : match.label
      const order = Math.imul(row.key ^ other.key, 2654435761) >>> 0
      offer(row.best, j, score, label, order)
      offer(other.best, i, score, label, order)
    }
  }

  const links = []
  for (const [i, row] of rows.entries()) {
    for (const { index: j, score, label } of row.best) {
      if (j < i && rows[j].best.some(choice => choice.index === i)) continue
      links.push({
        source: rows[Math.min(i, j)].id, target: rows[Math.max(i, j)].id,
        weight: 12 * score / (score + 800), reason: reason(row, label),
      })
    }
  }
  return links.sort((a, b) => compareId(a.source, b.source) || compareId(a.target, b.target))
}
