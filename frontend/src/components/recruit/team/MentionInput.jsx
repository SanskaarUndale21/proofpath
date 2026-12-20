'use client'
// Comment box with @mention autocomplete over the org's members (package D). Arrow keys and Enter pick a name;
// Ctrl+Enter or the button posts. Only handles of your own team become mentions (the server checks again).
import { useRef, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'

export default function MentionInput({ members = [], onSend, busy }) {
  const t = useT()
  const [v, setV] = useState(''), [q, setQ] = useState(null), [hi, setHi] = useState(0)
  const ref = useRef(null)
  const list = q == null ? [] : members.filter(m => (m.handle || '').toLowerCase().startsWith(q) || (m.name || '').toLowerCase().startsWith(q)).slice(0, 6)
  function change(e) {
    const val = e.target.value
    setV(val)
    const pos = e.target.selectionStart
    const m = /(^|\s)@([\w.-]*)$/.exec(val.slice(0, pos))
    setQ(m ? m[2].toLowerCase() : null); setHi(0)
  }
  function pick(m) {
    const el = ref.current, pos = el.selectionStart
    const before = v.slice(0, pos).replace(/@([\w.-]*)$/, '@' + m.handle + ' ')
    const next = before + v.slice(pos)
    setV(next); setQ(null)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(before.length, before.length) })
  }
  async function send() {
    if (!v.trim() || busy) return
    const ok = await onSend(v.trim())
    if (ok !== false) setV('')
  }
  function key(e) {
    if (list.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => (h + 1) % list.length); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => (h - 1 + list.length) % list.length); return }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(list[hi]); return }
      if (e.key === 'Escape') { setQ(null); return }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send() }
  }
  return (
    <div className="pt-mention">
      <label className="pt-sr" htmlFor="pt-cbox">{t('rt.cm.label')}</label>
      <div className="pt-mwrap">
      <textarea id="pt-cbox" ref={ref} rows={2} maxLength={1000} value={v} onChange={change} onKeyDown={key} placeholder={t('rt.cm.hint')}
        aria-autocomplete="list" aria-expanded={list.length > 0} aria-controls="pt-mlist" />
      {list.length > 0 && (
        <ul id="pt-mlist" className="pt-mlist" role="listbox">
          {list.map((m, i) => (
            <li key={m.handle} role="option" aria-selected={i === hi}>
              <button type="button" className={i === hi ? 'on' : ''} onMouseDown={e => { e.preventDefault(); pick(m) }}>
                <b>@{m.handle}</b> <span>{m.name}</span> <small>{t('rt.role.' + m.team_role)}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      </div>
      <div className="pt-mbar">
        <small className="muted">{t('rt.cm.tip')}</small>
        <button className="btn sm" onClick={send} disabled={!v.trim() || busy}><Icon n="send" size={15} /> {t('rt.cm.post')}</button>
      </div>
    </div>
  )
}
