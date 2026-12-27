// Stable URL keys are separate from the Korean display labels. The collector's
// broad query buckets remain available to old links, never used as purposes.
export const PURPOSES = Object.freeze({
  dev: '코딩·개발',
  agent: '에이전트·자동화',
  office: '대화·업무',
  run: '모델 실행',
  data: '검색·데이터',
  media: '이미지·영상',
  sound: '음성·음악',
  train: '모델 학습',
  ops: '평가·운영',
  learn: '교육·자료',
  more: '기타',
})

// A task names what the user wants to do. Aliases help Korean searches that
// describe an outcome instead of naming a GitHub repo, model or acronym.
const definitions = [
  ['coding','dev','코드 작성','AI 코딩|코드 생성|코드 수정|코딩 도우미|개발 보조|개발 에이전트|바이브 코딩|coding agent'],
  ['review','dev','코드 검토·테스트','코드 리뷰|리뷰 자동화|버그 찾기|디버깅|테스트 자동화|코드 분석|code review'],
  ['design','dev','UI 디자인','화면 만들기|웹 디자인|디자인 도구|프론트엔드|웹사이트 제작|프론트 개발|UX'],
  ['editor','dev','개발 환경·도구','코드 편집기|터미널|개발 도구|IDE|SDK|CLI'],
  ['agent','agent','에이전트 개발','에이전트 만들기|AI 에이전트|멀티 에이전트|에이전트 프레임워크|에이전트 구축|agent framework'],
  ['workflow','agent','작업 자동화','워크플로|자동으로 작업|업무 자동화|노코드|자동 처리|workflow'],
  ['browser','agent','브라우저·PC 제어','브라우저 자동화|웹 자동화|컴퓨터 제어|컴퓨터 사용|데스크톱 제어|browser automation'],
  ['connect','agent','외부 도구 연결','MCP 서버|도구 연동|도구 연결|플러그인 만들기|MCP 도구|커넥터'],
  ['skills','agent','스킬·확장','에이전트 스킬|코딩 스킬|에이전트 확장|agent skills'],
  ['memory','agent','기억·맥락 관리','장기 기억|컨텍스트 관리|에이전트 메모리|대화 기억|agent memory'],
  ['chat','office','대화 화면','채팅 화면|대화형 UI|채팅 앱|채팅 도구|챗봇 UI|AI 채팅|웹 UI|LLM 웹 UI|LLM 채팅|chat interface'],
  ['assistant','office','개인 비서·챗봇','AI 비서|개인 비서|채팅봇|챗봇 만들기|도우미|personal assistant'],
  ['write','office','글쓰기·교정','글쓰기|작문|글 작성|문장 교정|소설 작성|맞춤법 검사'],
  ['translate','office','번역','텍스트 번역|문서 번역|영어 번역|자동 번역|번역기|translation'],
  ['summary','office','문서 요약','요약|문서 요약하기|PDF 요약|논문 요약|자료 요약|텍스트 요약|문서 정리|문서 요약 도구'],
  ['meeting','office','회의록 작성','회의록|회의 기록|회의 요약|회의 정리|회의 녹취|회의 메모|meeting notes'],
  ['slides','office','발표 자료 제작','발표 자료|슬라이드|프레젠테이션|PPT|피피티 만들기|PPT 제작|발표자료 만들기'],
  ['notes','office','노트·문서 작성','메모 정리|메모 앱|문서 작성|노트 작성|문서 편집|노트 정리'],
  ['research','office','조사·분석','리서치|심층 조사|보고서 작성|자료 조사|논문 검색|딥 리서치|deep research'],
  ['business','office','전문 업무','주식 분석|투자 분석|금융|의료|고객 지원|커머스|마케팅|생산성'],
  ['local','run','로컬 모델 실행','로컬 실행|내 PC에서 모델 실행|로컬 LLM|내 컴퓨터에서 실행|오프라인 AI|온디바이스|로컬 추론|local inference'],
  ['serve','run','모델 서빙','추론 서버|모델 제공|모델 API 배포|모델 배포|서버에서 모델 실행|LLM 서빙|inference server'],
  ['gateway','run','API 연결·라우팅','AI 게이트웨이|API 게이트웨이|모델 연결|API 프록시|여러 모델 연결|AI gateway'],
  ['optimize','run','추론 최적화','경량화|양자화|모델 압축|추론 가속|메모리 절약|quantization'],
  ['rag','data','문서 검색·질의응답','문서와 대화|내 문서 검색|문서에 질문|문서 기반 답변|문서 챗봇|검색 증강|지식 베이스|RAG 구축'],
  ['vector','data','벡터 검색','벡터 DB|벡터 데이터베이스|벡터 저장소|유사도 검색|임베딩 검색|시맨틱 검색|vector database'],
  ['crawl','data','웹 수집','웹 크롤링|웹사이트 수집|웹 스크래핑|웹 페이지 추출|웹 데이터 추출|크롤러|스크래퍼|web scraping'],
  ['ocr','data','PDF·글자 추출','PDF 글자 추출|문자 인식|스캔 문서|이미지 글자 추출|텍스트 추출|PDF 변환|문서 파싱|표 추출|OCR 인식|PDF 추출'],
  ['database','data','데이터 처리·저장','데이터 분석|데이터 가공|SQL|통계 분석|데이터베이스|지식 그래프'],
  ['image','media','이미지 생성','이미지 만들기|그림 그리기|그림 생성|사진 편집|이미지 편집|사진 만들기|image generation'],
  ['video','media','영상 제작·편집','영상 만들기|동영상 만들기|동영상 편집|비디오 편집|동영상 생성|영상 생성|영상 편집|video generation'],
  ['vision','media','이미지 인식','사진 분석|객체 탐지|사물 인식|시각 인식|이미지 분류|컴퓨터 비전|object detection'],
  ['spatial','media','3D·공간 처리','3D 모델링|입체 모델|3차원|3D 생성|3D 편집|3D reconstruction'],
  ['stt','sound','음성 인식','음성을 텍스트로|말을 글로|받아쓰기|녹취록|자막 생성|음성 전사|speech to text|speech recognition'],
  ['tts','sound','음성 합성','텍스트를 음성으로|글을 말로|목소리 복제|음성 생성|글 읽기|text to speech|voice cloning'],
  ['audio','sound','음악·오디오 처리','음악 생성|음원 분리|소리 편집|오디오 생성|작곡|audio processing'],
  ['models','train','모델·가중치','사전 학습 모델|공개 가중치|기반 모델|모델 구조|foundation model'],
  ['train','train','모델 훈련','분산 학습|모델 학습|강화 학습|사전 학습|훈련 도구|pretraining'],
  ['tune','train','미세 조정','파인튜닝|파인 튜닝|추가 학습|미세 튜닝|로라 학습|fine tuning'],
  ['dataset','train','학습 데이터','데이터셋|학습용 데이터|데이터 라벨링|합성 데이터|dataset'],
  ['benchmark','ops','성능 평가','벤치마크|품질 평가|정확도 측정|성능 비교|모델 평가|LLM 평가|AI 평가|LLM 벤치마크|evaluation'],
  ['observe','ops','추적·모니터링','관측 도구|로그 추적|비용 모니터링|성능 모니터링|실행 추적|observability'],
  ['safety','ops','보안·안전 점검','보안 검사|보안 도구|모델 안전|보안 점검|가드레일|safety'],
  ['deploy','ops','인프라 운영','배포 관리|서비스 운영|인프라 관리|격리 환경|샌드박스|클러스터 관리'],
  ['course','learn','강의·실습','학습 자료|입문 강좌|입문서|따라 만들기|튜토리얼|처음부터 배우기|tutorial'],
  ['list','learn','자료 모음','추천 목록|도구 모음|프로젝트 모음|예제 모음|자료 목록|awesome list'],
  ['paper','learn','논문·연구 자료','논문 구현|연구 코드|연구 자료|논문 모음|research paper'],
  ['prompts','learn','프롬프트 자료','프롬프트 모음|프롬프트 작성|프롬프트 엔지니어링|prompt engineering'],
  ['other','more','기타','기타 도구'],
]

