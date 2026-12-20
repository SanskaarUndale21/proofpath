'use client'
// Content management: questions, tasks, tracks and resources. Edits are stored as overrides on top of the content
// files (backend/app/ops/content.py); revert drops the override. Disabled items are never served to new learners.
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { SkelCard, useUI } from '@/components/ui'
import { Drawer, useLoad, ErrorState } from '@/components/recruit/kit'
import { admin } from '@/lib/api_ops'

const KINDS = ['question', 'task', 'track', 'resource']
const FIELDS = {
  question: [['prompt', 'area'], ['prompt_hi', 'area'], ['prompt_kn', 'area'], ['options', 'lines'], ['answer', 'text'], ['b', 'num'], ['skill_id', 'text']],
  task: [['en', 'area'], ['hi', 'area'], ['kn', 'area'], ['kind', 'text'], ['skills', 'csv']],
  track: [['name', 'text'], ['description', 'area'], ['icon', 'text']],
  resource: [['title', 'text'], ['url', 'text'], ['skill_id', 'text'], ['minutes', 'num'], ['teaches_up_to_level', 'num'], ['provider', 'text'], ['kind', 'text'], ['why', 'area']],
}
const text = (kind, r) => kind === 'question' ? r.prompt : kind === 'task' ? r.en : kind === 'track' ? r.name : r.title
const toForm = (fields, r) => Object.fromEntries(fields.map(([k, ty]) => [k, ty === 'lines' ? (r[k] || []).join('\n') : ty === 'csv' ? (r[k] || []).join(', ') : r[k] ?? '']))
function fromForm(fields, f, editable) {
  const out = {}
  for (const [k, ty] of fields) {
    if (editable && !editable.includes(k)) continue
    const v = f[k]
    if (v === '' || v == null) continue
    out[k] = ty === 'lines' ? String(v).split('\n').map(x => x.trim()).filter(Boolean) : ty === 'csv' ? String(v).split(',').map(x => x.trim()).filter(Boolean)
      : ty === 'num' ? Number(v) : v
  }
  return out
}

