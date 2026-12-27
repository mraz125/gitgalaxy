import React, { useState } from 'react'
import { Icon } from './Icons.jsx'
import { Picker } from './FilterBar.jsx'
import { colorOf } from './galaxy.js'
import { formatTime, languageName, num } from './results.js'
import { viewURL } from './viewState.js'

const SORTS = [['stars', '스타순'], ['updated', '최근 업데이트순'], ['name', '이름순']]

function Avatar({ node }) {
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  return <span className="avatar" style={{ '--color': colorOf(node.primary_category) }} aria-hidden="true">
    {node.owner.charAt(0).toUpperCase()}
    {!failed && <img onLoad={() => setReady(true)} className={ready ? 'loaded' : undefined} src={`https://avatars.githubusercontent.com/${encodeURIComponent(node.owner)}?s=112`}
      alt="" referrerPolicy="no-referrer" crossOrigin="anonymous" loading="lazy" decoding="async" onError={() => setFailed(true)} />}
  </span>
}

function Category({ name }) {
  return <span className="category"><i style={{ backgroundColor: colorOf(name) }} />{name}</span>
}

function Row({ node, choose, weight }) {
  return <li>
    <button className="repo-row" data-id={node.id} onClick={() => choose(node, 'row')}>
      <Avatar node={node} />
      <span className="repo-meta">
        <b title={node.name}>{node.name}</b>
        <span className="owner">{node.owner}</span>
        <span className="repo-tags"><Category name={node.primary_category} />
          <span className="lang">{languageName(node.language)}</span>
        </span>
      </span>
      {weight == null ? <span className="stars"><Icon name="star" size={16} /><span className="sr-only">별 </span>{num(node.stars)}</span>
        : <span className="score"><span className="sr-only">관계 점수 </span>{weight.toFixed(1)}</span>}
    </button>
  </li>
}

function Details({ node, choose, related, back, saved, toggle, notify }) {
  const [allTopics, setAllTopics] = useState(false)
  const [url, setURL] = useState('')
  async function copyLink() {
    // Share a portable repository URL without the sender's search or saved view.
    const local = location.protocol === 'file:'
    const link = local ? 'https://github.com/' + node.id :
      new URL(viewURL({ selectedId: node.id }, location.pathname), location.href).href
    try {
      await navigator.clipboard.writeText(link)
      notify(local ? 'GitHub 저장소 링크를 복사했어요.' : '저장소 지도 링크를 복사했어요.')
    } catch {
      setURL(link)
    }
  }
  const topics = node.topics || []
  return <>
    <header className="pane-head detail-head">
      <button className="back" onClick={back}><Icon name="chevronLeft" size={20} />목록으로</button>
      <span>
        <button className="icon-btn" title="링크 복사" aria-label="링크 복사" onClick={copyLink}><Icon name="link" size={21} /></button>
        <button className="icon-btn" title={saved ? '저장 취소' : '이 저장소 저장'} aria-label={saved ? '저장 취소' : '이 저장소 저장'}
          aria-pressed={saved} onClick={() => toggle(node.id)}><Icon name={saved ? 'bookmarkFilled' : 'bookmark'} size={21} /></button>
      </span>
    </header>
    <article className="detail-body">
      {url && <label className="share-input">링크를 선택해 복사하세요
        <input type="text" autoFocus readOnly onFocus={e => e.target.select()} value={url} /></label>}
      <div className="identity">
        <Avatar node={node} />
        <div><h2>{node.name}</h2><span className="owner">{node.owner}</span></div>
      </div>
      <p className="description" dir="auto">{node.description || '등록된 설명이 없습니다.'}</p>
      <div className="facts">
        <span className="stars"><Icon name="star" size={17} /><span className="sr-only">별 </span>{num(node.stars)}</span>
        <span>{languageName(node.language)}</span>
        <Category name={node.primary_category} />
      </div>
      <p className="update">저장소 업데이트 {formatTime(node.updated_at, true)}</p>
      {node.categories.length > 1 && <div className="more-categories">다른 분야
        {node.categories.filter(c => c !== node.primary_category).map(c => <Category key={c} name={c} />)}
      </div>}
      {topics.length > 0 && <div className="topics">
        {(allTopics ? topics : topics.slice(0, 3)).map(t => <span key={t}>{t}</span>)}
        {topics.length > 3 && <button aria-expanded={allTopics} onClick={() => setAllTopics(!allTopics)}>
          {allTopics ? '접기' : '+' + (topics.length - 3)}</button>}
      </div>}
      <a className="github-link" href={`https://github.com/${node.id}`} target="_blank" rel="noreferrer">
        <Icon name="github" size={22} />GitHub에서 보기<Icon name="external" size={17} />
      </a>
      <section className="related">
        <div className="related-head"><h3>관련 저장소</h3>
          {related.length > 0 && <details className="score-help"><summary>관계 점수 ⓘ</summary>
            <p>분야·토픽·키워드·언어가 얼마나 겹치는지 나타냅니다. 높을수록 공통점이 많습니다.</p>
          </details>}
        </div>
        {related.length ? <ul>{related.map(item =>
          <Row key={item.node.id} node={item.node} choose={choose} weight={item.weight} />,
        )}</ul> : <p className="muted">현재 조건에서 이 저장소와 연결된 항목이 없어요.</p>}
      </section>
    </article>
  </>
}

export default function RepositoryPane({ pageInfo, view, results, selected, missing, related,
  choose, back, change, reset, toggle, savedIds, unavailable, notify, paneRef }) {
  const { page, pages, rows } = pageInfo
  const emptySaved = view.saved && !savedIds.length
  return <aside className="pane" aria-label={selected ? '저장소 상세' : '저장소 목록'} ref={paneRef} tabIndex={-1} id="repositories">
    {selected ? <Details key={selected.id} node={selected} back={back} related={related} choose={choose}
      saved={savedIds.some(id => id.toLowerCase() === selected.id.toLowerCase())} toggle={toggle} notify={notify} />
      : <>
        <header className="pane-head">
          <h2 aria-live="polite" aria-atomic="true">{view.saved ? '저장됨' : view.query ? '검색 결과' : '저장소'} <span>{num(results.nodes.length)}</span></h2>
          <Picker label="정렬" icon="sort" value={view.sort} options={SORTS}
            onChange={sort => change({ sort, page: 1 })}>{SORTS.find(([key]) => key === view.sort)[1]}</Picker>
        </header>
        {view.saved && unavailable.length > 0 && <details className="unavailable">
          <summary>현재 데이터에 없는 저장소 {num(unavailable.length)}개</summary>
          <ul>{unavailable.map(id => <li key={id}>
            <span>{id}</span><button className="text-button" onClick={() => toggle(id)} aria-label={id + ' 저장 취소'}>저장 취소</button>
          </li>)}</ul>
        </details>}
        {!!missing && <p className="missing" role="status">
          이 조건에서 {missing} 저장소를 찾을 수 없어요. <button onClick={reset}>전체 보기</button>
        </p>}
        {rows.length ? <>
          <ul className="ranked" key={JSON.stringify([page, view.sort, view.category, view.language, view.minStars, view.query, view.saved])}>{rows.map(node => <Row key={node.id} node={node} choose={choose} />)}</ul>
          <nav className="pages" aria-label="결과 페이지">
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