export const TASKS = Object.freeze(Object.fromEntries(definitions.map(([id, group, title, aliases]) =>
  [id, { group, title, aliases: aliases.split('|') }])))

const key = value => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const terms = definitions.map(([id,group,title]) => [
  id, [title, PURPOSES[group], ...TASKS[id].aliases].map(key),
])

export function matchIntents(input) {
  const q = key(input)
  if (q.length < 2) return []
  if (/(?:로컬|오프라인|내(?:컴퓨터|pc)|노트북|온디바이스)/.test(q) && /실행|돌리|추론|구동|돌려/.test(q)) return ['local']
  if (/회의(?:록|내용|녹음|기록|요약|정리)/.test(q)) return ['meeting']
  if (/(?:영어|영문|한글|한국어|외국어|일본어|중국어|문서|텍스트|pdf|자동|번역기).*번역|번역(?:을|하|해)/.test(q)) return ['translate']
  if (/(?:문서|pdf|논문|글|자료|텍스트|보고서|책|본문).*요약/.test(q)) return ['summary']
  if (/(?:pdf|스캔|사진|이미지|문서)/.test(q) && /글자|문자|텍스트|추출|파싱|ocr/.test(q)) return ['ocr']
  if (/웹(?:사이트|페이지)?(?:에서)?(?:자료|데이터|내용|정보)?(?:를|을)?(?:스크래핑|가져오기|크롤링|수집)/.test(q)) return ['crawl']
  if (/(?:오디오|녹음|목소리|음성|말)(?:파일)?(?:을|를)?(?:글|문자|텍스트)/.test(q)) return ['stt']
  if (q === '음성변환') return ['stt','tts']
  if (/(?:글|문장|텍스트)(?:을|를)?(?:소리|말|음성)/.test(q)) return ['tts']
  const exact = terms.filter(([,names]) => names.includes(q)).map(([id]) => id)
  if (exact.length || !/[가-힣]/.test(q)) return exact
  return terms.filter(([,names]) => names.some(t => t.includes(q) || (t.length >= 4 && q.includes(t)))).map(([id]) => id)
}


