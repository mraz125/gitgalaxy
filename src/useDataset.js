import { prepareDiscovery } from './discovery.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadSnapshot } from './snapshot.js'
import { isStale } from './viewState.js'

const base = import.meta.env.BASE_URL
const day = 24 * 60 * 60 * 1000

export default function useDataset() {
  const [graph, setGraph] = useState(null)
  const [status, setStatus] = useState('loading')
  const [now, setNow] = useState(Date.now)
  const current = useRef(null)
  const controller = useRef(null)

  const update = useCallback(async () => {
    if (controller.current) return
    const job = new AbortController()
    controller.current = job
    const { signal } = job
    const timeout = setTimeout(() => job.abort(new Error('timeout')), 30000)
    setStatus(current.current ? 'checking' : 'loading')
    try {
      let expected
      // A tab kept open overnight only needs the small, public manifest to
      // find out whether another deployment has finished. Never call GitHub here.
      if (current.current) {
        const reply = await fetch(base + 'data/summary.json', { signal, cache: 'no-cache' })
        if (!reply.ok) throw new Error('No summary')
        const summary = await reply.json()
        expected = summary.generated_at
        if (!Number.isFinite(Date.parse(expected))) throw new Error('Invalid summary')
        const previous = Date.parse(current.current.generated_at)
        if (Date.parse(expected) > Date.now()) throw new Error('Future summary')
        if (previous <= Date.now() && Date.parse(expected) <= previous) {
          if (!signal.aborted) setStatus('same')
          return
        }
      }
      const data = await loadSnapshot({ base, compact: import.meta.env.PROD, signal, expected, prepare: prepareDiscovery })
      if (signal.aborted) return
      current.current = data
      setGraph(data)
      setStatus('ready')
    } catch {
      if (controller.current === job) setStatus('error')
    } finally {
      clearTimeout(timeout)
      if (controller.current === job) {
        controller.current = null
        setNow(Date.now())
      }
    }
  }, [])

  useEffect(() => {
    update()
    return () => {
      controller.current?.abort()
      controller.current = null
    }
  }, [update])

  useEffect(() => {
    if (!graph || location.protocol === 'file:') return
    function check() {
      setNow(Date.now())
      if (document.visibilityState === 'visible' && isStale(graph.generated_at)) update()
    }
    // Midnight UTC is 09:00 in Seoul. A delayed publication can also be
    // discovered when the visitor next opens this tab or checks the clock.
    const boundary = day - (Date.now() % day) + 1000
    // GitHub may publish well after the scheduled run. Check only the
    // manifest while overdue, and stop polling as soon as it is current.
    const delay = isStale(graph.generated_at, now) ? Math.min(boundary, 15 * 60_000) : boundary
    const timer = setTimeout(check, delay)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
    }
  }, [graph, now, update])

  return { graph, status, stale: graph && isStale(graph.generated_at, now), update }
}
