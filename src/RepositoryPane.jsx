import React, { useEffect, useRef, useState } from 'react'
import { Icon } from './Icons.jsx'
import { Picker } from './FilterBar.jsx'
import { colorOf } from './galaxy.js'
import { formatTime, languageName, num, pageOf } from './results.js'
import { taskSuggestions } from './discovery.js'
import { TASKS, matchIntents } from './purposes.js'
import BookmarkTransfer from './BookmarkTransfer.jsx'
import { searchReason } from './graphUtils.js'
import { viewURL } from './viewState.js'

const SORTS = [['stars', '스타순'], ['week', '7일 증가순'], ['month', '30일 증가순'], ['updated', '최근 업데이트순'], ['name', '이름순']]
const SEARCH_SORTS = [['relevance','관련도순'], ...SORTS]
const changeText = value => value == null ? '비교 불가' : (value > 0 ? '+' : '') + num(value)

function Activity({ node, graph }) {
  const facts = node.activity || node.pastActivity
  const dates = graph.activity
  const url = 'https://github.com/' + node.id
  const license = facts?.license === 'NOASSERTION' ? '기타 · 원문 확인' : facts?.license || '미확인'
  const metrics = facts && <dl>
        <div><dt>라이선스</dt><dd>{license}</dd></div>
        <div><dt>포크</dt><dd>{num(facts.forks)}</dd></div>
        <div><dt>열린 이슈·PR</dt><dd>{num(facts.open)}</dd></div>
        <div><dt>최근 푸시</dt><dd>{facts.pushed ? formatTime(facts.pushed, true) : '미확인'}</dd></div>
      </dl>
  return <section className="activity" aria-label="도입 정보">
    {node.activity ? <>
      {metrics}
      {(dates.week || dates.month) && <div className="growth">
        별 변화 {dates.week && <span>7일 {changeText(facts.week)}</span>}
        {dates.month && <span>30일 {changeText(facts.month)}</span>}
      </div>}
    </> : node.pastActivity ? <details>
      <summary>이 주소의 이전 기록 · {formatTime(dates.generated_at, true)}</summary>
      <p className="previous-facts">이전 수집 당시의 정보입니다. 주소를 재사용했다면 지금과 다른 프로젝트일 수 있습니다.</p>
      {metrics}
    </details> : <p className="previous-facts">도입 정보가 아직 수집되지 않았습니다.</p>}
    <nav aria-label="GitHub 활동">
      {[['commits','커밋'],['releases','릴리스'],['graphs/contributors','기여자']].map(([path,title])=>
        <a key={path} href={url+'/'+path} target="_blank" rel="noreferrer">{title}<Icon name="external" size={12}/></a>)}
    </nav>
  </section>
}

function GrowthSummary({ results, period }) {
  const dates = results.filtered.activity
  const days = period === 'week' ? 7 : 30
  const compared = results.nodes.filter(node => node.activity?.[period] != null).length
  if (!dates?.[period] || !compared) return <p className="growth-summary" role="status">
    {days}일 전 비교 기록이 없어 별 개수순으로 표시합니다.
    {dates && !dates[period] && <span>보유 기록 시작 {formatTime(dates.first_at, true)}</span>}
  </p>
  return <p className="growth-summary" role="status">
    {num(compared)}개 비교 · {days}일간 별 순증감{compared < results.nodes.length ? ' · 비교 불가는 맨 뒤' : ''}
    <span>수집 시작 {formatTime(dates[period])} → {formatTime(dates.started_at)}</span>
  </p>
}

function Avatar({ node }) {
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  return <span className="avatar" style={{ '--color': colorOf(node.purpose) }} aria-hidden="true">
    {node.owner.charAt(0).toUpperCase()}
    {!failed && <img onLoad={() => setReady(true)} className={ready ? 'loaded' : undefined} src={`https://avatars.githubusercontent.com/${encodeURIComponent(node.owner)}?s=112`}
      alt="" referrerPolicy="no-referrer" crossOrigin="anonymous" loading="lazy" decoding="async" onError={() => setFailed(true)} />}
  </span>
}

function Category({ node, matched }) {
  const extra = node.also.find(id => matched?.includes(id))
  return <span className="category" title={node.purpose + ' · ' + node.task}>
    <i style={{ backgroundColor: colorOf(node.purpose) }} />
    {extra ? TASKS[extra].title + ' 지원' : node.task}
  </span>
}

