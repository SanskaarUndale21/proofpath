'use client'
// Renders every challenge kind. Answers go to the server; keys never reach the phone.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'

export default function ItemView({ item, busy, onAnswer, onPaste }) {
  const t = useT()
  const [val, setVal] = useState('')
  const [placed, setPlaced] = useState([])
  const [pick, setPick] = useState(null)
  useEffect(() => { setVal(''); setPlaced([]); setPick(null) }, [item.item_id, item.head])

  const kindLabel = { predict_output: 'Predict the output', mcq: 'Choose', parsons: 'Build it', spot: 'Spot the error', bugline: 'Find the bug' }[item.kind]

  return (
    <div>
      <div className="spread"><span className="kicker">{kindLabel}</span><span className="tag">{item.skill_id}</span></div>
      <h2 style={{ marginTop: 8 }}>{item.head}</h2>

      {item.kind === 'predict_output' && <>
        <pre>{item.code}</pre>
        <input inputMode="text" autoComplete="off" value={val} onChange={e => setVal(e.target.value)} onPaste={onPaste}
          placeholder={t('answer')} onKeyDown={e => e.key === 'Enter' && val && onAnswer(val)} />
        <button className="btn block" disabled={!val || busy} onClick={() => onAnswer(val)}>{t('next')}</button>
      </>}

      {item.kind === 'mcq' && item.options.map(o =>
        <button key={o} className="opt" disabled={busy} onClick={() => onAnswer(o)}>{o}</button>)}

      {item.kind === 'parsons' && <>
        <p className="muted">{t('order')}</p>
        <div className="slot">
          {placed.length === 0 && <div className="note" style={{ padding: 10 }}>your program builds here</div>}
          {placed.map(id => {
            const l = item.lines.find(x => x.id === id)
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
          <div className="ok-t">Expected: {item.expected}</div>
          <div className="bad-t">Actual: {item.actual}</div>
        </div>
        <p className="muted">{t('tapLine')}</p>
        <div className="code" style={{ padding: 6 }}>
          {item.lines.map((l, i) =>
            <div key={i} className={'codeline tap' + (pick === i ? ' pick' : '')} onClick={() => setPick(i)}>
              <span className="n">{i + 1}</span><span>{l}</span></div>)}
        </div>
        <button className="btn block" disabled={pick === null || busy} onClick={() => onAnswer(String(pick))}>{t('check')}</button>
      </>}
    </div>
  )
}
