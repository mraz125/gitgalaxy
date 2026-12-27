import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon, Logo } from './Icons.jsx'
import FilterBar, { useDismiss } from './FilterBar.jsx'
import MapView from './MapView.jsx'
import RepositoryPane from './RepositoryPane.jsx'
import Search from './Search.jsx'
import useDataset from './useDataset.js'
import { getCategoryCounts, getLanguageCounts, getRelatedRepositories, getSearchMatches } from './graphUtils.js'
import { DEFAULT_VIEW, parseView, readSaved, SAVED_KEY, viewURL, writeSaved } from './viewState.js'
import { formatTime, num, pageOf, mapResults, orderResults } from './results.js'

const source = 'https://github.com/mraz125/gitgalaxy'
const getView = () => parseView(window.location.search)
const mobile = () => window.matchMedia('(max-width: 759px)').matches

// A shared page always refers to the same records, independent of screen height.
const PAGE_SIZE = 8
const NO_SAVES = []

function Timestamp({ graph, stale, status, update }) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  return <div ref={ref} className="timestamp">
    <button type="button" className={'time-btn' + (stale ? ' stale' : '')} onClick={() => setOpen(!open)}
      aria-expanded={open} aria-label={'데이터 업데이트 ' + formatTime(graph.generated_at, true)}>
      <Icon name="clock" size={20} /><time dateTime={graph.generated_at}>{formatTime(graph.generated_at)}</time>
    </button>
    {open && <div className="pop time-pop">
      <h3>데이터 업데이트</h3>
      <strong>{formatTime(graph.generated_at, true)}</strong>
      <p>{num(graph.nodes.length)}개 저장소 · 연결 {num(graph.links.length)}개</p>
      <p>공개 사이트의 데이터 수집은 매일 오전 9시(한국 시간)로 예약되어 있습니다.</p>
      {location.protocol !== 'file:' && stale && <p className="waiting">최근 예약 시각 이후의 데이터가 없습니다. GitHub 실행이나 게시가 늦어질 수 있습니다.</p>}
      <p className="muted">별 {num(graph.min_stars)}개 이상인 AI 관련 공개 저장소와 별도 검토한 프로젝트를 보여줍니다.</p>
      {location.protocol === 'file:' ? <p>로컬 미리보기에는 위 시각의 데이터가 포함되어 있습니다. 자동 갱신은 공개 사이트에서만 지원합니다.</p> :
      <button className="text-button" onClick={update} disabled={status === 'checking'}>
        <Icon name="refresh" size={15} /> {status === 'checking' ? '확인 중…' : '최신 데이터 확인'}
      </button>}
      <span role="status">{status === 'same' ? '새로 게시된 자료가 없어요.' :
        status === 'error' ? '확인할 수 없어 기존 자료를 표시합니다.' : ''}</span>
    </div>}
  </div>
}