function Row({ node, choose, relation, outside, linked, matched, query, period }) {
  return <li>
    <button className="repo-row" data-id={node.id} onClick={() => choose(node, relation ? 'related' : 'row')}>
      <Avatar node={node} />
      <span className="repo-meta">
        <b title={node.name}>{node.name}</b>
        <span className="owner">{node.owner}
          {linked && <span className="linked-count"> · 연동 {node.companions}개</span>}
        </span>
        <span className="repo-tags"><Category node={node} matched={matched} />
          <span className="lang">{languageName(node.language)}</span>
        </span>
        {relation && <span className="reason">{relation.reason}</span>}
        {outside && <span className="outside">현재 목록 밖의 도구</span>}
      </span>
      {!relation && <span className="rank-facts">
        <span className="stars"><Icon name="star" size={16} /><span className="sr-only">별 </span>{num(node.stars)}</span>
        {query && <small className="match-reason">{searchReason(node,query)}</small>}
        {period && <small className="gain" data-known={node.activity?.[period] != null}>{changeText(node.activity?.[period])}</small>}
      </span>}
    </button>
    {relation?.quote && <details className="evidence">
      <summary>근거 보기</summary>
      <q dir="auto">{relation.quote}</q>
      <a href={'https://github.com/' + relation.source} target="_blank" rel="noreferrer">
        {relation.source} 설명<Icon name="external" size={13} />
      </a>
    </details>}
  </li>
}

const relationNames = { similar:'비슷한 도구', together:'함께 쓰는 도구' }

function Related({ node, choose, relations, mode, setMode, relationInfo, setRelationPage, explore, results }) {
  const { page, pages, rows } = relationInfo
  const tasks = results.filtered.tasks
  const suggestions = taskSuggestions(node.taskId, tasks)
  const inList = new Set(results.nodes.map(n => n.id))
  const same = tasks.get(node.taskId)
  const similar = mode === 'similar'
  function turnPage(button, next) {
    const target = button.closest('.related').querySelector('[aria-pressed="true"]')
    setRelationPage(next)
    target.focus({preventScroll:true})
    target.scrollIntoView({block:'nearest'})
  }
  return <section className="related" aria-label="연관 저장소">
    <div className="relation-modes" role="group" aria-label="연결 종류">
      {Object.entries(relationNames).map(([key, label]) =>
        <button data-mode={key} key={key} onClick={() => setMode(key)} aria-pressed={key === mode}>
          {label}<span>{num(relations[key].length)}</span>
        </button>)}
    </div>
    {rows.length ? <>
      <p className="relation-guide">{similar ? '같은 작업을 하는 도구를 기술·기능·토픽이 비슷한 순으로 보여줍니다. 동점이면 별이 많은 순입니다.' :
        '저장소 설명에 나온 연동 도구와 활용 예시를 별이 많은 순으로 보여줍니다. 버전별 호환성은 확인이 필요합니다.'}</p>
      <ul key={mode + page}>{rows.map(item =>
        <Row key={item.node.id} node={item.node} choose={choose} relation={item} outside={!inList.has(item.node.id)} />,
      )}</ul>
      {pages > 1 && <nav className="pages" aria-label="연관 저장소 페이지">
        <button aria-label="이전 연관 페이지" disabled={page <= 1}
          onClick={e => turnPage(e.currentTarget, page-1)}><Icon name="chevronLeft" /></button>
        <span aria-live="polite">{page} <span>/</span> {num(pages)}</span>
        <button aria-label="다음 연관 페이지" disabled={page >= pages}
          onClick={e => turnPage(e.currentTarget, page+1)}><Icon name="chevronRight" /></button>
      </nav>}
    </> : <p className="relation-guide empty" role="status">{similar ?
      '같은 작업을 하는 도구 중 유사성을 판단할 근거가 충분한 항목이 없습니다.' :
      '수집한 저장소 설명에서 직접 연동 근거를 찾지 못했습니다.'}</p>}
    {similar && same > 1 && <button className="text-button see-task" onClick={() => explore({task:node.taskId})}>
      {node.task} 전체 {num(same)}개 보기 <Icon name="chevronRight" size={16} />
    </button>}
    {!similar && suggestions.length > 0 && <div className="next-tasks">
      <h3>이어서 할 작업 찾기</h3>
      <p className="muted">작업별로 전체 지도를 탐색합니다.</p>
      {suggestions.map(task => <button key={task} onClick={() => explore({task})}>
        {TASKS[task].title} <Icon name="chevronRight" size={14} /></button>)}
    </div>}
  </section>
}

