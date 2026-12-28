import test from 'node:test'
import assert from 'node:assert/strict'
import { bookmarkLimitExceeded, exportBookmarks, readBookmarkFile, newBookmarks } from '../src/bookmarks.js'

const jsonFile = data => new File([data], 'GitGalaxy.JSON', { type: 'application/json' })
const limit = 1024 * 1024
const longIds = count => Array.from({ length: count }, (_, i) =>
  'o'.repeat(38) + '/' + String(i).padStart(100, 'r'))

test('a portable bookmark file contains only its version and distinct IDs, including missing repositories', async () => {
  const saved = Object.freeze(['Owner/Tool', 'owner/TOOL', 'gone/old.project', 'org/.github'])
  const text = exportBookmarks(saved)
  const ids = ['Owner/Tool', 'gone/old.project', 'org/.github']
  assert.deepEqual(JSON.parse(text), { version: 1, ids })
  assert.deepEqual(await readBookmarkFile(jsonFile(text)), ids)
  assert.throws(() => exportBookmarks(['owner/tool', { id: 'owner/tool', note: 'private' }]))
})

test('a preview keeps existing entries and rechecks the current list for additions before merging', async () => {
  const ids = await readBookmarkFile(jsonFile('{"version":1,"ids":["Owner/A","New/B","NEW/b","Gone/C"]}'))
  const current = Object.freeze(['owner/a', 'local/only'])
  assert.deepEqual(ids, ['Owner/A', 'New/B', 'Gone/C'])
  assert.deepEqual(newBookmarks(current, ids), ['New/B', 'Gone/C'])
  assert.deepEqual(newBookmarks([...current, 'new/B'], ids), ['Gone/C'])
  assert.deepEqual(newBookmarks([...current, 'new/B', 'Gone/C'], ids), [])
  assert.deepEqual(current, ['owner/a', 'local/only'])
})

test('two independently valid imports can produce an unexportable merged list', async () => {
  const all = longIds(7600)
  const existing = all.slice(0, 3800)
  const incoming = all.slice(3800)
  for (const ids of [existing, incoming]) {
    const text = exportBookmarks(ids)
    assert.equal(Buffer.byteLength(text), 539621)
    assert.equal(bookmarkLimitExceeded(ids), false)
    assert.deepEqual(await readBookmarkFile(jsonFile(text)), ids)
  }
  const merged = [...existing, ...newBookmarks(existing, incoming)]
  assert.equal(bookmarkLimitExceeded(merged), true)
  assert.throws(() => exportBookmarks(merged), /1 MiB/)
  assert.equal(bookmarkLimitExceeded([...existing, 'one/more']), false)
})

test('the merge limit includes the JSON wrapper, ignores case duplicates and permits exactly 1 MiB', () => {
  const ids = [...longIds(7384), 'o/' + 'x'.repeat(22)]
  assert.equal(Buffer.byteLength(exportBookmarks(ids)), limit)
  assert.equal(bookmarkLimitExceeded(ids), false)
  assert.equal(bookmarkLimitExceeded([...ids, ids[0].toUpperCase()]), false)
  ids[ids.length - 1] += 'y'
  assert.equal(bookmarkLimitExceeded(ids), true)
  assert.throws(() => exportBookmarks(ids), /1 MiB/)
})

test('a wrong, empty or oversized file is rejected before reading any bytes', async () => {
  let reads = 0
  const file = { name: 'list.json', size: 24, arrayBuffer() { reads++ } }
  for (const patch of [{ name: 'list.txt' }, { type: 'image/png' }, { size: 0 }, { size: limit + 1 }, { size: NaN }]) {
    await assert.rejects(readBookmarkFile({ ...file, ...patch }))
  }
  assert.equal(reads, 0)
})

test('a JSON file still opens when the operating system supplies no or generic type information', async () => {
  for (const type of ['', 'application/octet-stream', 'text/plain', 'application/json;charset=utf-8']) {
    const file = new File(['{"version":1,"ids":["a/b"]}'], 'list.json', { type })
    assert.deepEqual(await readBookmarkFile(file), ['a/b'])
  }
})

test('the byte limit is inclusive and is checked again after reading', async () => {
  const text = '{"version":1,"ids":["a/b"]}'
  assert.deepEqual(await readBookmarkFile(jsonFile(text.padEnd(limit))), ['a/b'])
  for (const length of [text.length + 1, limit + 1]) {
    await assert.rejects(readBookmarkFile({
      name: 'list.json', size: text.length,
      arrayBuffer: async () => new TextEncoder().encode(text.padEnd(length)).buffer,
    }))
  }
})

test('a damaged document or even one invalid ID prevents a partial import', async () => {
  for (const text of [
    'not-json', 'null', '[]', '{"ids":[]}', '{"version":2,"ids":[]}', '{"version":"1","ids":[]}',
    '{"version":1,"ids":"a/b"}', '{"version":1,"ids":[],"extra":true}',
    '{"version":1,"ids":["invalid"],"ids":["ok/repo"]}',
    '{"version":1,"ids":["ok/repo","https://github.com/owner/tool"]}',
    '{"version":1,"ids":["ok/repo","owner/.."]}', '{"version":1,"ids":["ok/repo",null]}',
    '{"version":1,"ids":["ok/repo",{"id":"x/y"}]}',
  ]) await assert.rejects(readBookmarkFile(jsonFile(text)), /GitGalaxy/)
  await assert.rejects(readBookmarkFile(jsonFile(new Uint8Array([0xff, 0x00, 0xfe]))), /GitGalaxy/)
})

test('file read failures never display the original exception or any file content', async () => {
  const file = { name: 'list.json', size: 24, async arrayBuffer() { throw Error('sensitive path') } }
  await assert.rejects(readBookmarkFile(file), error =>
    !error.message.includes('sensitive path') && error.message.includes('읽'))
})
