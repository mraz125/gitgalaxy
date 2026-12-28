import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { HOME, clampCamera, pickChoices, pickNode, zoomAt } from './camera.js'
import { buildScene, focusPoints } from './galaxy.js'
import { drawSky } from './sky.js'
import { Icon } from './Icons.jsx'
import { num } from './results.js'
import './nearby.css'

function gesture(pointers) {
  const [a, b] = [...pointers.values()]
  if (!b) return { ...a, distance: 0 }
  return {
    x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
    distance: Math.hypot(a.x - b.x, a.y - b.y),
  }
}

// The mobile detail view scrolls to the repository, leaving only part of
// the map above it. Reveal the complete legend once when it opens.
function revealLegend(panel) {
  panel?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

// Leave the tapped dot visible. Desktop zoom controls sit over the map's
// right edge, while on a phone the controls have their own row below it.
function nearbyPosition({ x, y }, width, height) {
  const right = width - (window.matchMedia('(min-width: 760px)').matches ? 66 : 8)
  const room = Math.max(x - 20, right - x - 12)
  if (room >= 268) {
    const w = Math.min(320, room)
    const maxHeight = Math.min(272, height - 16)
    return {
      width: w, maxHeight, left: x - 20 >= w ? x - 12 - w : x + 12,
      top: Math.max(8, Math.min(y - 64, height - maxHeight - 8)),
    }
  }
  const w = Math.min(320, right - 8)
  const below = y < height / 2
  const offset = (below ? y : height - y) + 12
  return {
    width: w, left: Math.max(8, Math.min(x - w / 2, right - w)),
    [below ? 'top' : 'bottom']: offset, maxHeight: Math.min(272, height - offset - 8),
  }
}

function useDimensions(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width: Math.round(width), height: Math.round(height) })
    })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [ref])
  return size
}

