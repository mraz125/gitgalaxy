import test from 'node:test'
import assert from 'node:assert/strict'
import * as search from '../src/graphUtils.js'
import { prepareDiscovery } from '../src/discovery.js'

function repo(id, stars, fields = {}) {
  const [owner, name] = id.split('/')
  return { id, owner, name, stars, topics: [], description: '', language: 'Go', ...fields }
}

const hits = (nodes, query, limit = Infinity) => search.getSearchMatches(nodes, query, limit).map(n => n.id)

test('name and owner hits beat popular topics, with stars then ID resolving ties within a tier', () => {
  const nodes = [
    repo('sky/index', 9000, { topics: ['starfish'] }),
    repo('starfish-lab/client', 4000),
    repo('sky/starfish-ui', 2000),
    repo('sky/starfish', 20),
    repo('sea/starfish', 20),
    repo('reef/starfish', 30),
  ]
  assert.deepEqual(hits(nodes, ' STARFISH '), [
    'reef/starfish', 'sea/starfish', 'sky/starfish', 'sky/starfish-ui', 'starfish-lab/client', 'sky/index',
  ])
  assert.deepEqual(hits(nodes, 'starfish', 1), ['reef/starfish'])
  assert.equal(search.findRepoByQuery(nodes, 'starfish'), null)
})

test('a pasted GitHub address never resolves to a prefix, description or other repository', () => {
  const nodes = [repo('sky/starfish-ui', 100), repo('sky/starfish', 1), repo('sky/web', 9, {description:'See sky/starfish.'})]
  const url = 'https://github.com/SKY/StarFish.git/tree/main?tab=readme#here'
  assert.deepEqual(hits(nodes, url), ['sky/starfish'])
  assert.deepEqual(hits(nodes.slice(0, 1), url), [])
  assert.equal(search.findRepoByQuery(nodes, 'SKY/starfish')?.id, 'sky/starfish')
  assert.deepEqual(hits(nodes, 'sky/starfish', 1), ['sky/starfish'])
})

test('description search matches a whole word or phrase, below topics, with no substring, negation or oversized text', () => {
  const nodes = [
    repo('demo/writer', 800, {description:'A tool for Starfish Charts.'}),
    repo('demo/reference', 1, {topics:['starfish']}),
    repo('demo/else', 1000, {description:'Starfishes and charts.'}),
    repo('demo/huge', 900, {description:'Starfish charts. ' + 'x'.repeat(4096)}),
    repo('demo/no', 700, {description:'Works without Starfish charts.'}),
    repo('demo/negative', 900, {description:'Starfish charts are not supported.'}),
    repo('demo/false', 600, {description:'No support for Starfish charts.'}),
  ]
  assert.deepEqual(hits(nodes, 'STARFISH charts'), ['demo/writer'])
  assert.deepEqual(hits(nodes.slice(0, 5), 'starfish'), ['demo/reference', 'demo/writer'])
  assert.equal(search.findRepoByQuery(nodes, 'starfish charts')?.id, 'demo/writer')
  assert.deepEqual(hits(nodes, 'for Star'), [])
  assert.deepEqual(hits(nodes, 'a'), ['demo/negative', 'demo/false', 'demo/reference'])
})

test('Korean purpose queries, abbreviations and technical evidence stay scoped', () => {
  const {nodes} = prepareDiscovery({nodes:[
    repo('demo/guide', 100, {description:'A tutorial on speech recognition.'}),
    repo('demo/voice', 50, {description:'Speech recognition toolkit.'}),
    repo('demo/storage', 200, {topics:['storage']}),
    repo('demo/retrieval', 5, {topics:['rag']}),
    repo('demo/avoid', 100, {description:'Works without LangChain or agent frameworks.'}),
    repo('demo/use', 90, {description:'Built with LangChain.'}),
    repo('demo/langchain', 10),
    repo('demo/nolang', 10, {language:null}),
  ]})
  assert.deepEqual(hits(nodes, '미지정'), ['demo/nolang'])
  assert.deepEqual(hits(nodes, '음성 인식'), ['demo/voice'])
  assert.deepEqual(hits(nodes, 'speech recognition'), ['demo/voice'])
  assert.deepEqual(hits(nodes, 'RAG'), ['demo/retrieval'])
  assert.deepEqual(hits(nodes, 'LangChain'), ['demo/langchain', 'demo/use'])
  assert.deepEqual(hits(nodes, '랭체인'), ['demo/langchain', 'demo/use'])
})

test('the strongest matching evidence is shared by ranking and Korean result labels', () => {
  assert.equal(typeof search.searchReason, 'function')
  const node = repo('lab/starfish', 100, {topics:['starfish', 'mammals'], taskId:'summary', tags:['MCP'],
    language:'Kotlin', description:'Collects ocean charts.'})
  for (const [query, label] of [
    ['lab/starfish', /저장소/], ['Starfish', /이름 일치/], ['star', /이름 일부/],
    ['lab', /소유자/], ['mammals', /토픽/], ['문서 요약', /용도/],
    ['Kotlin', /언어/], ['MCP', /기술/], ['ocean charts', /설명/],
  ]) {
    assert.deepEqual(hits([node], query), [node.id], query)
    assert.match(search.searchReason(node, query), label, query)
  }
  for (const query of ['', '   ', 'absent', 'https://github.com/lab/star']) {
    assert.deepEqual(hits([node], query), [])
    assert.equal(search.searchReason(node, query), '')
  }
})

test('an explicit mention in the description never demotes a matching technology tag', () => {
  const strong = repo('demo/client', 162209, {taskId:'chat', tags:['OpenAI API']})
  const smaller = repo('demo/notebook', 506, {taskId:'chat', tags:['OpenAI API']})
  const detailed = {...strong, description:'Supports Ollama and the OpenAI API.'}
  for (const query of ['OpenAI API', 'OpenAI']) {
    assert.deepEqual(hits([smaller, strong], query), ['demo/client', 'demo/notebook'])
    assert.deepEqual(hits([smaller, detailed], query), ['demo/client', 'demo/notebook'])
    assert.match(search.searchReason(detailed, query), /설명/)
    assert.match(search.searchReason(smaller, query), /기술/)
  }
})

test('name-only filtering accepts normalized IDs, exact and partial names and name aliases only', () => {
  assert.equal(typeof search.matchesRepoName, 'function')
  const node = repo('org/LangChain', 500, {
    topics:['framework'], taskId:'summary', tags:['LangChain','MCP'], description:'Summarize ocean charts.',
  })
  for (const query of ['ORG/langchain', ' https://github.com/org/LangChain.git/issues/2?x#y ', ' LangCHAIN ', 'chain', '랭체인']) {
    assert.equal(search.matchesRepoName(node, query), true, query)
  }
  for (const query of ['org', 'org/lang', 'github.com/org/lang', 'MCP', 'framework', 'Go', '문서 요약', 'ocean charts', 'missing', '']) {
    assert.equal(search.matchesRepoName(node, query), false, query)
  }
  const companion = repo('langchain-ai/client', 900, {tags:['LangChain'], description:'Uses LangChain.'})
  assert.equal(search.matchesRepoName(companion, 'langchain'), false)
  assert.equal(search.matchesRepoName(companion, '랭체인'), false)
  assert.equal(search.matchesRepoName(node, '랭체인'), true)
  assert.equal(search.matchesRepoName({...node, tags:[]}, '랭체인'), false)
  assert.match(search.searchReason(node, 'org/lang'), /경로/)
  assert.equal(search.searchReason(node, 'https://github.com/org/lang'), '')
})