function Editor({ kind, row, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const fields = FIELDS[kind]
  const adding = !row.id
  const editable = adding ? fields.map(x => x[0]) : row.editable === true ? fields.map(x => x[0]) : row.editable
  const [f, setF] = useState(() => toForm(fields, row))
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  async function go(fn, msg) {
    setBusy(true); setErr('')
    try { await fn(); toast(t(msg)); onDone() } catch (e) { setErr(t.p(e.message)) } finally { setBusy(false) }
  }
  const save = () => go(() => adding ? admin.addContent(kind, fromForm(fields, f)) : admin.editContent(kind, row.id, { data: fromForm(fields, f, editable) }),
    adding ? 'op.c.added' : 'op.c.saved')
  return (
    <div className="op-edit">
      {!adding && <div className="op-pills"><span className="op-tag op-mono">{row.id}</span>{row.source && <span className="op-tag">{row.source}</span>}
        {row.disabled && <span className="op-tag bad">{t('op.c.disabled')}</span>}{row.edited && <span className="op-tag ac">{t('op.c.edited')}</span>}</div>}
      {kind === 'question' && !adding && Array.isArray(row.editable) && row.editable.length < 3 && <p className="op-sub">{t('op.c.onlyB')}</p>}
      {fields.map(([k, ty]) => {
        const on = editable?.includes(k)
        if (!on && !f[k]) return null
        const props = { value: f[k], disabled: !on, onChange: e => setF({ ...f, [k]: e.target.value }), id: 'f-' + k }
        return (
          <label key={k} htmlFor={'f-' + k}>{t('op.c.f.' + k)}
            {ty === 'area' || ty === 'lines' ? <textarea {...props} /> : <input {...props} type={ty === 'num' ? 'number' : 'text'} step={k === 'b' ? '0.1' : undefined} />}
            {ty === 'lines' && <span className="op-sub">{t('op.c.linesH')}</span>}
          </label>)
      })}
      {err && <p className="bad-t">{err}</p>}
      <div className="op-actions">
        <button className="btn" disabled={busy} onClick={save}>{adding ? t('op.c.add') : t('op.c.save')}</button>
        {!adding && <button className="btn ghost" disabled={busy} onClick={() => go(() => admin.editContent(kind, row.id, { disabled: !row.disabled }),
          row.disabled ? 'op.c.enabledT' : 'op.c.disabledT')}>{row.disabled ? t('op.c.enable') : t('op.c.disable')}</button>}
        {!adding && row.edited && !row.added && <button className="btn ghost" disabled={busy} onClick={() => go(() => admin.revert(kind, row.id), 'op.c.revertedT')}>{t('op.c.revert')}</button>}
      </div>
    </div>
  )
}

export default function AdminContent() {
  const t = useT()
  const sp = useSearchParams()
  const [kind, setKind] = useState(sp.get('kind') || 'question')
  const [q, setQ] = useState(sp.get('q') || ''), [qq, setQq] = useState(sp.get('q') || '')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(null)
  useEffect(() => { const h = setTimeout(() => { setQq(q); setPage(1) }, 300); return () => clearTimeout(h) }, [q])
  const { data, err, reload } = useLoad(() => admin.content({ kind, q: qq, status, page }), [kind, qq, status, page])
  const pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1
  return (
    <div>
      <div className="op-head">
        <div><h1>{t('op.c.title')}</h1><p className="op-sub">{t('op.c.sub')}</p></div>
        {kind !== 'track' && <button className="btn sm" onClick={() => setOpen({})}>{t('op.c.new.' + kind)}</button>}
      </div>
      <div className="op-pills" role="tablist" style={{ marginBottom: 10 }}>
        {KINDS.map(k => <button key={k} role="tab" aria-selected={kind === k} className={'op-pill' + (kind === k ? ' on' : '')}
          onClick={() => { setKind(k); setPage(1) }}>{t('op.c.k.' + k)}</button>)}
      </div>
      <div className="op-tools">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('op.c.search')} aria-label={t('op.c.search')} />
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} aria-label={t('op.c.status')}>
          {['all', 'edited', 'disabled'].map(s => <option key={s} value={s}>{t('op.c.st.' + s)}</option>)}
        </select>
        {data && <span className="op-sub">{t('op.c.count', { n: data.total })}</span>}
      </div>
      {err ? <ErrorState err={err} onRetry={reload} /> : !data ? <SkelCard /> : !data.items.length ? <div className="op-empty">{t('op.c.none')}</div> :
        <div className="op-scroll"><table className="op-table">
          <thead><tr><th>{t('op.c.id')}</th><th>{t('op.c.text')}</th><th>{t('op.c.skill')}</th><th>{t('op.c.state')}</th></tr></thead>
          <tbody>{data.items.map(r => (
            <tr key={r.id} className="click" onClick={() => setOpen(r)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && setOpen(r)}>
              <td className="op-mono">{r.id}</td>
              <td><span className="op-clip">{text(kind, r)}</span>{r.type && <span className="op-sub"> {r.type}</span>}</td>
              <td className="op-mono">{r.skill_id || (r.skills || []).join(', ') || '-'}</td>
              <td>{r.disabled ? <span className="op-tag bad">{t('op.c.disabled')}</span> : r.added ? <span className="op-tag ac">{t('op.c.added_')}</span>
                : r.edited ? <span className="op-tag ac">{t('op.c.edited')}</span> : <span className="op-tag">{t('op.c.live')}</span>}</td>
            </tr>))}</tbody>
        </table></div>}
      {data && pages > 1 && <div className="op-actions">
        <button className="btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('op.prev')}</button>
        <span className="op-sub">{t('op.pageOf', { a: page, b: pages })}</span>
        <button className="btn ghost sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('op.next')}</button>
      </div>}
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.id ? t('op.c.editT', { id: open.id }) : t('op.c.new.' + kind)}>
        {open && <Editor key={open.id || 'new'} kind={kind} row={open} onDone={() => { setOpen(null); reload() }} />}
      </Drawer>
    </div>
  )
}