function Details({ node, back, saved, toggle, notify, refine, tags = [], ...discovery }) {
  const { mode } = discovery
  const [url, setURL] = useState('')
  const local = location.protocol === 'file:'
  const repository = 'https://github.com/' + node.id
  // Only a selected repository and relationship mode belong in a shared link.
  const permalink = local ? repository :
    new URL(viewURL({ selectedId: node.id, rel:mode }, location.pathname), location.href).href
  // Permission dialogs may resolve after a newer click or navigation.
  const copyRequest = useRef(0)
  useEffect(() => () => { copyRequest.current++ }, [])
  async function copyAddress(link) {
    const request = ++copyRequest.current
    setURL('')
    notify('')
    try {
      await navigator.clipboard.writeText(link)
      if (request !== copyRequest.current) return
      notify(link === repository ? 'GitHub 주소를 복사했어요.' : '지도 링크를 복사했어요.')
    } catch {
      if (request === copyRequest.current) setURL(link)
    }
  }
  const topics = node.topics || []
  return <>
    <header className="pane-head detail-head">
      <button className="back" onClick={back}><Icon name="chevronLeft" size={20} />목록으로</button>
      <span>
        <button className="copy-repo" onClick={() => copyAddress(repository)}>
          <Icon name="copy" size={16} />GitHub 주소 복사
        </button>
        {!local && <button className="icon-btn" title="지도 링크 복사" aria-label="지도 링크 복사"
          onClick={() => copyAddress(permalink)}><Icon name="link" size={21} /></button>}
        <button className="icon-btn" title={saved ? '저장 취소' : '이 저장소 저장'} aria-label={saved ? '저장 취소' : '이 저장소 저장'}
          aria-pressed={saved} onClick={() => toggle(node.id)}><Icon name={saved ? 'bookmarkFilled' : 'bookmark'} size={21} /></button>
      </span>
    </header>
    <article className="detail-body">
      {url && <label className="share-input" key={url}>
        {url === repository ? 'GitHub 주소' : '지도 링크'}를 선택해 복사하세요
        <input type="text" autoFocus readOnly onFocus={e => e.target.select()}
          onClick={e => e.target.select()} value={url} /></label>}
      <div className="identity">
        <Avatar node={node} />
        <div><h2>{node.name}</h2><span className="owner">{node.owner}</span></div>
        <a className="github-link" aria-label="GitHub 저장소 보기" title="GitHub에서 보기"
          href={repository} target="_blank" rel="noreferrer">
          <Icon name="github" size={19} />GitHub<Icon name="external" size={14} />
        </a>
      </div>
      {node.description?.length > 4096 ? <details className="long-description">
        <summary>긴 설명 펼치기</summary>
        <p className="description" dir="auto">{node.description}</p>
      </details> : <p className="description" dir="auto">{node.description || '등록된 설명이 없습니다.'}</p>}
      <div className="facts">
        <span className="stars"><Icon name="star" size={17} /><span className="sr-only">별 </span>{num(node.stars)}</span>
        <span>{languageName(node.language)}</span>
        <button className="task-link" title="이 작업으로 좁히기" onClick={() => refine({task:node.taskId, purpose:'', category:'All'})}><Category node={node} /></button>
      </div>
      {node.also.length > 0 && <div className="more-jobs">추가 작업
        {node.also.map(task => <button className="task-link" key={task}
          onClick={() => refine({task, purpose:'', category:'All'})}>{TASKS[task].title}</button>)}
      </div>}
      {node.tags.length > 0 && <div className="topics techniques" aria-label="기술 태그">
        {node.tags.map(tag => <button key={tag} title="이 기술로 좁히기" onClick={() => refine({tags:[...new Set([...tags, tag])]})}>{tag}</button>)}
      </div>}
      <div className="update">
        <span>업데이트 {formatTime(node.updated_at, true)}</span>
        {topics.length > 0 && <details><summary>토픽 {topics.length}개</summary>
          <div className="topics">{topics.map(t => <span key={t}>{t}</span>)}</div>
        </details>}
      </div>
      <Activity node={node} graph={discovery.results.filtered} />
      <Related node={node} {...discovery} />
    </article>
  </>
}

function Unavailable({ ids, toggle }) {
  const [open,setOpen] = useState(false)
  const [requested,setRequested] = useState(1)
  const {rows,page,pages} = pageOf(ids,requested,20)
  return <details className="unavailable" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>현재 데이터에 없는 저장소 {num(ids.length)}개</summary>
    {open && <>
      {pages > 1 && <nav className="pages" aria-label="미수집 저장소 페이지">
        <button aria-label="이전 미수집 페이지" disabled={page===1} onClick={()=>setRequested(page-1)}><Icon name="chevronLeft" /></button>
        <span aria-live="polite">{page} / {num(pages)}</span>
        <button aria-label="다음 미수집 페이지" disabled={page===pages} onClick={()=>setRequested(page+1)}><Icon name="chevronRight" /></button>
      </nav>}
      <ul>{rows.map(id => <li key={id}>
        <span>{id}</span><button className="text-button" onClick={() => toggle(id)} aria-label={id + ' 저장 취소'}>저장 취소</button>
      </li>)}</ul>
    </>}
  </details>
}

