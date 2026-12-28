import { timestamp } from './payload.js'

// One public snapshot per app path. Keep a small receipt outside IndexedDB so
// an empty first visit never waits for a database, and a damaged record cannot
// supply its own matching checksum. No bookmarks or navigation state are cached.
const records = {
  read: key => access(key),
  write: (key, value, canWrite) => access(key, value, canWrite),
}

function access(key, value, canWrite) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('gitgalaxy:public:v1', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('snapshots')
    open.onerror = open.onblocked = () => reject(new Error('Cache unavailable'))
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('snapshots', value ? 'readwrite' : 'readonly')
        const store = tx.objectStore('snapshots')
        const read = store.get(key)
        let result
        read.onsuccess = () => {
          if (!value) {
            result = read.result
            return
          }
          // Keep a slower tab's earlier publication from replacing a newer one.
          const previous = timestamp(read.result?.stamp)
          if (!canWrite() || (previous <= Date.now() && previous > timestamp(value.stamp))) return
          store.put(value, key)
          result = true
        }
        tx.oncomplete = () => resolve(result)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        // Existing transactions finish before close, even on version changes.
        db.close()
      }
    }
  })
}

async function checksum(body) {
  const bytes = new TextEncoder().encode(body)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

export function createSnapshotCache({base, build, storage, records: database = records, timeoutMs = 150}) {
  const key = 'gitgalaxy:snapshot:v1:' + base
  let initialReceipt
  return {
    async read() {
      let timer
      try {
        const meta = storage ?? localStorage
        const receipt = meta.getItem(key)
        initialReceipt = receipt
        if (!receipt) return null
        const {build: savedBuild, stamp, hash} = JSON.parse(receipt)
        if (savedBuild !== build || !(timestamp(stamp) <= Date.now())) return null
        const record = await Promise.race([
          database.read(key),
          new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs) }),
        ])
        if (record?.build !== build || record.stamp !== stamp || typeof record.body !== 'string' ||
            await checksum(record.body) !== hash || meta.getItem(key) !== receipt) return null
        const payload = JSON.parse(record.body)
        return payload?.generated_at === stamp ? payload : null
      } catch {
        return null
      } finally {
        clearTimeout(timer)
      }
    },
    async write(payload) {
      try {
        const meta = storage ?? localStorage
        const stamp = payload.generated_at
        const body = JSON.stringify(payload)
        const hash = await checksum(body)
        // A tab running a previous bundle must not evict a later deployment,
        // even when both builds use the same publication timestamp.
        const canWrite = () => {
          try {
            const latest = meta.getItem(key)
            return !latest || latest === initialReceipt || JSON.parse(latest).build === build
          } catch {
            return false
          }
        }
        if (await database.write(key, {build, stamp, body}, canWrite) && canWrite()) {
          meta.setItem(key, JSON.stringify({build, stamp, hash}))
        }
      } catch {
        // Private browsing, unavailable crypto, quota and storage policies
        // must not turn a successful network request into a failed load.
      }
    },
  }
}
