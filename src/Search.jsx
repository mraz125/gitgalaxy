import React, { useEffect, useMemo, useRef, useState } from 'react'
import { findRepoByQuery, getSearchMatches, searchReason } from './graphUtils.js'
import { Icon } from './Icons.jsx'
import { num } from './results.js'

export default function Search({ nodes, query, choose, onQuery, inputRef }) {
  const [value, setValue] = useState(query)
  const [editing, setEditing] = useState(false)
  const [index, setIndex] = useState(-1)
  const popup = useRef(null)
  const composing = useRef(false)
  const hits = useMemo(() => getSearchMatches(nodes, value, 7), [nodes, value])
  const open = editing && !!value.trim()

  useEffect(() => { setValue(query); setEditing(false); setIndex(-1) }, [query])
  useEffect(() => {
    if (open && index >= 0) popup.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index, open])

  function pick(node) {
    setValue(query)
    setEditing(false)
    setIndex(-1)
    inputRef.current?.blur()
    choose(node, 'search')
  }
  function submit(event) {
    event.preventDefault()
    if (composing.current) return
    const node = hits[index] ?? findRepoByQuery(nodes, value)
    if (node) pick(node)
    else {
      setEditing(false)
      setIndex(-1)
      inputRef.current?.blur()
      onQuery(value.trim())
    }
  }
  function key(event) {
    if (event.nativeEvent.isComposing || composing.current) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setEditing(false)
      setValue(query)
      setIndex(-1)
      event.target.blur()
    } else if (event.target === inputRef.current && hits.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      setEditing(true)
      setIndex(prev => event.key === 'ArrowDown' ? (prev + 1) % hits.length : prev <= 0 ? hits.length - 1 : prev - 1)
    }
  }
  return (
    <form className="search" role="search" onSubmit={submit} onKeyDown={key} onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        setValue(query)
        setEditing(false)
        setIndex(-1)
      }
    }}>
      <button type="submit" className="search-go" aria-label="검색 실행"><Icon name="search" size={21} /></button>
      <input type="text" role="combobox" ref={inputRef} aria-label="저장소 검색" name="q" value={value}
        autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" maxLength={1024}
        placeholder="용도, 저장소 이름, GitHub URL 검색"
        aria-autocomplete="list" aria-expanded={open} aria-controls={open ? 'matches' : undefined}
        aria-activedescendant={open && hits[index] ? 'hit-' + index : undefined}
        onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={() => { composing.current = false }}
        onFocus={() => setEditing(true)}
        onChange={e => { setValue(e.target.value); setEditing(true); setIndex(-1) }} />
      {value ? <button className="clear-search" type="button" aria-label="검색어 지우기" onClick={() => {
        setValue('')
        if (query) onQuery('')
        inputRef.current.focus()
      }}><Icon name="close" /></button> : <kbd>/</kbd>}
      {open && <div className="pop matches">
        <ul ref={popup} id="matches" role="listbox" aria-label="추천 저장소">
          {hits.map((node, i) => <li key={node.id} id={'hit-' + i} role="option"
            aria-selected={index === i} onMouseDown={e => e.preventDefault()} onClick={() => pick(node)}>
            <b>{node.id}</b><small className="match-reason">{searchReason(node,value)}</small><span><Icon name="star" size={14} /><span className="sr-only">별 </span>{num(node.stars)}</span>
          </li>)}
        </ul>
        {!hits.length && <p role="status">현재 조건과 일치하는 저장소가 없어요.</p>}
        {hits.length > 1 && <button type="submit" className="show-results" onMouseDown={e => e.preventDefault()}
          onClick={e => { e.preventDefault(); setIndex(-1); setEditing(false); onQuery(value.trim()) }}>
          검색 결과 모두 보기<Icon name="chevronRight" size={15} />
        </button>}
      </div>}
    </form>
  )
}
