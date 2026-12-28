import React, { useMemo, useRef, useState } from 'react'
import { bookmarkLimitExceeded, exportBookmarks, newBookmarks, readBookmarkFile } from './bookmarks.js'
import { num } from './results.js'

export default function BookmarkTransfer({ savedIds, onMerge }) {
  const picker = useRef(null)
  const importButton = useRef(null)
  const [transfer, setTransfer] = useState({})
  const { reading, ids, error, rejectedAt } = transfer
  // Another tab can change the saved list while this preview is open.
  const exportTooLarge = useMemo(() => bookmarkLimitExceeded(savedIds), [savedIds])
  const additions = useMemo(() => ids ? newBookmarks(savedIds, ids) : [], [savedIds, ids])
  const mergeTooLarge = additions.length > 0 && (exportTooLarge || rejectedAt === savedIds ||
    bookmarkLimitExceeded([...savedIds, ...additions]))

  function download() {
    let url
    try {
      const text = exportBookmarks(savedIds)
      url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'gitgalaxy-bookmarks.json'
      document.body.append(link)
      try {
        link.click()
      } finally {
        link.remove()
      }
      setTransfer({})
    } catch (err) {
      setTransfer({ error: url ? '파일을 내려받을 수 없어요.' : err.message })
    } finally {
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  }

  async function preview(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setTransfer({ reading: true })
    try {
      setTransfer({ ids: await readBookmarkFile(file) })
    } catch (err) {
      setTransfer({ error: err.message })
    }
  }

  function close() {
    setTransfer({})
    importButton.current.focus({ preventScroll: true })
  }

  function merge() {
    if (onMerge(additions) === false) {
      setTransfer({ ids, rejectedAt: savedIds })
      return
    }
    close()
  }

  return <section className="bookmark-transfer" aria-label="저장 목록 파일">
    <div className="bookmark-actions">
      <button type="button" className="text-button" disabled={!savedIds.length || reading || !!ids || exportTooLarge}
        title="저장소 ID만 JSON 파일로 저장" onClick={download}>파일로 내보내기</button>
      <button type="button" className="text-button" ref={importButton} disabled={reading}
        title="다른 기기에서 내보낸 JSON 파일 선택" onClick={() => picker.current.click()}>파일 가져오기</button>
      <input hidden type="file" ref={picker} aria-label="저장 목록 JSON 파일 선택"
        accept=".json,application/json" onChange={preview} />
    </div>
    {error && <p className="bookmark-status error" role="alert">{error}</p>}
    <div role="status">
      {reading && <p className="bookmark-status">저장 목록을 확인하고 있어요.</p>}
      {exportTooLarge && !mergeTooLarge && <p className="bookmark-status error">
        현재 저장 목록이 1 MiB를 초과해 파일로 내보낼 수 없어요.
      </p>}
      {mergeTooLarge ? <p className="bookmark-status error">
        새 항목 {num(additions.length)}개를 합치면 내보내기 한도인 1 MiB를 넘어 추가할 수 없어요.
      </p> : ids && <p className="bookmark-status">
        {additions.length ? `기존 목록을 유지하고 파일의 ${num(ids.length)}개 중 ${num(additions.length)}개를 추가합니다.` :
          ids.length ? '모두 이미 저장되어 있어요.' : '파일에 저장소가 없어요.'}
      </p>}
    </div>
    {ids && <div className="bookmark-actions">
      {additions.length > 0 && !mergeTooLarge && <button type="button" className="primary"
        onClick={merge}>{num(additions.length)}개 추가</button>}
      <button type="button" className="text-button" onClick={close}>{additions.length && !mergeTooLarge ? '취소' : '닫기'}</button>
    </div>}
  </section>
}
