import { PURPOSES, TASKS, classifyPurpose, additionalTasks } from './purposes.js'
import { TECHNOLOGIES, techTags } from './technologies.js'
import { integrationLinks } from './integrations.js'
import { similarLinks } from './similarity.js'
import { getLanguageCounts, getSearchMatches, matchesRepoName } from './graphUtils.js'

// A few records contain tens of thousands of characters of unrelated text.
// Preserve their original text for readers, but use only names and topics
// when a description is too large to be a project summary.
const evidenceFor = node => node.description?.length > 4096 ? { ...node, description:null } : node

// An optional cache in the existing atlas avoids classifying thousands of
// descriptions on a phone. Old tabs can ignore it. A full graph or a cache
// from another schema falls back to the same code and input fields.
export function packDiscovery(nodes, generated_at) {
  return {
    version: 1, generated_at,
    rows: nodes.map(node => {
      const facts = evidenceFor(node)
      return [node.id, classifyPurpose(facts).taskId, ...techTags(facts)]
    }),
  }
}

function usable(cache, {nodes, generated_at}) {
  return cache?.version === 1 && cache.generated_at === generated_at && Array.isArray(cache.rows) && nodes.length === cache.rows.length &&
    cache.rows.every((row,i) => Array.isArray(row) && row[0] === nodes[i].id &&
      typeof row[1] === 'string' && Object.hasOwn(TASKS, row[1]) &&
      row.length <= TECHNOLOGIES.length + 2 &&
      row.slice(2).every((tag, index, tags) => TECHNOLOGIES.includes(tag) && tags.indexOf(tag) === index))
}

const pair = (a,b) => a < b ? a + '|' + b : b + '|' + a

export function prepareDiscovery(graph, cache) {
  const { rows } = usable(cache,graph) ? cache : packDiscovery(graph.nodes, graph.generated_at)
  const nodes = graph.nodes.map((node, i) => {
    const [,taskId,...tags] = rows[i]
    const { group, title:task } = TASKS[taskId]
    return { ...node, purpose:PURPOSES[group], group, task, taskId, tags, also:additionalTasks(evidenceFor(node), taskId) }
  })
  const facts = nodes.map(evidenceFor)
  const direct = integrationLinks(facts)
  const counts = new Map()
  for (const {source,target} of direct) {
    counts.set(source, (counts.get(source) || 0) + 1)
    counts.set(target, (counts.get(target) || 0) + 1)
  }
  for (const node of nodes) node.companions = counts.get(node.id) || 0
  const linked = new Set(direct.map(e => pair(e.source,e.target)))
  const similar = similarLinks(facts).filter(e => !linked.has(pair(e.source,e.target)))
  const links = [
    ...similar.map(e => ({...e, kind:'similar'})),
    ...direct.map(e => ({...e, kind:'together', weight:1})),
  ]
  const stats = { ...graph.stats, link_count:links.length,
    category_count:new Set(nodes.map(n => n.group)).size, similar:similar.length, together:direct.length }
  const tasks = new Map()
  for (const node of nodes) {
    for (const key of [node.taskId, ...node.also]) tasks.set(key, (tasks.get(key) || 0) + 1)
  }
  return {...graph, stats, nodes, links, tasks}
}

// Look across the whole index, so choosing a local runtime can still reveal a
// compatible chat client even if the list is restricted to runtimes or Go.
export function recommendations(graph, id, kind) {
  if (!id) return []
  const ids = new Map(graph.nodes.map(node => [node.id, node]))
  const rows = []
  for (const link of graph.links) {
    if (link.kind !== kind || (link.source !== id && link.target !== id)) continue
    const node = ids.get(link.source === id ? link.target : link.source)
    if (node) rows.push({...link, node})
  }
  return rows.sort((a,b) => (kind === 'similar' ? b.weight - a.weight : 0)
    || b.node.stars - a.node.stars
    || (a.node.id < b.node.id ? -1 : a.node.id > b.node.id ? 1 : 0))
}

