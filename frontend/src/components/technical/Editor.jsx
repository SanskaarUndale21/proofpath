'use client'
// Light code editor for low-end phones: a plain textarea with line numbers, Tab to indent, Shift+Tab to dedent,
// auto-indent on Enter, monospace. No dependency. Paste is blocked by the proctor (and logged).
import { useRef } from 'react'

export default function Editor({ value, onChange, lang = 'js', readOnly, label, onKey, onBeforeInput, onLen }) {
  const ta = useRef(null), gut = useRef(null)
  const unit = lang === 'py' ? '    ' : '  '
  const lines = Math.max(1, value.split('\n').length)

  const put = (text, selStart, selEnd) => {
    const el = ta.current
    el.focus()
    if (selStart != null) el.setSelectionRange(selStart, selEnd ?? selStart)
    // execCommand keeps the browser undo stack; fall back to a manual splice
    const ok = text ? document.execCommand?.('insertText', false, text) : (el.selectionStart === el.selectionEnd || document.execCommand?.('delete'))
    if (!ok) {
      const s = el.selectionStart, e = el.selectionEnd
      const v = el.value.slice(0, s) + text + el.value.slice(e)
      onChange(v)
      requestAnimationFrame(() => el.setSelectionRange(s + text.length, s + text.length))
    }
  }

  function onKeyDown(e) {
    onKey?.(e)
    if (readOnly) return
    const el = ta.current, v = el.value, s = el.selectionStart, end = el.selectionEnd
    const lineStart = v.lastIndexOf('\n', s - 1) + 1
    if (e.key === 'Tab') {
      e.preventDefault()
      if (e.shiftKey) {
        const lead = v.slice(lineStart).match(/^ */)[0].length
        const cut = Math.min(lead, unit.length)
        if (cut) { put('', lineStart, lineStart + cut); el.setSelectionRange(Math.max(lineStart, s - cut), Math.max(lineStart, s - cut)) }
      } else if (s !== end && v.slice(s, end).includes('\n')) {
        const block = v.slice(lineStart, end)
        put(block.split('\n').map(l => unit + l).join('\n'), lineStart, end)
      } else put(unit)
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      const cur = v.slice(lineStart, s)
      let ind = cur.match(/^ */)[0]
      const trimmed = cur.trimEnd()
      if ((lang === 'py' && trimmed.endsWith(':')) || /[{[(]$/.test(trimmed)) ind += unit
      put('\n' + ind)
    } else if (e.key === '}' && lang !== 'py' && s === end && /^ +$/.test(v.slice(lineStart, s))) {
      e.preventDefault()
      put('}', s - Math.min(unit.length, s - lineStart), s)
    }
  }

  return (
    <div className={'tx-ed' + (readOnly ? ' ro' : '')}>
      <div className="tx-gut" ref={gut} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => <span key={i}>{i + 1}</span>)}
      </div>
      <textarea ref={ta} value={value} readOnly={readOnly} aria-label={label} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off"
        wrap="off" onKeyDown={onKeyDown} onBeforeInput={onBeforeInput}
        onChange={e => { onChange(e.target.value); onLen?.(e.target.value.length) }}
        onScroll={e => { if (gut.current) gut.current.scrollTop = e.target.scrollTop }} />
    </div>
  )
}