function Explorer({ dataset }) {
  const { graph } = dataset
  const [view, setView] = useState(getView)
  const [savedIds, setSaved] = useState(() => readSaved())
  const [notice, setNotice] = useState('')
  const input = useRef(null)
  const pane = useRef(null)
  const previous = useRef(null)
  const timer = useRef(null)
  const returning = useRef(false)
  const notify = useCallback(text => {
    clearTimeout(timer.current)
    setNotice(text)
    timer.current = setTimeout(() => setNotice(''), 3000)
  }, [])

  const { category, language, minStars, query, saved, sort } = view
  const activeSaves = saved ? savedIds : NO_SAVES
  const catalog = useMemo(() => ({
    ids: new Set(graph.nodes.map(node => node.id.toLowerCase())),
    categories: getCategoryCounts(graph.nodes),
    languages: getLanguageCounts(graph.nodes),
    max: graph.nodes.reduce((highest, node) => Math.max(node.stars, highest), 0),
  }), [graph])
  const unavailable = useMemo(() => activeSaves.filter(id => !catalog.ids.has(id.toLowerCase())), [catalog, activeSaves])
  const results = useMemo(() => mapResults(graph, {category, language, minStars, query, saved}, activeSaves),
    [graph, category, language, minStars, query, saved, activeSaves])
  const ranked = useMemo(() => orderResults(results, sort), [results, sort])
  const selected = useMemo(() => view.selectedId && results.filtered.nodes.find(n =>
    n.id.toLowerCase() === view.selectedId.toLowerCase()), [view.selectedId, results])
  const related = useMemo(() => getRelatedRepositories(results.filtered, selected?.id), [results, selected])
  const pageInfo = pageOf(ranked, view.page, PAGE_SIZE)
  const missing = !selected && view.selectedId

  // Count the other filters in each menu, keeping zero-result choices available.
  const { categories, languages } = useMemo(() => {
    const options = (all, counts) => {
      const byName = new Map(counts)
      return all.map(([key]) => [key, byName.get(key) ?? 0])
    }
    const savedSet = new Set(activeSaves.map(id => id.toLowerCase()))
    const pool = graph.nodes.filter(node => node.stars >= minStars && (!saved || savedSet.has(node.id.toLowerCase())))
    const matches = query ? getSearchMatches(pool, query, Infinity) : pool
    const byLang = language === 'All' ? matches : matches.filter(n => (n.language || 'Unknown') === language)
    const byCategory = category === 'All' ? matches : matches.filter(n => n.categories.includes(category))
    return {
      categories: options(catalog.categories, getCategoryCounts(byLang)),
      languages: options(catalog.languages, getLanguageCounts(byCategory)),
    }
  }, [graph, catalog, activeSaves, saved, minStars, query, language, category])

  useLayoutEffect(() => {
    if (view.page === pageInfo.page) return
    const next = { ...view, page: pageInfo.page }
    history.replaceState(history.state, '', viewURL(next, location.pathname))
    setView(next)
  }, [view, pageInfo.page])

  function navigate(next, replace = false) {
    const url = viewURL(next, location.pathname)
    if (url === location.pathname + location.search) return
    // Only walk back to a known in-app list. A shared link may have
    // opened directly on a detail page without an earlier list entry.
    const prior = history.state?.galaxyDepth || 0
    const depth = next.selectedId && (!selected || prior) ? prior + 1 : 0
    history[replace ? 'replaceState' : 'pushState']({ galaxyDepth: depth }, '', url)
    setView(getView())
  }

  function choose(node, from) {
    if (!selected) {
      const origin = {
        from, id: node.id, scroll: scrollY, listTop: pane.current?.querySelector('.ranked')?.scrollTop || 0,
      }
      history.replaceState({ ...history.state, origin }, '')
    }
    navigate({ ...view, selectedId: node.id })
  }

  function back() {
    const depth = history.state?.galaxyDepth
    if (depth > 0) history.go(-depth)
    else navigate({ ...view, selectedId: '' }, true)
  }

  function change(patch) {
    navigate({ ...view, selectedId: '', page: 1, ...patch })
    if ('page' in patch && mobile()) pane.current?.scrollIntoView({ block: 'start' })
  }

  function reset() {
    navigate(DEFAULT_VIEW)
    window.scrollTo(0, 0)
  }

  function toggle(id) {
    const matches = value => value.toLowerCase() === id.toLowerCase()
    const next = savedIds.some(matches) ? savedIds.filter(value => !matches(value)) : [...savedIds, id]
    setSaved(next)
    if (!writeSaved(undefined, next)) notify('브라우저 저장이 차단돼 이 탭에서만 유지됩니다.')
    else notify(next.length > savedIds.length ? '이 브라우저에 저장했어요.' : '저장을 취소했어요.')
  }

  useEffect(() => {
    const pop = () => { returning.current = true; setView(getView()) }
    const saved = e => { if (e.key === SAVED_KEY || e.key === null) setSaved(readSaved()) }
    const initial = history.scrollRestoration
    history.scrollRestoration = 'manual'
    window.addEventListener('storage', saved)
    window.addEventListener('popstate', pop)
    return () => {
      clearTimeout(timer.current)
      history.scrollRestoration = initial
      window.removeEventListener('storage', saved)
      window.removeEventListener('popstate', pop)
    }
  }, [])

  useEffect(() => {
    function keyboard(event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
      if (event.key === '/' && !event.target.matches('input,textarea,select,[contenteditable]')) {
        event.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
      if (event.key === 'Escape' && selected) back()
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  })

  useLayoutEffect(() => {
    const id = selected?.id || ''
    if (id) {
      pane.current.scrollTop = 0
      pane.current.querySelector('article')?.scrollTo(0, 0)
      pane.current.focus({ preventScroll: true })
      if (mobile()) window.scrollTo(0, Math.max(0, pane.current.offsetTop - innerHeight * .37))
    } else if (previous.current && history.state?.origin) {
      const { from, id, scroll, listTop } = history.state.origin
      const target = from === 'row' ? [...pane.current.querySelectorAll('.repo-row')].find(row => row.dataset.id === id)
        : from === 'search' ? input.current : document.querySelector('canvas')
      const list = pane.current.querySelector('.ranked')
      if (list) list.scrollTop = listTop
      const focusTarget = target || pane.current
      focusTarget.focus({ preventScroll: true })
      window.scrollTo(0, scroll)
    } else if (returning.current && mobile()) {
      window.scrollTo(0, 0)
    }
    previous.current = id
    returning.current = false
  }, [selected?.id])

  useEffect(() => {
    document.title = selected ? selected.id + ' · GitGalaxy' : 'GitGalaxy · AI 오픈소스 지도'
  }, [selected])

  return <div className="app">
    <a className="skip-link" href="#repositories">저장소 목록으로 이동</a>
    <header className="topbar">
      <h1><a className="brand" href={location.pathname} onClick={e => { e.preventDefault(); reset() }}>
        <Logo size={47} />GitGalaxy</a></h1>
      <Search key={view.selectedId + '|' + view.saved} nodes={results.searchable} query={view.query}
        inputRef={input} choose={choose} onQuery={query => change({ query })} />
      <nav className="actions" aria-label="데이터와 저장 목록">
        <Timestamp {...dataset} />
        <button className="save-view" aria-label="저장됨" aria-pressed={view.saved} title="저장됨"
          onClick={() => change({ ...DEFAULT_VIEW, saved: !view.saved })}>
          <Icon name={view.saved ? 'bookmarkFilled' : 'bookmark'} size={21} /><span>저장됨</span>
          {savedIds.length > 0 && <sup>{num(savedIds.length)}</sup>}
        </button>
        <a href={source} className="source" aria-label="GitGalaxy GitHub 저장소" title="GitHub" target="_blank" rel="noreferrer">
          <Icon name="github" size={26} />
        </a>
      </nav>
    </header>
    <main>
      <MapView results={results} selected={selected} related={related} choose={choose} back={back}
        setCategory={category => change({ category: view.category === category ? 'All' : category })} reset={reset}>
        <FilterBar view={view} categories={categories} languages={languages} max={catalog.max} change={change}
          reset={() => change({ ...DEFAULT_VIEW, sort, saved })} />
      </MapView>
      <RepositoryPane paneRef={pane} pageInfo={pageInfo} view={view} results={results} selected={selected}
        missing={missing} related={related} choose={choose} back={back} change={change} reset={reset}
        toggle={toggle} savedIds={savedIds} unavailable={unavailable} notify={notify} />
    </main>
    <div className="toast" role="status">{notice}</div>
  </div>
}

export default function App() {
  const dataset = useDataset()
  if (dataset.graph) return <Explorer dataset={dataset} />
  const failed = dataset.status === 'error'
  return <div className="start" role={failed ? 'alert' : 'status'}>
    <div className="brand"><Logo size={50} />GitGalaxy</div>
    <p>{failed ? '저장소 정보를 불러오지 못했어요.' : '저장소 지도를 불러오는 중…'}</p>
    {failed && <button className="text-button" onClick={dataset.update}><Icon name="refresh" />다시 시도</button>}
  </div>
}
