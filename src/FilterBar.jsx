import React, { useEffect, useRef, useState } from 'react'
import { PURPOSES, TASKS } from './purposes.js'
import { colorOf } from './galaxy.js'
import { Icon } from './Icons.jsx'
import { languageName, num } from './results.js'

export function Picker({ icon, value, options, label, children, onChange, active = false }) {
  return <label className={'picker' + (active ? ' active' : '')}>
    <Icon name={icon} size={18} />
    <span>{children}</span>
    <Icon name="chevronDown" size={15} />
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
      {options.map(([key, text]) => <option value={key} key={key}>{text}</option>)}
    </select>
  </label>
}

export function useDismiss(open, close) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const outside = e => { if (!ref.current?.contains(e.target)) close() }
    const onKey = e => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
      ref.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open, close])
  return ref
}

function Stars({ value, max, change }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const ref = useDismiss(open, () => setOpen(false))
  function apply(min) {
    change({ minStars: min })
    setOpen(false)
    ref.current?.querySelector('button')?.focus()
  }
  return <div className="star-filter" ref={ref}>
    <button className={'picker' + (value ? ' active' : '')} aria-expanded={open}
      aria-label={value ? '별 ' + num(value) + '+, ' + num(value) + '개 이상' : '별 개수'}
      onClick={() => { setDraft(value); setOpen(!open) }}>
      <Icon name="star" /><span>{value ? num(value) + '+' : <>별<em> 개수</em></>}</span><Icon name="chevronDown" size={15} />
    </button>
    {open && <form className="pop star-menu" onSubmit={e => { e.preventDefault(); apply(Number(draft)) }}>
      <label htmlFor="min-stars">최소 별 개수</label>
      <div className="preset">
        {[0, 500, 1000, 5000, 10000, 50000].filter(n => n <= max).map(n =>
          <button type="button" key={n} aria-pressed={value === n} onClick={() => apply(n)}>{n ? num(n) + '+' : '제한 없음'}</button>)}
      </div>
      <input type="range" aria-label="최소 별 개수 조절" min="0" max={max} step={1} value={draft || 0}
        onChange={e => setDraft(e.target.value)} />
      <div className="custom-min">
        <input type="number" id="min-stars" inputMode="numeric" required min="0" max={max} value={draft}
          onChange={e => setDraft(e.target.value)} />
        <button className="primary">적용</button>
      </div>
    </form>}
  </div>
}

const quick = ['local','coding','ocr','rag','crawl','image','stt','workflow','chat','summary','meeting','translate']

function PurposePicker({ view, options, change }) {
  const [open, setOpen] = useState(false)
  const [section, setSection] = useState('')
  const ref = useDismiss(open, () => setOpen(false))
  const active = view.purpose || TASKS[view.task]?.group
  const label = TASKS[view.task]?.title || PURPOSES[active] ||
    (view.category === 'All' ? '용도 찾기' : '이전 분야 · ' + view.category)
  const current = active || view.category !== 'All'
  const items = section ? Object.keys(TASKS).filter(k => TASKS[k].group === section) : quick
  function apply(purpose, task) {
    change({ purpose, task, category:'All' })
    setOpen(false)
    ref.current?.querySelector('button')?.focus()
  }
  return <div ref={ref} className="purpose-picker">
    <button className={'picker purpose-trigger' + (current ? ' active' : '')}
      aria-label={current ? '용도 찾기 · ' + label : label} title={label} aria-expanded={open}
      onClick={() => { setSection(active || ''); setOpen(!open) }}>
      {active ? <i className="spot" style={{background:colorOf(PURPOSES[active])}} /> : <Icon name="layers" size={17} />}
      <span>{label}</span><Icon name="chevronDown" size={15} />
    </button>
    {open && <div className="pop purpose-panel">
      <div className="filter-title"><h2>무엇을 하고 싶나요?</h2>
        <button onClick={() => apply()} className="text-button">전체 용도 {num(options.allPurposes)}</button>
      </div>
      <p className="purpose-guide">저장소 설명 등으로 주 용도를 추정합니다. 작업별 결과에는 추가 기능도 포함됩니다.</p>
      <div className="purpose-grid">
        <div className="purpose-groups" role="group" aria-label="주 용도">
          <button onClick={() => setSection('')} aria-pressed={!section}><Icon name="search" size={14} />추천 작업</button>
          {Object.entries(PURPOSES).map(([group, name]) =>
            <button key={group} data-group={group} onClick={() => setSection(group)} aria-pressed={section === group}>
              <i className="spot" style={{background:colorOf(name)}} />{name}
            </button>)}
        </div>
        <div className="task-list" key={section} role="group" aria-label="세부 작업">
          {section && <button className="group-choice" onClick={() => apply(section)} data-purpose={section}>
            <b>{PURPOSES[section]} 전체</b><span>{num(options.groups.get(section))}</span>
          </button>}
          {items.map(key =>
            <button key={key} data-task={key} onClick={() => apply('', key)}
              aria-pressed={view.task === key} disabled={!options.tasks.get(key)}>
              <span>{TASKS[key].title}</span><span>{num(options.tasks.get(key))}</span>
            </button>)}
        </div>
      </div>
    </div>}
  </div>
}