// Project names and lead descriptions get more weight than incidental mentions
// in a long list of topics. Specific operations precede broad words like agent.
// Punctuation is normalized so "text-to-speech" and "text to speech" agree.
const rules = [
  ['course', 6, /tutorials?|from scratch|for beginners|bootcamp|course|lesson[s]?|step by step guide|learn.{0,24}by (?:doing|building)|cookbook|hands on|学习教程|入门教程|从零|教程|강의|튜토리얼/],
  ['list', 6, /awesome|curated (?:list|collection|resources)|hand picked (?:list|collection)|collection of (?:useful|open source|tools|papers|resources|projects|examples|links|guides|tutorials)|awesome[a-z]+|资源汇总|资源合集|자료 모음/],
  ['prompts', 4, /system prompts?|prompt (?:library|collection|optimizer|engineering|templates?|generator)|prompts? (?:list|leaks?)|提示词|프롬프트 모음/],
  ['stt', 5, /whisper(?:x|kit)?|speech (?:to text|recognition|transcription)|voice (?:to text|typing)|transcri(?:be|ption|ptions|bing)|dictation|automatic subtitles?|asr|wav2vec|语音识别|语音转文字|음성 인식/],
  ['tts', 5, /text to speech|tts|voice (?:cloning|studio|synthesis|synthesi[sz]er|generation)|speech (?:synthesis|generation)|synthesi[sz]e speech|语音合成|声音克隆|음성 합성/],
  ['audio', 3, /audio (?:processing|generation|editing|separation|effects|source|classification)|music (?:generation|synthesis|production|creation|separation)|vocal (?:separation|removal)|stem separation|musicgen|source separation|audio|音乐生成/],
  ['ocr', 6, /ocr|pdf (?:to|parsing|parser|extraction|extractor|conversion|converter)|(?:extract|convert|parse)\w* .{0,26}pdf|document (?:processing|parsing|recognition|layout|conversion|parser|extraction|understanding)|optical character|文字识别|文档解析|图文识别|문자 인식|텍스트.{0,6}추출/],
  ['crawl', 6, /web (?:scrap\w*|crawl\w*|extraction|data extraction|harvesting)|scraping|crawler|crawling|scrape (?:any|web)|scrapy|web pages to|website to markdown|scraper|웹 수집|爬虫|网页抓取/],
  ['vector', 6, /vector (?:storage|store|search|database|db|engine|index)|vector(?:db|store)|similarity search|approximate nearest|sentence embeddings|text embeddings|embedding models?|embeddings? (?:model|server|search)|semantic search|向量数据库|벡터 검색/],
  ['review', 5, /code (?:quality|review|analysis|auditing|intelligence|testing)|review (?:pull requests|code)|pull request (?:review|agent)|static analysis|automated testing|test automation|unit test|代码审查/],
  ['coding', 5, /(?:ai )?app builder|ai generated apps|ai (?:programming|coding|software engineer|code generation|code editor)|coding (?:assistant|agent|copilot|tool|ide)|code (?:generation|assistant|agent|completion|editing)|pair programmer|software engineering agent|vibe coding|develop(?:er|ment) (?:agent|copilot)|generate code|codingagent|编程助手|智能编程|코딩 에이전트/],
  ['design', 4, /design systems?|ui (?:components?|design|libraries|library|generation|kit)|web design|front end|frontend|figma|prototyping|uiux|ui ux|website builder|웹 디자인/],
  ['browser', 5, /web (?:browser|automation|agent)|browser (?:use|automation|agent|control|infrastructure)|headless browser|computer (?:use|control|agent)|gui agent|desktop automation|automate (?:your |the )?browser|浏览器自动化/],
  ['memory', 5, /(?:agent|ai|context|persistent|long term|llm) memor(?:y|ies)|memory (?:for|system|layer|engine|management)|context (?:management|compression|engineering|database)|retrieval memory|长期记忆/],
  ['skills', 4, /agent skills?|claude skills?|skills? (?:collection|for|framework|library|marketplace)|skills|claude code plugins?|插件合集/],
  ['connect', 5, /mcp (?:server|client|connector|toolkit|gateway|adapter|proxy|bridge|for)|model context protocol (?:server|client|implementation)|plugin for|integration for|mcpserver|mcpclient|mcp tools/],
  ['workflow', 3, /rpa tool|robotic process automation|workflow (?:automation|orchestration|builder|engine|management)|automation (?:platform|framework|workflow|tool)|automate|robotic process|no code automation|工作流|自动化工具|automation/],
  ['tune', 5, /fine ?tun(?:ing|e|er|ed|ers)|qlora|peft|instruction tuning|low rank adaptation|微调|파인튜닝/],
  ['dataset', 5, /datasets?|data (?:labeling|labelling|annotation|augmentation|curation)|synthetic data|training data|annotation tool|数据集/],
  ['train', 4, /training (?:framework|library|pipeline|infrastructure|platform|engine)|distributed training|deep learning (?:framework|library)|reinforcement learning|pre ?training|train (?:your|a|models|llms)|训练框架|분산 학습/],
  ['optimize', 5, /kv cache layer|tensorrt converter|optimized deep learning operations|inference (?:acceleration|optimization)|model (?:compression|quantization|pruning|optimization)|quantization|quantize|quantized|speculative decoding|kernel optimization|flash attention|kernel library|量化/],
  ['gateway', 5, /(?:llm|model|ai|api|openai|unified) (?:api gateway|gateway|proxy|router|routing)|api (?:proxy|router|aggregator|gateway)|unified (?:llm |ai )?api|llm routing|one api|reverse proxy|模型网关/],
  ['local', 5, /local (?:llms?|inference|model execution|ai runtime)|on device (?:llm|inference|ai)|run(?:ning)? .{0,54}(?:locally|on (?:your|a) (?:own )?(?:computer|pc|device|laptop|mac|phone|gpu))|offline inference|cpu inference|本地运行|로컬.{0,9}실행/],
  ['serve', 4, /model (?:serving|server|deployment)|(?:llm|inference|serving) (?:inference|serving|server|engine|runtime|service|framework)|ai (?:inference|serving|server)|serve (?:llms?|models)|inference and serving|inference (?:library|toolkit)|推理引擎/],
  ['observe', 5, /observability|tracing|monitoring|usage (?:monitor|tracker|dashboard)|cost (?:monitor|tracker|tracking)|track.{0,24}usage|experiment tracking|error tracking|可观测|监控/],
  ['safety', 5, /security|guardrails?|prompt injection|safety (?:evaluation|framework|testing)|red teaming|vulnerability|privacy protection|threat detection|security scanner|安全检测/],
  ['benchmark', 4, /benchmark(?:ing|s)?|evals?|evaluating|evaluation|leaderboard|evaluat(?:or|e)|load testing|stress test|性能测试|评估|评测/],
  ['video', 5, /video (?:editing|production|editor|generation|generator|creation|synthesis|maker|processing|enhancement|translation|builder|toolkit)|text to video|image to video|face swap|deepfake|generate .{0,16}videos?|短视频|视频生成/],
  ['spatial', 5, /3d (?:modeling|reconstruction|generation|rendering|scene|mesh|models?|segmentation|vision)|nerf|gaussian splatting|text to 3d|image to 3d|point clouds?|三维/],
  ['image', 4, /text to image|stable diffusion|comfyui|diffusion models?|image (?:generation|generator|editing|enhancement|creation|synthesis|inpainting|upscaling)|image to image|generate (?:ai )?images?|photo (?:editing|editor)|ai art|图像生成|绘画/],
  ['vision', 4, /computer vision|image (?:processing|classification|recognition|segmentation|analysis)|face (?:recognition|detection)|object detection|image recognition|visual recognition|visual question answering|yolo(?:v?\d+)?|视觉识别|图像识别/],
  ['chat', 5, /chat (?:app|application|interface|client|ui|platform|webui|frontend)|chatbot (?:interface|ui)|(?:llm|ai|gpt|chatgpt|chatbot|chat) (?:client|interface|web ui|webui|ui)|chatgpt (?:clone|alternative)|webui for (?:llms?|chat|ollama)|chat with .{0,20}models|聊天界面|채팅 앱/],
  ['translate', 5, /translat(?:or|e|ion|ing)|翻译|번역/],
  ['slides', 5, /slide(?:s|v)? (?:generator|generation|builder|deck[s]?)|presentations?|powerpoint|ppt|演示文稿/],
  ['meeting', 6, /meeting (?:notes?|assistant|minutes|transcription)|会议纪要|회의록/],
  ['summary', 4, /summari[sz](?:er|e|ation)|文档摘要|문서 요약/],
  ['write', 4, /writing assistant|writing tool|copywriting|grammar check|spell check|writing platform|novel writ(?:ing|er)|写作/],
  ['notes', 4, /note taking|notes? (?:app|taking|assistant)|mind map|whiteboard|笔记/],
  ['research', 4, /deep research|research (?:assistant|agent|engine)|automated research|literature review|market research|research reports?|scientific discovery|情报分析|深度研究/],
  ['business', 4, /trading|financial|stocks?|investment|finance|medical|healthcare|marketing|customer (?:support|service)|job search|resume builder|e commerce|productivity|personal finance|股票|金融|医疗|投研/],
  ['rag', 3, /retrieval augmented|document (?:search|indexing)|knowledge base|question answering|chat with (?:your|pdf|documents)|knowledge management|search engine|rag (?:pipeline|framework|system|application|platform)|knowledge graph|知识库|文档问答/],
  ['database', 3, /tokeni[sz](?:ers?|ation)|nlp preprocessing|columnar compression|database|data (?:analytics|analysis|pipeline|platform|processing|engineering|extraction|science|integration)|text to sql|etl|sql (?:generation|agent|query)|analytics|数据分析/],
  ['deploy', 4, /kubernetes|sandbox(?:es|ing)?|container orchestration|infrastructure (?:management|as code)|serverless|deployment platform|cloud platform|compute engine|orchestration platform|devops|self hosting|部署平台/],
  ['paper', 3, /paper implementation|official (?:pytorch |code )?implementation|code for .{0,16}paper|research (?:code|papers?)|arxiv|论文实现/],
  ['models', 3, /(?:family|series) of.{0,15}models|foundation model|pretrained|model weights|open weights?|model zoo|large (?:language|multimodal) models?|vision language models?|视觉语言模型|大语言模型/],
  ['editor', 2, /developer (?:tool|platform|experience)|toolkit for developers|terminal (?:emulator|app)|code editor|ide plugin|language server|developer tools|command line (?:tool|interface)|sdk|devtools|开发工具/],
  ['assistant', 3, /(?:ai|personal|virtual|voice|desktop|intelligent|chatgpt|smart) (?:assistant|companion|chatbot)|chatbots?|personal ai|bot for|assistant for|智能助手|个人助手|聊天机器人/],
  ['agent', 2, /agent (?:framework|development|orchestration|toolkit|runtime|engineering|platform|harness)|multi ?agent|(?:build|building|autonomous|orchestrate) (?:ai )?agents?|agentic (?:framework|platform)|intelligent agents?|智能体框架/],
]