export default function RepositoryPane({ pageInfo, view, results, selected, missing, relations, mode, setMode, relationInfo, setRelationPage, explore, refine,
  choose, back, change, reset, toggle, savedIds, unavailable, notify, paneRef, pageSize, mergeBookmarks }) {
  const sorts = view.query ? SEARCH_SORTS : SORTS
  const period = ['week','month'].includes(view.sort) ? view.sort : ''
  const { page, pages, rows } = pageInfo
  const hasChanges = period && results.nodes.some(n => n.activity?.[period] != null)
  const matched = view.task ? [view.task] : matchIntents(view.query)
  const emptySaved = view.saved && !savedIds.length
  return <aside className="pane" aria-label={selected ? '저장소 상세' : '저장소 목록'} ref={paneRef} tabIndex={-1} id="repositories">
    {selected ? <Details key={selected.id} node={selected} back={back} choose={choose} tags={view.tags} refine={refine}
      relations={relations} mode={mode} setMode={setMode} relationInfo={relationInfo} setRelationPage={setRelationPage} explore={explore} results={results}
      saved={savedIds.some(id => id.toLowerCase() === selected.id.toLowerCase())} toggle={toggle} notify={notify} />
      : <>
        <header className="pane-head">
          <h2 aria-live="polite" aria-atomic="true">{view.saved ? '저장됨' : view.query ? '검색 결과' : '저장소'} <span>{num(results.nodes.length)}</span></h2>
          <button className="linked-toggle" aria-pressed={!!view.linked}
            title="함께 쓰는 도구가 명시된 저장소만 보기" aria-label="연동 있음 · 함께 쓰는 도구가 명시된 저장소만 보기"
            onClick={() => change({linked:!view.linked})}>
            <i className="checkbox">{view.linked && <Icon name="check" size={13} />}</i>연동 있음
          </button>
          <Picker label="정렬" icon="sort" value={view.sort} options={sorts}
            onChange={sort => change({ sort, page: 1 })}>{sorts.find(([key]) => key === view.sort)[1]}</Picker>
        </header>
        {view.query && (view.names || (results.nameCount > 0 && results.nameCount < results.matchCount)) &&
          <div className="name-scope">
            <button aria-label="이름만 보기" aria-pressed={!!view.names} onClick={()=>change({names:!view.names})}>
              <i className="checkbox">{view.names && <Icon name="check" size={13} />}</i>
              이름만 보기
            </button>
            <span>전체 {num(results.matchCount)}개 중 {num(results.nameCount)}개</span>
          </div>}
        {view.saved && <BookmarkTransfer savedIds={savedIds} onMerge={mergeBookmarks} />}
        {period && results.nodes.length > 0 && <GrowthSummary results={results} period={period} />}
        {view.saved && unavailable.length > 0 && <Unavailable ids={unavailable} toggle={toggle} />}
        {!!missing && <p className="missing" role="status">
          이 조건에서 {missing} 저장소를 찾을 수 없어요. <button onClick={reset}>전체 보기</button>
        </p>}
        {rows.length ? <>
          <ul className="ranked" key={JSON.stringify([page, pageSize, view.names, view.sort, view.category, view.purpose, view.task, view.tags, view.linked, view.language, view.minStars, view.query, view.saved])}>{rows.map(node => <Row key={node.id} node={node} choose={choose} linked={view.linked} matched={matched} query={view.query} period={hasChanges ? period : undefined} />)}</ul>
          <nav className="pages result-pages" aria-label="결과 페이지">
            <label className="page-size">
              <select aria-label="페이지당 개수" value={pageSize} onChange={e => {
                const size = Number(e.target.value)
                change({pageSize:size, page:Math.floor((page - 1) * pageSize / size) + 1})
              }}>
                {[8,24,48].map(count=><option key={count} value={count}>{count}개씩</option>)}
              </select>
              <Icon name="chevronDown" size={14} />
            </label>
            <button aria-label="이전 페이지" disabled={page <= 1} onClick={() => change({ page: page - 1 })}><Icon name="chevronLeft" /></button>
            <span aria-live="polite">{page} <span>/</span> {num(pages)}</span>
            <button aria-label="다음 페이지" disabled={page >= pages} onClick={() => change({ page: page + 1 })}><Icon name="chevronRight" /></button>
          </nav>
        </> : <section className="no-results" role="status">
          <Icon name={emptySaved ? 'bookmark' : 'search'} size={30} />
          <h3>{emptySaved ? '저장한 저장소가 없어요' : '일치하는 저장소가 없어요'}</h3>
          <p>{emptySaved ? '저장소 상세에서 북마크를 누르면 이 브라우저에 저장됩니다.' : view.saved && unavailable.length === savedIds.length ? '저장한 항목이 이번 수집 결과에 없습니다.' : '필터를 바꾸거나 다른 이름으로 검색해 보세요.'}</p>
          <button className="text-button" onClick={reset}>전체 저장소 보기</button>
        </section>}
      </>}
  </aside>
}