export function facets(nodes, view, savedIds) {
  const {query, saved, minStars, language, category, purpose, task, tags = []} = view
  const savedSet = new Set(savedIds.map(id => id.toLowerCase()))
  const pool = nodes.filter(n => (!view.linked || n.companions) && n.stars >= minStars && (!saved || savedSet.has(n.id.toLowerCase())))
  const matches = query ? getSearchMatches(pool, query, Infinity) : pool
  const search = view.names && query ? matches.filter(node=>matchesRepoName(node,query)) : matches
  const base = search.filter(n => category === 'All' || n.categories.includes(category))
  const matchPurpose = n => (!purpose || n.group === purpose) && (!task || n.taskId === task || n.also?.includes(task))
  const matchLanguage = n => language === 'All' || (n.language || 'Unknown') === language
  const matchTags = n => tags.every(tag => n.tags.includes(tag))
  const byTags = base.filter(matchTags)
  // Selecting a new purpose replaces an old ?category= link. Other filters retain it.
  const byLanguage = (category === 'All' ? byTags : search.filter(matchTags)).filter(matchLanguage)
  const result = byTags.filter(n => matchLanguage(n) && matchPurpose(n))
  const groups = new Map(Object.keys(PURPOSES).map(key => [key,0]))
  const tasks = new Map(Object.keys(TASKS).map(key => [key,0]))
  const tech = new Map(TECHNOLOGIES.map(key => [key,0]))
  for (const n of byLanguage) {
    groups.set(n.group, groups.get(n.group) + 1)
    for (const key of [n.taskId, ...(n.also || [])]) tasks.set(key, tasks.get(key) + 1)
  }
  for (const n of result) for (const tag of n.tags) tech.set(tag, tech.get(tag) + 1)
  const counts = new Map(getLanguageCounts(byTags.filter(matchPurpose)))
  return {
    total:result.length, allPurposes:byLanguage.length, groups, tasks, tags:tech,
    languages:getLanguageCounts(nodes).map(([key]) => [key,counts.get(key) || 0]),
  }
}

// Navigation ideas only. These never create an edge or imply compatibility.
const nextTasks = {
  local:['chat','gateway','rag'], serve:['gateway','observe','benchmark'], gateway:['serve','chat','observe'],
  optimize:['local','serve','benchmark'], chat:['local','rag','gateway'], assistant:['memory','connect','workflow'],
  ocr:['rag','write','vector'], rag:['ocr','vector','chat'], crawl:['database','rag','research'],
  vector:['rag','database','serve'], database:['vector','research','observe'],
  coding:['review','editor','deploy'], editor:['coding','review','connect'], review:['coding','safety','workflow'],
  design:['coding','image','review'], agent:['connect','memory','observe'], workflow:['agent','connect','browser'],
  browser:['crawl','workflow','agent'], connect:['agent','assistant','workflow'], skills:['agent','coding','connect'],
  memory:['agent','assistant','vector'], write:['notes','tts','research'], research:['write','notes','rag'],
  meeting:['stt','summary','notes'], summary:['ocr','translate','rag'],
  slides:['research','image','write'], translate:['ocr','stt','tts'],
  notes:['stt','write','ocr'], business:['workflow','research','assistant'], image:['video','design','vision'],
  video:['stt','tts','audio'], vision:['ocr','dataset','benchmark'], spatial:['image','video','vision'],
  stt:['notes','write','tts'], tts:['video','audio','assistant'], audio:['video','stt','tts'],
  models:['local','tune','benchmark'], train:['dataset','tune','benchmark'], tune:['dataset','optimize','serve'],
  dataset:['train','tune','benchmark'], benchmark:['optimize','observe','safety'], observe:['benchmark','deploy','safety'],
  safety:['review','benchmark','observe'], deploy:['observe','gateway','serve'],
  course:['coding','models','local'], list:['course','paper','prompts'], paper:['models','train','dataset'],
  prompts:['chat','agent','benchmark'],
}

export function taskSuggestions(taskId, counts) {
  return (nextTasks[taskId] || []).filter(id => counts.get(id) > 0)
}