const compiled = rules.map(([id, priority, pattern]) => [
  id, priority, new RegExp('(?:^|[^a-z0-9])(?:' + pattern.source + ')(?![a-z0-9])', 'i'),
])

// A short lead clause can state an unambiguous job even when a later
// sentence lists many secondary capabilities. Distinguish the measured
// system from its benchmark, and the model being trained from the trainer.
const statedJobs = [
  ['paper', /\b(?:papers? list|list of (?:research )?papers)\b/],
  ['deploy', /\b(?:web ?ui|management (?:ui|interface)) for (?:nginx|kubernetes|docker)\b/],
  ['local', /\bin browser (?:llm |model )?inference\b|\brun (?:llms?|models?) (?:directly )?in (?:the |your )?browser\b/],
  ['train', /\bfederated (?:ai|learning) framework\b/],
  ['video', /\b(?:youtube shorts|tiktok channel) (?:generation|automation)\b|framework for youtube shorts\b/],
  ['agent', /\bagent (?:\w+ )?ai framework\b/],
  ['paper', /\b(?:a |an? comprehensive )survey (?:for|on|of)\b/],
  ['coding', /\bcode writing assistant\b/],
  ['rag', /\bdocument retrieval (?:for|with|using)\b/],
  ['notes', /\beditor for (?:word|excel|powerpoint)\b/],
  ['agent', /\b(?:run a team of (?:ai )?agents|agent os)\b/],
  ['observe', /\b(?:ai agent monitoring|llm cost tracking)\b/],
  ['agent', /\b(?:toolkit for building, evaluating, and deploying|(?:library|framework) to build .{0,25}llm applications)\b/],
  ['course', /\bcode samples (?:for|used on|from)\b/],
  ['review', /\bai testers (?:for|that)\b/],
  ['write', /\b(?:ai humanizer|rewrite ai generated text)\b/],
  ['video', /\bvideo (?:search and )?summarization\b/],
  ['coding', /\btranslate .{0,15}(?:ui|design) .{0,25}into (?:\w+ ){0,2}code\b/],
  ['editor', /\b(?:expression evaluat\w*|read eval (?:print|visualize) loop|interpreter .{0,30}repl)\b/],
  ['paper', /\b(?:survey paper|survey of (?:large language|llm)|must read papers)\b/],
  ['list', /\bcurated.{0,24}(?:library|list) of .{0,30}resources\b/],
  ['agent', /\bagent development kit\b/],
  ['meeting', /\bmeeting (?:note taker|assistant|minutes|transcription)\b/],
  ['translate', /\b(?:translation (?:software|tool|app)|machine translation)\b/],
  ['summary', /^summari[zs]e\b.{0,50}(?:files|documents|pdf)/],
  ['benchmark', /\bperformance metrics for\b/],
  ['benchmark', /\b(?:we evaluate|evaluation (?:toolkit|suite|benchmark) for)\b/],
  ['list', /\b(?:community driven collection of|share and discover .{0,40}resources|collection of .{0,40}frameworks.{0,22}projects)\b/],
  ['course', /\b(?:colab|jupyter) notebooks? (?:covering|showing|demonstrating|teaching)\b/],
  ['deploy', /\b(?:installer for .{0,32}(?:stack|server)|self hosted deployment platform)\b/],
  ['course', /\broadmap to (?:becoming|learn)\b/],
  ['chat', /\b(?:llm|chatbot|chat) front ?end\b/],
  ['workflow', /\btranslate .{0,24}workflows into\b/],
  ['gateway', /\broute across (?:llms|models)\b/],
  ['agent', /\bframework for ai powered applications and agents\b/],
  ['editor', /\bpacks? (?:your|an?) (?:entire )?(?:git )?repository into\b/],
  ['course', /\b(?:tutorials?|lessons? for|learning journey|from scratch|for beginners)\b/],
  ['list', /^(?:a |an )?(?:curated |hand picked )?list of\b/],
  ['safety', /\b(?:anti scraper|captcha|penetration testing|security scanner)\b/],
  ['benchmark', /(?:\bbenchmark (?:for|of)|\bbenchmarking |^.{0,42}\bbenchmark$)/],
  ['editor', /\btype inference\b/],
  ['database', /\bcausal inference\b|extracting structured information/],
  ['tune', /^.{0,20}\bfine ?tune\b/],
  ['train', /\b(?:training framework|training pipeline)\b/],
  ['rag', /\b(?:hybrid|agentic|parsing free|enterprise|id based) rag\b|\brag (?:system|fastapi)\b/],
  ['serve', /\b(?:llm inference server|inference and serving engine|inference framework)\b/],
  ['local', /\brun(?:ning)? (?:llms?|models?) (?:inside|on|offline|locally)|\brunning offline on\b/],
]

