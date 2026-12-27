import React, { useEffect, useRef, useState } from 'react'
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
      aria-label={value ? '별 ' + num(value) + '개 이상' : '별 개수'}
      onClick={() => { setDraft(value); setOpen(!open) }}>
      <Icon name="star" /><span>{value ? num(value) + '+' : '별 개수'}</span><Icon name="chevronDown" size={15} />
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

export default function FilterBar({ view, categories, languages, max, change, reset }) {
  const allFields = view.category === 'All'
  const allLang = view.language === 'All'
  return <div className="filters" role="group" aria-label="저장소 필터">
    <Picker icon="layers" label="분야" value={view.category} active={!allFields}
      options={categories.map(([key, n]) => [key, (key === 'All' ? '전체 분야' : key) + ' (' + num(n) + ')'])}
      onChange={category => change({ category })}>{allFields ? '전체 분야' : view.category}</Picker>
    <Picker icon="code" label="언어" value={view.language} active={!allLang}
      options={languages.map(([key, n]) => [key, (key === 'All' ? '모든 언어' : languageName(key)) + ' (' + num(n) + ')'])}
      onChange={language => change({ language })}>{allLang ? '모든 언어' : languageName(view.language)}</Picker>
    <Stars value={view.minStars} max={Math.max(max, view.minStars)} change={change} />
    {(!allFields || !allLang || view.minStars || view.query) ?
      <button className="icon-btn reset" aria-label="필터 초기화" title="필터 초기화" onClick={reset}><Icon name="reset" /></button> : null}
  </div>
}
