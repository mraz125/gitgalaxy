import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon, Logo } from './Icons.jsx'
import FilterBar, { useDismiss } from './FilterBar.jsx'
import MapView from './MapView.jsx'
import RepositoryPane from './RepositoryPane.jsx'
import Search from './Search.jsx'
import useDataset from './useDataset.js'
import { facets, recommendations } from './discovery.js'
import { PURPOSES } from './purposes.js'
import { DEFAULT_VIEW, defaultSort, editSaved, pageSizeFor, parseView, SAVED_KEY, syncSaved, viewURL } from './viewState.js'
import { bookmarkLimitExceeded } from './bookmarks.js'
import { formatTime, num, pageOf, mapResults, orderResults } from './results.js'

const source = 'https://github.com/mraz125/gitgalaxy'
const getView = () => parseView(window.location.search)
const mobile = () => window.matchMedia('(max-width: 759px)').matches

const NO_SAVES = []

function Timestamp({ graph, stale, status, update, cached }) {
  const fixed = location.protocol === 'file:'
  const note = fixed ? '고정본' : status === 'error' ? '확인 실패' : stale ? '갱신 대기' : cached ? '확인 중' : ''
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  return <div ref={ref} className="timestamp">
    <button type="button" className={'time-btn' + (stale ? ' stale' : '')} onClick={() => setOpen(!open)}
      aria-expanded={open} aria-label={['데이터 업데이트', formatTime(graph.generated_at, true),note].filter(Boolean).join(' ')}>
      <Icon name="clock" size={20} /><time dateTime={graph.generated_at}>{formatTime(graph.generated_at)}</time>{' '}
      {note && <small className={'data-status' + (!fixed && (stale || status === 'error') ? ' waiting' : '')}>{note}</small>}
    </button>
    {open && <div className="pop time-pop">
      <h2>데이터 업데이트</h2>
      <strong>{formatTime(graph.generated_at, true)}</strong>
      <p>{num(graph.nodes.length)}개 저장소</p>
      <p>비슷한 도구 {num(graph.stats.similar)}쌍 · 함께 쓰는 도구 {num(graph.stats.together)}쌍</p>
      <p>별 개수는 표시된 수집 시점 기준입니다. 매일 오전 9시(한국 시간)에 수집이 예약되며, 수집과 게시가 끝나면 바뀝니다.</p>
      {!fixed && stale && <p className="waiting">화면에 표시된 자료는 최근 예약 시각 전에 수집됐습니다. GitHub 실행이나 게시가 늦어질 수 있습니다.</p>}
      <p className="muted">별 {num(graph.min_stars)}개 이상인 AI 관련 공개 저장소와 별도 검토한 프로젝트를 보여줍니다.</p>
      {cached && status === 'checking' && <p>저장한 자료를 먼저 보여드리고 새 버전을 확인하고 있습니다.</p>}
      {fixed ? <p>로컬 미리보기에는 위 시각의 데이터가 포함되어 있습니다. 자동 갱신은 공개 사이트에서만 지원합니다.</p> :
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
  const [savedState, setSaved] = useState(() => syncSaved())
  const savedIds = savedState.ids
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

  const { category, language, minStars, query, names, saved, sort, purpose, task, linked } = view
  const tagKey = JSON.stringify(view.tags || [])
  const criteria = useMemo(() => ({
    category, language, minStars, query, names, saved, purpose, task, linked, tags:JSON.parse(tagKey),
  }), [category, language, minStars, query, names, saved, purpose, task, linked, tagKey])
  const activeSaves = saved ? savedIds : NO_SAVES
  const catalog = useMemo(() => ({
    ids: new Set(graph.nodes.map(node => node.id.toLowerCase())),
    max: graph.nodes.reduce((highest, node) => Math.max(node.stars, highest), 0),
  }), [graph])
  const unavailable = useMemo(() => activeSaves.filter(id => !catalog.ids.has(id.toLowerCase())), [catalog, activeSaves])
  const results = useMemo(() => mapResults(graph, criteria, activeSaves), [graph, criteria, activeSaves])
  const options = useMemo(() => facets(graph.nodes, criteria, activeSaves), [graph, criteria, activeSaves])
  const ranked = useMemo(() => orderResults(results, sort), [results, sort])
  const selected = useMemo(() => view.selectedId && results.filtered.nodes.find(n =>
    n.id.toLowerCase() === view.selectedId.toLowerCase()), [view.selectedId, results])
  const relations = useMemo(() => ({
    similar: recommendations(graph, selected?.id, 'similar'),
    together: recommendations(graph, selected?.id, 'together'),
  }), [graph, selected])
  const mode = view.rel || 'similar'
  const [relationPage, setRelationPage] = useState(1)
  const relationInfo = useMemo(() => pageOf(relations[mode], relationPage, 12), [relations, mode, relationPage])
  const related = relationInfo.rows
  const pageSize = pageSizeFor(view)
  const pageInfo = pageOf(ranked, view.page, pageSize)
  const missing = !selected && view.selectedId

  useLayoutEffect(() => {
    if (view.page === pageInfo.page) return
    const next = { ...view, pageSize, page: pageInfo.page }
    history.replaceState(history.state, '', viewURL(next, location.pathname))
    setView(next)
  }, [view, pageInfo.page, pageSize])

  function navigate(next, replace = false) {
    const url = viewURL(next, location.pathname)
    if (url === location.pathname + location.search) return
    // Only walk back to a known in-app list. A shared link may have
    // opened directly on a detail page without an earlier list entry.
    const prior = history.state?.galaxyDepth || 0
    const depth = next.selectedId && (!selected || prior) ? prior + 1 : 0
    const state = { galaxyDepth: depth }
    // A detail opened from a URL has no list in browser history. Carry the
    // initial filters across companions that require a different purpose.
    if (next.selectedId && !depth) state.listQuery = history.state?.listQuery ?? location.search
    const nextState = replace && next.selectedId ? history.state : state
    history[replace ? 'replaceState' : 'pushState'](nextState, '', url)
    setView(getView())
  }

  function choose(node, from) {
    if (!selected) {
      const origin = {
        from, id: node.id, scroll: scrollY, listTop: pane.current?.querySelector('.ranked')?.scrollTop || 0,
      }
      history.replaceState({ ...history.state, origin }, '')
    }
    // A companion may lie outside the originating purpose or language.
    // Keep the old filters on the history entry that owns the result list.
    const outside = selected && !results.nodes.some(n => n.id === node.id)
    const together = node.companions && (view.linked || (selected && mode === 'together'))
    navigate({ ...(outside ? DEFAULT_VIEW : view), selectedId: node.id, rel: together ? 'together' : '' })
  }

  function back() {
    const depth = history.state?.galaxyDepth
    if (depth > 0) history.go(-depth)
    else {
      const list = parseView(history.state?.listQuery ?? location.search)
      navigate({ ...list, selectedId: '', rel: '' }, true)
    }
  }

  function setMode(rel) {
    setRelationPage(1)
    navigate({ ...view, rel }, true)
  }

  function selectPurpose(name) {
    const group = Object.keys(PURPOSES).find(key => PURPOSES[key] === name)
    change({ purpose: group === purpose ? '' : group, task:'', category:'All' })
  }

  function refine(patch) {
    change(patch)
    window.scrollTo(0, 0)
  }

  function explore(patch) {
    navigate({ ...DEFAULT_VIEW, ...patch })
    window.scrollTo(0, 0)
  }

  function change(patch) {
    navigate({ ...view, selectedId: '', rel: '', pageSize, page: 1, ...patch })
    if ('page' in patch && mobile()) pane.current?.scrollIntoView({ block: 'start' })
  }

  function reset() {
    navigate(DEFAULT_VIEW)
    window.scrollTo(0, 0)
  }

  function applyBookmarks(change) {
    const result = editSaved(undefined, savedState, { ...change, tooLarge:bookmarkLimitExceeded })
    if (result.overflow) return false
    setSaved({ base: result.base, ids: result.ids })
    if (!result.saved) notify('기존 목록을 확인하거나 저장할 수 없어 이 탭에서만 유지됩니다.')
    else if (change.remove) notify('저장을 취소했어요.')
    else if (change.importing) notify('저장 목록에 ' + num(result.added) + '개를 추가했어요.')
    else notify('이 브라우저에 저장했어요.')
    return true
  }

  function toggle(id) {
    const exists = savedIds.some(value => value.toLowerCase() === id.toLowerCase())
    if (!applyBookmarks(exists ? { remove:id } : { add:[id] })) {
      notify('저장 목록이 1 MiB를 넘어 더 추가할 수 없어요.')
    }
  }

  useEffect(() => {
    const pop = () => { returning.current = true; setView(getView()) }
    const saved = e => {
      if (e.key === SAVED_KEY || e.key === null) setSaved(previous => syncSaved(undefined, previous))
    }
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
    setRelationPage(1)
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
        inputRef={input} choose={choose} onQuery={query => change({ query, names:false, sort:defaultSort(query) })} />
      <nav className="actions" aria-label="데이터와 저장 목록">
        <Timestamp {...dataset} />
        <button className="save-view" aria-label={'저장됨' + (savedIds.length ? ' ' + num(savedIds.length) : '')} aria-pressed={view.saved} title="저장됨"
          onClick={() => navigate({ ...DEFAULT_VIEW, pageSize, saved: !view.saved })}>
          <Icon name={view.saved ? 'bookmarkFilled' : 'bookmark'} size={21} /><span>저장됨</span>{' '}
          {savedIds.length > 0 && <sup>{num(savedIds.length)}</sup>}
        </button>
        <a href={source} className="source" aria-label="GitGalaxy GitHub 저장소" title="GitHub" target="_blank" rel="noreferrer">
          <Icon name="github" size={26} />
        </a>
      </nav>
    </header>
    <main>
      <MapView results={results} selected={selected} related={related} mode={mode} relationCount={relations[mode].length} linked={linked} choose={choose} back={back}
        setCategory={selectPurpose} reset={reset}>
        <FilterBar view={view} options={options} max={catalog.max} change={change}
          reset={() => navigate({ ...DEFAULT_VIEW, sort, saved, pageSize })} />
      </MapView>
      <RepositoryPane paneRef={pane} pageInfo={pageInfo} view={view} results={results} selected={selected}
        missing={missing} relations={relations} mode={mode} setMode={setMode} relationInfo={relationInfo}
        setRelationPage={setRelationPage} refine={refine} explore={explore} choose={choose} back={back} change={change} reset={reset}
        pageSize={pageSize} mergeBookmarks={add => applyBookmarks({add, importing:true})} toggle={toggle} savedIds={savedIds} unavailable={unavailable} notify={notify} />
    </main>
    <div className="toast" role="status">{notice}</div>
  </div>
}

export default function App() {
  const dataset = useDataset()
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    if (dataset.graph) return
    const timer = setTimeout(() => setWaiting(true), 360)
    return () => clearTimeout(timer)
  }, [!!dataset.graph])
  if (dataset.graph) return <Explorer dataset={dataset} />
  const failed = dataset.status === 'error'
  return <div className="start" role={failed ? 'alert' : 'status'}>
    <div className="brand"><Logo size={50} />GitGalaxy</div>
    {(waiting || failed) && <p>{failed ? '저장소 정보를 불러오지 못했어요.' : '저장소 지도를 불러오는 중…'}</p>}
    {failed && <button className="text-button" onClick={dataset.update}><Icon name="refresh" />다시 시도</button>}
  </div>
}