function currentText(text) {
  return text.replace(/\b(?:will|does not|cannot|without|not yet|no support for|no) (?:\w+ ){0,3}(?:summari[sz]\w*|transcri\w*|speech recognition|ocr)\b/g,' ')
    .replace(/\b(?:speech recognition|ocr) free\b/g,' ')
}

function signals(node) {
  const clean = text => (text || '').toLowerCase().replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ')
  const name = clean(node.name)
  const intro = currentText(clean(node.description).slice(0, 420))
  const lead = intro.slice(0,105).split(/[!\n。]|\.\s/)[0]
  for (const [id, pattern] of statedJobs) if (pattern.test(lead)) return id
  if (/^awesome[-_]/i.test(node.name) && /(?:resources|curated|collection of)/i.test(intro)) return 'list'
  if (/[a-z\d]OCR$/.test(node.name) || /光学识别/.test(intro)) return 'ocr'
  const topics = (node.topics || []).map(clean)
  const labels = '|' + topics.join('|') + '|'
  let top = 0
  let taskId
  for (const [id, priority, re] of compiled) {
    const match = intro.search(re)
    const named = re.test(name)
    const tagged = re.test(labels)
    if (match < 0 && !named && !tagged) continue
    const lead = match < 0 ? 0 : (match <= 65 ? 7 : 4) - match / 500
    const score = priority + (named ? 7 : 0) + lead + (tagged ? 3 : 0)
    if (score > top) {
      taskId = id
      top = score
    }
  }
  if (taskId) return taskId
  for (const [id, pattern] of fallback) {
    if (pattern.test(name + '|' + intro + labels)) return id
  }
  return 'other'
}

