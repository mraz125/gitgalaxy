import { isRepoId } from './viewState.js'

const MAX_BYTES = 1024 * 1024
const FILE_TYPES = new Set(['', 'application/json', 'text/json', 'text/plain', 'application/octet-stream'])
const INVALID = '올바른 GitGalaxy 저장 목록 파일이 아닙니다.'
const TOO_LARGE = '1 MiB 이하의 저장 목록 파일을 선택해 주세요.'

function distinctIds(ids) {
  if (!Array.isArray(ids)) throw new Error(INVALID)
  const seen = new Set()
  return ids.filter(id => {
    if (!isRepoId(id)) throw new Error(INVALID)
    const key = id.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function bookmarkJSON(savedIds) {
  return JSON.stringify({ version: 1, ids: distinctIds(savedIds) })
}

export function bookmarkLimitExceeded(ids) {
  // Valid repository IDs and the file fields are ASCII, so length equals bytes.
  return bookmarkJSON(ids).length > MAX_BYTES
}

export function exportBookmarks(savedIds) {
  const text = bookmarkJSON(savedIds)
  if (text.length > MAX_BYTES) throw new Error('저장 목록이 1 MiB를 초과해 내보낼 수 없어요.')
  return text
}

export async function readBookmarkFile(file) {
  const type = (file?.type || '').split(';', 1)[0].trim().toLowerCase()
  if (!file || !/\.json$/i.test(file.name) || !FILE_TYPES.has(type) ||
      !Number.isSafeInteger(file.size) || file.size <= 0) {
    throw new Error('GitGalaxy에서 내보낸 JSON 파일을 선택해 주세요.')
  }
  if (file.size > MAX_BYTES) throw new Error(TOO_LARGE)

  let bytes
  try {
    bytes = await file.arrayBuffer()
  } catch {
    throw new Error('파일을 읽을 수 없어요. 다시 선택해 주세요.')
  }
  if (bytes.byteLength > MAX_BYTES) throw new Error(TOO_LARGE)
  if (bytes.byteLength !== file.size) throw new Error(INVALID)

  let data
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    // Neither IDs nor field names contain colons. Reject duplicate keys that
    // JSON.parse would otherwise silently replace with the last occurrence.
    if (text.split(':', 4).length !== 3) throw new Error(INVALID)
    data = JSON.parse(text)
  } catch {
    throw new Error(INVALID)
  }
  if (data?.version !== 1 || Object.keys(data).length !== 2) throw new Error(INVALID)
  return distinctIds(data.ids)
}

export function newBookmarks(savedIds, fileIds) {
  const saved = new Set(savedIds.map(id => id.toLowerCase()))
  return fileIds.filter(id => !saved.has(id.toLowerCase()))
}
