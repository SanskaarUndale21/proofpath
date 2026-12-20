'use client'
// Renders every challenge kind. Answers go to the server; keys never reach the phone.
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n'
import Visual from './quiz/Visual'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
const SHORT = 18   // spoken mode: an option this short is shown on its button, longer ones only as a letter

// spoken: the question is read aloud by QuestionStage, so the head text is not shown and options are letter buttons.
export default function ItemView({ item, busy, onAnswer, onPaste, spoken = false }) {
  const t = useT()
  const [val, setVal] = useState('')
  const [placed, setPlaced] = useState([])
  const [pick, setPick] = useState(null)
  useEffect(() => { setVal(''); setPlaced([]); setPick(null) }, [item.item_id, item.head])

  const kindLabel = t.has('item.k.' + item.kind) ? t('item.k.' + item.kind) : item.kind

  return (
    <div>
      <div className="spread"><span className="kicker">{kindLabel}</span><span className="tag">{item.skill_id}</span></div>
      {!spoken && <h2 style={{ marginTop: 8 }}>{item.head}</h2>}

      {item.kind === 'predict_output' && <>
        {!spoken && item.code && <pre>{item.code}</pre>}
        <input inputMode="text" autoComplete="off" value={val} onChange={e => setVal(e.target.value)} onPaste={onPaste}
          placeholder={t('answer')} onKeyDown={e => e.key === 'Enter' && val && onAnswer(val)} />
        <button className="btn block" disabled={!val || busy} onClick={() => onAnswer(val)}>{t('next')}</button>
      </>}

      {item.kind === 'mcq' && !spoken && item.options.map(o =>
        <button key={o} className="opt" disabled={busy} onClick={() => onAnswer(o)}>{o}</button>)}
      {item.kind === 'mcq' && spoken && <div className="qg-opts" role="group" aria-label={t('qg.optsA')}>
        {item.options.map((o, i) =>
          <button key={o} className="opt qg-opt" disabled={busy} onClick={() => onAnswer(o)} aria-label={`${LETTERS[i]}. ${o}`}>
            <b>{LETTERS[i]}</b>{o.length <= SHORT && <span>{o}</span>}</button>)}
      </div>}

      {(item.kind === 'livechart' || item.kind === 'livelog' || item.kind === 'hotspot') && <>
        <p className="muted">{t('qg.tapPick')}</p>
        <Visual spec={item.visual} k={item.item_id + (item.variant || '')} onPick={setPick} pick={pick} />
        <button className="btn block" style={{ marginTop: 12 }} disabled={pick === null || busy} onClick={() => onAnswer(String(pick))}>{t('check')}</button>
      </>}

      {item.kind === 'fixline' && <FixLine key={item.item_id + (item.variant || '')} item={item} busy={busy} onAnswer={onAnswer} t={t} />}

      {item.kind === 'parsons' && <>
        <p className="muted">{t('order')}</p>
        <div className="slot">
          {placed.length === 0 && <div className="note" style={{ padding: 10 }}>{t('item.buildsHere')}</div>}
          {placed.map(id => {
            const l = item.lines.find(x => x.id === id)
            if (!l) return null // ids left over from the previous item for one render
            return <button key={id} className="pline placed" onClick={() => setPlaced(placed.filter(x => x !== id))}>{l.text}</button>
          })}
        </div>
        <div style={{ marginTop: 10 }}>
          {item.lines.filter(l => !placed.includes(l.id)).map(l =>
            <button key={l.id} className="pline" onClick={() => setPlaced([...placed, l.id])}>{l.text}</button>)}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn ghost sm" onClick={() => setPlaced([])}>{t('reset')}</button>
          <button className="btn" style={{ flex: 1 }} disabled={placed.length !== item.lines.length || busy}
            onClick={() => onAnswer(placed.join(','))}>{t('check')}</button>
        </div>
      </>}

      {item.kind === 'spot' && <>
        <p className="muted">{t('tapRow')}</p>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr>{item.columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{item.rows.map((r, i) =>
              <tr key={i} className={'tap' + (pick === i ? ' pick' : '')} onClick={() => setPick(i)}>
                {r.map((c, j) => <td key={j} style={{ fontFamily: j ? 'var(--mono)' : undefined }}>{c}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
        <button className="btn block" style={{ marginTop: 12 }} disabled={pick === null || busy} onClick={() => onAnswer(String(pick))}>{t('check')}</button>
      </>}

      {item.kind === 'bugline' && <>
        <div className="card" style={{ margin: '8px 0' }}>
          <div className="ok-t">{t('item.expected', { x: String(item.expected ?? '') })}</div>
          <div className="bad-t">{t('item.actual', { x: String(item.actual ?? '') })}</div>
        </div>
        <p className="muted">{t('tapLine')}</p>
        <div className="code" style={{ padding: 6 }}>
          {item.lines.map((l, i) =>
            <div key={i} className={'codeline tap' + (pick === i ? ' pick' : '')} onClick={() => setPick(i)}>
              <span className="n">{i + 1}</span><span>{l}</span></div>)}
        </div>
        <button className="btn block" disabled={pick === null || busy} onClick={() => onAnswer(String(pick))}>{t('check')}</button>
      </>}

      {item.kind === 'sort' && <SortItem key={item.item_id + item.cards.map(c => c.id).join('')} item={item} busy={busy} onAnswer={onAnswer} t={t} />}
      {item.kind === 'slider' && <SliderItem key={item.item_id + item.given} item={item} busy={busy} onAnswer={onAnswer} t={t} />}
    </div>
  )
}

// Tap the broken line, then retype it in the small editor. Answer "line|new text"; the server checks it.
function FixLine({ item, busy, onAnswer, t }) {
  const [pick, setPick] = useState(null), [txt, setTxt] = useState('')
  return <>
    <div className="card" style={{ margin: '8px 0' }}>
      <div className="ok-t">{t('item.expected', { x: String(item.expected ?? '') })}</div>
      <div className="bad-t">{t('item.actual', { x: String(item.actual ?? '') })}</div>
    </div>
    <div className="code" style={{ padding: 6 }}>
      {item.lines.map((l, i) => pick === i
        ? <div key={i} className="codeline pick"><span className="n">{i + 1}</span>
          <input className="qg-fix" autoFocus value={txt} onChange={e => setTxt(e.target.value)} spellCheck={false} autoComplete="off"
            aria-label={t('qg.fixA', { n: i + 1 })} style={{ fontFamily: 'var(--code)', flex: 1, minWidth: 0 }} /></div>
        : <div key={i} className="codeline tap" onClick={() => { setPick(i); setTxt(l.trim()) }}><span className="n">{i + 1}</span><span style={{ whiteSpace: 'pre' }}>{l}</span></div>)}
    </div>
    <p className="note">{pick === null ? t('tapLine') : t('qg.fixHow')}</p>
    <button className="btn block" disabled={pick === null || !txt.trim() || busy} onClick={() => onAnswer(`${pick}|${txt}`)}>{t('check')}</button>
  </>
}

// Drag cards into buckets. Pointer events, so it works with touch and mouse; tapping a card then a bucket
// does the same (and works from the keyboard). The answer is "id:bucket" pairs sorted by id.
function SortItem({ item, busy, onAnswer, t }) {
  const [at, setAt] = useState({})
  const [sel, setSel] = useState(null)
  const [drag, setDrag] = useState(null) // { id, x, y, over }
  const start = useRef(null)
  const place = (id, b) => { setAt(a => { const n = { ...a }; if (b === null) delete n[id]; else n[id] = b; return n }); setSel(null) }
  const target = (x, y) => {
    const el = document.elementFromPoint(x, y)?.closest('[data-drop]')
    return el ? el.dataset.drop : undefined
  }
  const down = (e, id) => {
    if (e.button > 0) return
    start.current = { id, x: e.clientX, y: e.clientY, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = e => {
    const s = start.current
    if (!s) return
    if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return
    s.moved = true
    setDrag({ id: s.id, x: e.clientX, y: e.clientY, over: target(e.clientX, e.clientY) })
  }
  const up = e => {
    const s = start.current
    start.current = null
    if (!s) return
    if (!s.moved) { setSel(sel === s.id ? null : s.id); return }
    const d = target(e.clientX, e.clientY)
    setDrag(null)
    if (d === 'pool') place(s.id, null)
    else if (d !== undefined) place(s.id, +d)
  }
  const card = c => (
    <button key={c.id} type="button" className={'sortcard' + (sel === c.id ? ' sel' : '') + (drag?.id === c.id ? ' lifted' : '')}
      onPointerDown={e => down(e, c.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDrag(null) }}
      aria-pressed={sel === c.id}>{c.text}</button>
  )
  const pool = item.cards.filter(c => at[c.id] === undefined)
  const done = pool.length === 0
  const dragged = drag && item.cards.find(c => c.id === drag.id)
  return <>
    <p className="muted">{t('item.sortHow')}</p>
    <div className={'sortpool' + (drag?.over === 'pool' ? ' over' : '')} data-drop="pool"
      onClick={e => !e.target.closest('.sortcard') && sel && at[sel] !== undefined && place(sel, null)}>
      {pool.length ? pool.map(card) : <span className="note">{t('item.sortDone')}</span>}
    </div>
    <div className="sortbuckets" style={{ '--nb': item.buckets.length }}>
      {item.buckets.map((b, i) => (
        <div key={b} className={'sortbucket' + (drag?.over === String(i) ? ' over' : '') + (sel ? ' ready' : '')} data-drop={i}>
          <button type="button" className="sb-head" disabled={!sel} onClick={() => sel && place(sel, i)}
            aria-label={sel ? t('item.sortPut', { b }) : b}>{b}<span>{item.cards.filter(c => at[c.id] === i).length}</span></button>
          <div className="sb-body">{item.cards.filter(c => at[c.id] === i).map(card)}</div>
        </div>))}
    </div>
    {dragged && <div className="sortghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }} aria-hidden="true">{dragged.text}</div>}
    <div className="row" style={{ marginTop: 12 }}>
      <button className="btn ghost sm" onClick={() => { setAt({}); setSel(null) }}>{t('reset')}</button>
      <button className="btn" style={{ flex: 1 }} disabled={!done || busy}
        onClick={() => onAnswer(Object.keys(at).sort().map(id => `${id}:${at[id]}`).join(','))}>{t('check')}</button>
    </div>
  </>
}

// Set a number on an instrument (syringe, cylinder or meter). Starts at zero so the start gives nothing away.
function SliderItem({ item, busy, onAnswer, t }) {
  const dp = (String(item.step).split('.')[1] || '').length
  const [v, setV] = useState(item.min)
  const [touched, setTouched] = useState(false)
  const set = x => { const c = Math.min(item.max, Math.max(item.min, Math.round(x / item.step) * item.step)); setV(+c.toFixed(dp)); setTouched(true) }
  const pct = ((v - item.min) / (item.max - item.min)) * 100
  const ticks = 10
  return <>
    <pre className="sl-given">{item.given}</pre>
    <div className="sl-read">
      <span className="sl-label">{item.label}</span>
      <span className="sl-val"><input type="number" inputMode="decimal" min={item.min} max={item.max} step={item.step} value={v}
        onChange={e => e.target.value !== '' && set(+e.target.value)} aria-label={t('item.slIn', { l: item.label, u: item.unit })} /><b>{item.unit}</b></span>
    </div>
    <div className={'sl-inst look-' + (item.look || 'meter')} aria-hidden="true">
      <div className="sl-tube"><i style={{ width: pct + '%' }} />
        {Array.from({ length: ticks + 1 }, (_, k) => <s key={k} style={{ left: (k * 100) / ticks + '%' }} />)}</div>
      <div className="sl-scale">{Array.from({ length: ticks / 2 + 1 }, (_, k) => <span key={k}>{+(item.min + ((item.max - item.min) * k * 2) / ticks).toFixed(dp)}</span>)}</div>
    </div>
    <div className="sl-ctl">
      <button type="button" className="btn ghost sm" onClick={() => set(v - item.step)} aria-label={t('item.less')}>-</button>
      <input type="range" className="sl-range" min={item.min} max={item.max} step={item.step} value={v}
        onChange={e => set(+e.target.value)} aria-label={item.label} style={{ '--p': pct + '%' }} />
      <button type="button" className="btn ghost sm" onClick={() => set(v + item.step)} aria-label={t('item.more')}>+</button>
    </div>
    <button className="btn block" style={{ marginTop: 12 }} disabled={!touched || busy} onClick={() => onAnswer(String(v))}>{t('check')}</button>
  </>
}