// Sparse metadata can still name a specific operation or product type.
// Generic "AI" and "LLM" terms do not identify a job by themselves.
const fallback = [
  ['connect', /\bmcp\b/],
  ['coding', /\b(?:claude code|codex cli|coding|codegen)\b/],
  ['rag', /\b(?:rag|retrieval|graphrag|lightrag|search engine)\b/],
  ['serve', /\b(?:model inference|inference engine|llm serving)\b/],
  ['vision', /\b(?:yolo\w*|computervision)\b|\|vision\|/],
  ['editor', /\b(?:terminal|developer|programming|cli|ide|integrations?)\b/],
  ['agent', /\b(?:agentic|agents?|agentgpt|autogpt)\b|智能体/],
  ['assistant', /\b(?:chat|assistant|chatgpt bot|personal ai)\b/],
  ['workflow', /\b(?:workflows?|automate)\b/],
  ['dataset', /\bdata collection\b/],
  ['audio', /\b(?:speech|music|audio)\b/],
  ['paper', /\b(?:iclr|neurips|cvpr|icml|eccv|emnlp|acl 20)\b/],
  ['models', /\b(?:vlm|transformer models?|multimodal model)\b/],
]


// Review the principal job of projects with vague descriptions or multiple
// roles. Exact repository IDs avoid applying decisions to unrelated namesakes.
const reviewed = {
  optimize: ['ikawrakow/ik_llama.cpp'],
  connect: ['fnnx-ai/scikit-llm'],
  summary: ['steipete/summarize','thiswillbeyourgithub/wdoc'],
  translate: ['InkTimeRecord/TTime','OpenNMT/OpenNMT-py'],
  meeting: ['Zackriya-Solutions/meetily','Muesli-HQ/muesli'],
  safety: ['usestrix/strix'],
  vision: ['open-mmlab/mmdetection','google-ai-edge/mediapipe'],
  other: ['XTLS/Xray-core'],
  notes: ['XinaTian/MROffice','mrnote-ai/MRNote','IncarnaMind/IncarnaMind','iOfficeAI/OfficeCLI','dream-num/univer'],
  list: ['xitu/gold-miner','xu-xiang/everything-claude-code-zh','davideuler/architecture.of.internet-product','datawhalechina/daily-interview','thedaviddias/Front-End-Checklist','GitHubDaily/GitHubDaily'],
  write: ['blader/humanizer'],
  coding: ['Flame-Code-VLM/Flame-Code-VLM','OpenHands/OpenHands', 'pingdotgg/t3code', 'google-gemini/gemini-cli', 'can1357/oh-my-pi', 'aaif-goose/goose', 'Fission-AI/OpenSpec', 'github/spec-kit', 'bmad-code-org/BMAD-METHOD'],
  review: ['Graphify-Labs/graphify', 'morluto/rea'],
  design: ['nextlevelbuilder/ui-ux-pro-max-skill','shadcn-ui/ui','pbakaus/impeccable','wandb/openui','nexu-io/open-design','Leonxlnx/taste-skill'],
  editor: ['crmne/ruby_llm','eyaltoledano/claude-task-master','zbirenbaum/copilot.lua','srcbookdev/srcbook','rtk-ai/rtk','earendil-works/pi','herdrdev/herdr'],
  agent: ['hexo-ai/sia','rocketride-org/rocketride-server','bytedance/deer-flow','pydantic/pydantic-ai','agentscope-ai/agentscope','google/adk-python','tmc/langchaingo','langchain-ai/langchain','langchain-ai/langgraph','crewAIInc/crewAI','FoundationAgents/MetaGPT','agno-agi/agno'],
  workflow: ['n8n-io/n8n','langgenius/dify','langflow-ai/langflow','Significant-Gravitas/AutoGPT','paperclipai/paperclip'],
  skills: ['obra/superpowers','affaan-m/ECC','DietrichGebert/ponytail','msitarzewski/agency-agents','sickn33/agentic-awesome-skills','JuliusBrussee/caveman','github/awesome-copilot'],
  browser: ['browser-use/browser-use','vercel-labs/agent-browser'],
  memory: ['mksglu/context-mode','mem0ai/mem0','hindsightai/hindsight','thedotmack/claude-mem','MemPalace/mempalace','volcengine/OpenViking','headroomlabs-ai/headroom'],
  assistant: ['zhayujie/CowAgent','openclaw/openclaw','NousResearch/hermes-agent','HKUDS/DeepTutor'],
  chat: ['ParisNeo/lollms-webui','MiroMindAI/MiroFlow','lencx/ChatGPT','darrenburns/elia','open-webui/open-webui','LibreChat-AI/LibreChat','CherryHQ/cherry-studio','janhq/jan','chatboxai/chatbox','Mintplex-Labs/anything-llm'],
  research: ['liyedanpdx/reddit-ai-trends','poco-ai/Agentero','Tswoen/Paper-Agent','mvanhorn/last30days-skill','Panniantong/Agent-Reach','koala73/worldmonitor','sansan0/TrendRadar','lfnovo/open-notebook','karpathy/autoresearch'],
  business: ['TauricResearch/TradingAgents','openbq-org/OpenBB','coreyhaines31/marketingskills','gitroomhq/postiz-app'],
  local: ['gufo-org/gufo','mizorewww/laya-mlx','ROCm/FastFlowLM','guinmoon/LLMFarm','ollama/ollama','ggml-org/llama.cpp','mlc-ai/mlc-llm','mudler/LocalAI','abetlen/llama-cpp-python','AlexsJones/llmfit','lyogavin/airllm'],
  serve: ['GeeeekExplorer/nano-vllm','Tencent/TurboTransformers','bentoml/OpenLLM','Tencent/TNN','vllm-project/vllm','sgl-project/sglang','InternLM/lmdeploy','ModelTC/LightLLM','gpustack/gpustack'],
  gateway: ['7as0nch/mimo2codex','Ebony-Vinyl/dsh-our-free-model','BerriAI/litellm','Kong/kong','cheaper-inference/OmniRoute'],
  rag: ['Tencent/WeKnora','run-llama/llama_index','The-Vibe-Company/quivr','khoj-ai/khoj','onyx-dot-app/onyx','infiniflow/ragflow','HKUDS/LightRAG','VectifyAI/PageIndex','upstash/context7','pathwaycom/serviette','zylon-ai/private-gpt'],
  crawl: ['Evil0ctal/Douyin_TikTok_Download_API','firecrawl/firecrawl','D4Vinci/Scrapling'],
  vector: ['chroma-core/chroma','milvus-io/milvus','epsilla-cloud/vectordb','meilisearch/meilisearch'],
  ocr: ['PaddlePaddle/PaddleOCR','docling-project/docling','datalab-to/marker','The-Vibe-Company/megaparse'],
  database: ['nlpodyssey/spago','toon-format/toon','JohnSnowLabs/spark-nlp','yzhao062/pyod','google/magika','google/langextract','supabase/supabase'],
  image: ['Comfy-Org/ComfyUI','AUTOMATIC1111/stable-diffusion-webui','ATH-MaaS/ComfyUI-Copilot'],
  video: ['harry0703/MoneyPrinterTurbo','heygen-com/hyperframes','hacksider/Deep-Live-Cam'],
  stt: ['ggml-org/whisper.cpp','m-bain/whisperX','SYSTRAN/faster-whisper'],
  tts: ['coqui-ai/TTS','debpalash/VoiceStudio','jamiepine/voicebox'],
  models: ['BlinkDL/RWKV-LM','codertimo/BERT-pytorch','Facico/Chinese-Vicuna','EleutherAI/gpt-neox','lutzroeder/netron','modelscope/modelscope','onnx/onnx','huggingface/transformers'],
  train: ['tatsu-lab/stanford_alpaca','Lightning-AI/pytorch-lightning','BVLC/caffe','deepspeedai/DeepSpeed','hpcaitech/ColossalAI'],
  tune: ['thunlp/OpenPrompt','huggingface/alignment-handbook','hiyouga/LlamaFactory','tloen/alpaca-lora','unslothai/unsloth','kaito-project/aikit'],
  observe: ['dimthink/PriceAI','Dimillian/CodexMonitor','mlflow/mlflow','langfuse/langfuse','Arize-ai/phoenix','comet-ml/opik','netdata/netdata'],
  deploy: ['Dokploy/dokploy','ray-project/ray','replicate/cog'],
  course: ['AccumulateMore/CV','opea-project/GenAIExamples','origin-brain/beat-ai','alirezadir/Production-Level-Deep-Learning','CalvinXKY/InfraTech','MoonHighway/learning-react','harvard-edge/cs249r_book','liguodongiot/llm-action','microsoft/rag-time','rasbt/LLMs-from-scratch','labmlai/annotated_deep_learning_paper_implementations','microsoft/AI-For-Beginners','microsoft/ai-agents-for-beginners','Snailclimb/JavaGuide','shareAI-lab/learn-claude-code','patchy631/ai-engineering-hub','bojieli/ai-agent-book'],
  paper: ['google-research/google-research','thunlp/PromptPapers'],
  prompts: ['Unclecheng-li/AI_Animation','JushBJJ/Mr.-Ranedeer-AI-Tutor','microsoft/poml','danielmiessler/Fabric','f/prompts.chat','dair-ai/Prompt-Engineering-Guide','x1xhlol/system-prompts-and-models-of-ai-tools','asgeirtj/system_prompts_leaks','linshenkx/prompt-optimizer'],
}
const known = new Map(Object.entries(reviewed).flatMap(([key, ids]) =>
  ids.map(id => [id.toLowerCase(), key])))

export function classifyPurpose(node) {
  const taskId = known.get(node.id.toLowerCase()) ?? signals(node)
  const { group, title: task } = TASKS[taskId]
  return { taskId, group, task, purpose: PURPOSES[group] }
}

// A secondary action needs a direct, positive capability. It never changes
// map colour or creates similarities between tools with different main jobs.
export function additionalTasks(node, primary) {
  const {group}=TASKS[primary]
  if (['learn','ops','train','more'].includes(group)) return []
  const text=currentText((node.description || '').toLowerCase().replace(/[-_]/g,' '))
  const extra=[]
  const add = id => { if (id !== primary) extra.push(id) }
  if (/\b(?:pdfs?|documents?|files?|docx|notes|articles)\b|文档|문서/.test(text) &&
      /\b(?:summari[zs](?:e|es|er|ation|ing)|summaries)\b|文档摘要|문서 요약/.test(text)) add('summary')
  if ((primary === 'meeting' && /\b(?:speech recognition|transcription|speech to text)\b/.test(text)) ||
      (primary === 'crawl' && /离线语音转文字/.test(text))) add('stt')
  if (primary === 'translate' && /\bocr\b/.test(text)) add('ocr')
  return extra
}