function Tags({ chosen = [], options, change }) {
  const [open,setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const label = chosen.length > 0 ? chosen[0] + (chosen.length > 1 ? ' +' + (chosen.length-1) : '') : '기술 태그'
  function toggle(tag) {
    const tags = chosen.includes(tag) ? chosen.filter(t => t !== tag) : [...chosen,tag]
    change({ tags })
  }
  return <div className="tag-picker" ref={ref}>
    <button aria-label={chosen.length ? '기술 태그 · ' + label : label} className={'picker' + (chosen.length ? ' active' : '')}
      aria-expanded={open} onClick={() => setOpen(!open)} title={chosen.join(' · ') || label}>
      <Icon name="tag" size={17}/><span>{label}</span><Icon name="chevronDown" size={15} />
    </button>
    {open && <div className="pop tag-panel">
      <div className="filter-title">
        <h2>기술 태그 {chosen.length > 0 && <span>{chosen.length}</span>}</h2>
        <button disabled={!chosen.length} className="text-button" onClick={() => change({tags:[]})}>모두 해제</button>
      </div>
      <div className="tag-intro">
        <p className="muted">선택한 기술이 모두 포함된 저장소를 찾습니다.</p>
        {chosen.length > 0 && <div className="tag-selection">
          {chosen.map(tag => <button key={tag} aria-label={tag + ' 해제'} onClick={() => toggle(tag)}>
            {tag}<Icon name="close" size={13} />
          </button>)}
        </div>}
      </div>
      <div className="tech-list" role="group" aria-label="포함할 기술">
        {Array.from(options.tags, ([tag,count]) => {
          const selected = chosen.includes(tag)
          return <button key={tag} data-tech={tag} aria-pressed={selected}
            disabled={!count && !selected} onClick={() => toggle(tag)}>
            <i className="checkbox">{selected && <Icon name="check" size={13}/>}</i>
            {tag}<span>{num(count)}</span>
          </button>
        })}
      </div>
      <button className="primary tag-apply" onClick={() => {
        setOpen(false)
        ref.current?.querySelector('button')?.focus()
      }}>저장소 {num(options.total)}개 보기</button>
    </div>}
  </div>
}

export default function FilterBar({ view, options, max, change, reset }) {
  const allLang = view.language === 'All'
  const active = view.linked || view.purpose || view.task || view.tags?.length || view.category !== 'All' || !allLang || view.minStars || view.query
  return <div className={'filters' + (active ? ' has-filters' : '')} role="group" aria-label="저장소 필터">
    <PurposePicker view={view} options={options} change={change} />
    <Tags chosen={view.tags} options={options} change={change} />
    <Picker icon="code" label="언어" value={view.language} active={!allLang}
      options={options.languages.map(([key, n]) => [key, (key === 'All' ? '모든 언어' : languageName(key)) + ' (' + num(n) + ')'])}
      onChange={language => change({ language })}>{allLang ? <><em>모든 </em>언어</> : languageName(view.language)}</Picker>
    <Stars value={view.minStars} max={Math.max(max, view.minStars)} change={change} />
    {active ? <button className="icon-btn reset" aria-label="필터 초기화" title="필터 초기화" onClick={reset}>
      <Icon name="reset" />
    </button> : null}
  </div>
}
