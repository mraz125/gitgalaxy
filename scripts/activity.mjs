import assert from 'node:assert/strict'
import { kstDay, timestamp, validActivityFacts } from '../src/payload.js'

function record(value, keys) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), 'Invalid activity record')
  if (keys) assert.deepEqual(Object.keys(value).sort(), keys, 'Unexpected activity fields')
}

// JSON.parse would silently keep the last copy of a duplicate key. Count
// key separators outside JSON strings before and after parsing, including
// keys which spell the same name using different escape sequences.
export function parseActivity(text) {
  const data = JSON.parse(text)
  function keyCount(json) {
    return json.replace(/"(?:[^"\\]|\\.)*"/g,'').split(':').length - 1
  }
  assert.equal(keyCount(text),keyCount(JSON.stringify(data)),'Duplicate activity fields')
  return data
}

// Only publish the two differences, never the entire 31-day history in Pages.
// Join by stable numeric GitHub IDs, independent of project transfers and renames.
export function projectActivity(graph, summary, activity) {
  record(activity, ['generated_at','history','repos','version'])
  const {generated_at, history, repos} = activity
  assert.equal(activity.version,1)
  assert.ok(!Object.hasOwn(summary,'activity_version') || summary.activity_version === 1)
  assert.ok(timestamp(generated_at) <= timestamp(graph.generated_at))
  const current = generated_at === graph.generated_at
  // Release transition only. The prior collector did not retain these fields.
  // Previous observations may be shown by path with their own date, without gains.
  if (summary.activity_version) assert.ok(current,'Activity is out of date')
  assert.ok(Array.isArray(history) && history.length && history.length <= 31)
  const last = history.at(-1)
  const day = kstDay(last.started_at)
  const days = new Map()
  let previous = day - 31
  for (const entry of history) {
    record(entry,['stars','started_at'])
    const stamp = kstDay(entry.started_at)
    assert.ok(stamp > previous && timestamp(entry.started_at) <= timestamp(generated_at),'Invalid activity day')
    previous = stamp
    record(entry.stars)
    const pairs = Object.entries(entry.stars)
    assert.ok(pairs.length > 0 && pairs.every(([id,stars]) =>
      /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id)) && Number.isSafeInteger(stars) && stars >= 0),
    'Invalid activity counts')
    days.set(stamp,entry)
  }
  record(repos)
  const names = new Set()
  const numbers = new Set()
  for (const [name,row] of Object.entries(repos)) {
    assert.ok(/^[\w-]+\/[\w.-]+$/.test(name) && !/\/\.{1,2}$/.test(name) && !names.has(name.toLowerCase()))
    assert.ok(Array.isArray(row) && row.length === 5 && validActivityFacts(row,timestamp(generated_at)))
    const [id] = row
    assert.ok(Number.isSafeInteger(id) && id > 0 && Object.hasOwn(last.stars,id) && !numbers.has(id))
    names.add(name.toLowerCase())
    numbers.add(id)
  }
  assert.equal(numbers.size,Object.keys(last.stars).length,'Mismatched activity IDs')
  if (current) {
    assert.equal(last.started_at,summary.collection_started_at)
    assert.equal(names.size,graph.nodes.length,'Mismatched activity population')
  }
  const week = current ? days.get(day-7) : null
  const month = current ? days.get(day-30) : null
  const rows = graph.nodes.map(node => {
    const facts = repos[node.id]
    if (!current && !facts) return null
    assert.ok(facts,'Missing activity data')
    const [id,license,forks,open,pushed] = facts
    if (current) assert.equal(node.stars,last.stars[id],'Mismatched activity stars')
    const difference = prior => prior && Object.hasOwn(prior.stars,id) ? node.stars - prior.stars[id] : null
    return [node.id,license,forks,open,pushed,difference(week),difference(month)]
  })
  return {generated_at,started_at:last.started_at,first_at:history[0].started_at,
    week:week?.started_at ?? null,month:month?.started_at ?? null,rows}
}