export default function MapView({ results, selected, related, mode, relationCount, linked, choose, setCategory, back, reset, children }) {
  const area = useRef(null)
  const canvas = useRef(null)
  const controls = useRef(null)
  const panel = useRef(null)
  const [nearby, setNearby] = useState(null)
  const { width, height } = useDimensions(area)
  const [hover, setHover] = useState(null)
  const [showStats, setShowStats] = useState(false)
  const shown = selected ? results.filtered : results
  const scene = useMemo(() => width && height ? buildScene(shown, width, height) : null, [shown, width, height])
  const focus = useMemo(() => focusPoints(selected, related, width, height), [selected, related, width, height])
  const actions = useRef()
  actions.current = { choose, setCategory, back }

  function closeNearby() {
    setNearby(null)
    canvas.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    if (!nearby) return
    const el = panel.current
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const outside = event => { if (!el.contains(event.target)) setNearby(null) }
    const escape = event => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      closeNearby()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [nearby])

  useLayoutEffect(() => {
    const el = canvas.current
    if (!scene || !el) return
    const pointers = new Map()
    const targets = focus.length ? focus : scene.points
    let camera = HOME
    let labels = []
    let frame = 0
    let start = null
    let dragged = false
    const middle = { x: width / 2, y: height / 2 }
    setHover(null)
    setNearby(null)
    setShowStats(false)
    function render() {
      frame = 0
      labels = drawSky(el, scene, camera, focus)
    }
    function move(next) {
      setHover(null)
      setNearby(null)
      camera = next
      el.style.touchAction = camera.k > 1.01 ? 'none' : 'pan-y'
      if (!frame) frame = requestAnimationFrame(render)
    }
    function point(event) {
      const rect = el.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }
    function hit(p, touch, activate = false) {
      // Zoom changes the camera immediately, but its labels are drawn in
      // the next frame. Never activate a label from the previous view.
      if (frame) {
        if (!activate) return null
        cancelAnimationFrame(frame)
        render()
      }
      const label = labels.find(l => p.x >= l.x && p.x <= l.x + l.w && Math.abs(p.y - l.y) <= l.h / 2)
      // Text is painted over the background dots. The label layout
      // separately protects the leading stars from being obscured.
      if (label) return label
      if (activate && !focus.length) {
        const choices = pickChoices(targets, camera, p, touch)
        if (choices.length > 1) return { choices }
        return choices.length ? { point: choices[0] } : null
      }
      const star = pickNode(targets, camera, p, touch ? 12 : 5)
      return star && { point: star }
    }
    function zoom(factor, p = middle) {
      move(zoomAt(camera, factor, p, width, height))
    }
    function pan(x, y) {
      move(clampCamera({ ...camera, x: camera.x + x, y: camera.y + y }, width, height))
    }
    function wheel(event) {
      event.preventDefault()
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1)
      zoom(Math.exp(-Math.max(-220, Math.min(220, delta)) * .002), point(event))
    }
    function down(event) {
      if (event.button !== 0) return
      const p = point(event)
      el.setPointerCapture(event.pointerId)
      setHover(null)
      if (pointers.size === 0) {
        start = p
        // A press outside the chooser dismisses it without falling through
        // to another selection. A subsequent drag or pinch can still pan.
        dragged = !!panel.current
      } else {
        dragged = true
      }
      pointers.set(event.pointerId, p)
      el.style.cursor = 'grabbing'
    }
    function slide(event) {
      const p = point(event)
      if (!pointers.has(event.pointerId)) {
        if (event.pointerType !== 'mouse' || panel.current) return
        const target = hit(p, false)
        el.style.cursor = target ? 'pointer' : 'grab'
        const star = target?.point
        setHover(star ? { node: star.node, x: camera.x + star.x * camera.k, y: camera.y + star.y * camera.k } : null)
        return
      }
      const a = gesture(pointers)
      if (!dragged && Math.hypot(start.x - p.x, start.y - p.y) < 5) return
      dragged = true
      pointers.set(event.pointerId, p)
      const b = gesture(pointers)
      if (a.distance && b.distance) zoom(b.distance / a.distance, a)
      pan(b.x - a.x, b.y - a.y)
    }
    function up(event) {
      if (!pointers.delete(event.pointerId)) return
      if (!pointers.size) el.style.cursor = 'grab'
      if (dragged || event.type !== 'pointerup') return
      const at = point(event)
      const target = hit(at, event.pointerType === 'touch', true)
      if (target?.choices) {
        setShowStats(false)
        setNearby({ at, choices: target.choices, canZoom: zoomAt(camera, 2, at, width, height).k > camera.k })
      } else if (target?.point) actions.current.choose(target.point.node, 'map')
      else if (target?.category) actions.current.setCategory(target.category)
      else if (focus.length) actions.current.back()
    }
    function key(event) {
      const handler = {
        '+': () => zoom(1.4), '=': () => zoom(1.4), '-': () => zoom(1 / 1.4),
        Home: () => move(HOME), ArrowRight: () => pan(-42, 0), ArrowLeft: () => pan(42, 0),
        ArrowUp: () => pan(0, 42), ArrowDown: () => pan(0, -42),
      }[event.key]
      if (handler) {
        event.preventDefault()
        handler()
      }
    }
    controls.current = { zoom, fit: () => move(HOME) }
    el.style.touchAction = 'pan-y'
    const events = {
      wheel, pointerdown: down, pointermove: slide, pointerup: up, pointercancel: up,
      // A pointerup can scroll the detail pane under the finger. Suppress
      // the synthetic mouse click that would activate the newly exposed UI.
      touchend: event => { if (event.cancelable) event.preventDefault() },
      lostpointercapture: up, pointerleave: () => setHover(null), keydown: key,
    }
    for (const [name, fn] of Object.entries(events)) el.addEventListener(name, fn, { passive: false })
    render()
    return () => {
      for (const [name, fn] of Object.entries(events)) el.removeEventListener(name, fn)
      if (frame) cancelAnimationFrame(frame)
      controls.current = null
    }
  }, [scene, width, height, focus])

  const relationTitle = mode === 'together' ? '함께 쓰는 도구' : '비슷한 도구'
  const count = selected ? related.length : results.nodes.length
  const totalStars = useMemo(() => shown.nodes.reduce((sum, n) => sum + n.stars, 0), [shown])
  return (
    <section className="map" aria-label="저장소 관계 지도">
      {children}
      <div className="sky" ref={area}>
        <canvas tabIndex={0} ref={canvas} role="img"
          aria-label={selected ? selected.id + ' 관련 저장소 지도' : num(count) + '개 저장소의 용도별 지도'}
          aria-describedby="map-guide" />
        <span className="sr-only" id="map-guide">
          방향키로 이동하고 더하기와 빼기 키로 확대하거나 축소하세요. Home 키로 전체 지도를 봅니다. 점이 겹치면 가까운 저장소를 목록에서 고를 수 있습니다. 모든 항목은 저장소 목록에서도 선택할 수 있습니다.
        </span>
        {nearby && <>
          <span className="nearby-ring" aria-hidden="true" style={{ left: nearby.at.x, top: nearby.at.y }} />
          <div className="nearby" ref={panel} role="dialog" aria-label="가까운 저장소" tabIndex={-1}
            style={nearbyPosition(nearby.at, width, height)}>
            <div className="nearby-head">
              <b>가까운 저장소 <span>{num(nearby.choices.length)}</span></b>
              {nearby.canZoom && <button onClick={() => { closeNearby(); controls.current?.zoom(2.5, nearby.at) }}>
                <Icon name="plus" size={15} />이곳 확대
              </button>}
              <button aria-label="가까운 저장소 닫기" onClick={closeNearby}><Icon name="close" /></button>
            </div>
            <ul>
              {nearby.choices.map(point => <li key={point.id}>
                <button onClick={() => { setNearby(null); choose(point.node, 'map') }}>
                  <i aria-hidden="true" style={{ background: point.color }} />
                  <span>{point.id}</span>
                </button>
              </li>)}
            </ul>
          </div>
        </>}
        {hover && <div className="star-tip" aria-hidden="true" style={{
          left: Math.max(94, Math.min(width - 94, hover.x)), top: hover.y < 68 ? hover.y + 24 : hover.y - 67,
        }}>
          <b>{hover.node.id}</b><span><Icon name="star" size={13} /> {num(hover.node.stars)} · {hover.node.task || hover.node.primary_category}</span>
        </div>}
        {!shown.nodes.length && <div className="empty-map">
          <Icon name="search" size={32} />
          <p>{results.emptySaved ? '저장한 항목이 없어요' : '표시할 저장소가 없어요'}</p>
          <button className="text-button" onClick={reset}>전체 저장소 보기</button>
        </div>}
      </div>
      <div className="map-tools">
        <div className="map-info">
          <button className="info-toggle" aria-expanded={showStats} onClick={() => setShowStats(!showStats)}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setShowStats(false) } }}>
            <Icon name="hand" size={17} />
            {selected ? relationTitle + ' ' + num(count) + (count < relationCount ? '/' + num(relationCount) : '') + '개' : num(count) + '개 저장소'}
          </button>
          <span className="map-hint">드래그로 이동 · 휠로 확대</span>
          {showStats && <div className="pop stats-pop" ref={revealLegend}>
            <b>{selected ? relationTitle : '표시 중인 저장소'}</b>
            {selected ? <p>{num(relationCount)}개 중 현재 페이지의 {num(count)}개를 표시합니다. 현재 목록 밖의 도구도 포함될 수 있습니다.</p> :
              <><p>저장소 {num(shown.nodes.length)}개 · 연결 {num(shown.links.length)}개</p>
                <p>별 합계 {num(totalStars)}개</p></>}
            <p className="muted">색은 주 용도입니다. {selected ?
              mode === 'together' ? '설명에 나온 연동, 전용 도구와 활용 예시를 별이 많은 순서로 보여줍니다.' :
                '가운데가 선택한 저장소입니다. 같은 작업에서 기술·기능·토픽이 겹치는 정도를 비교합니다.' :
              linked ? '용도별로 별이 많은 저장소를 크게 표시합니다. 함께 쓰는 도구의 연결만 보여줍니다.' :
                '용도별로 별이 많은 저장소를 크게 표시합니다. 비슷한 도구와 함께 쓰는 도구의 연결 일부를 보여줍니다.'}
              {selected && ' 현재 페이지에서 관계 순위가 높은 도구를 크게 표시합니다.'}</p>
          </div>}
        </div>
        <div className="zoom" role="group" aria-label="지도 크기">
          <button aria-label="확대" title="확대" onClick={() => controls.current?.zoom(1.42)}><Icon name="plus" /></button>
          <button aria-label="축소" title="축소" onClick={() => controls.current?.zoom(1 / 1.42)}><Icon name="minus" /></button>
          <button aria-label="지도 전체 보기" title="지도 전체 보기" onClick={() => controls.current?.fit()}><Icon name="fit" /></button>
        </div>
      </div>
    </section>
  )
}
