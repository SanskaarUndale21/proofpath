'use client'
// The job board. Desktop: seven stage columns plus a folded rail (Not now, Withdrawn); drag a card to a legal column,
// illegal columns grey out with the reason while you drag. Phone: stage chips with counts and one list for the chosen stage.
// Props: { data: board response ({columns, read_only}), sort, selected:Set, onSelect(app, on), onSelectMany(apps, on),
//          mover (useMove), showJob?, focus? (stage to open on phones), onFocus? }
import { useMemo, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import AppCard from './AppCard'
import './pipeline.css'

export default function Board({ data, sort, selected, onSelect, onSelectMany, mover, showJob, focus, onFocus }) {
  const t = useT()
  const [drag, setDrag] = useState(null), [over, setOver] = useState(null), [railOpen, setRailOpen] = useState({})
  const cols = data?.columns || []
  const ro = !!data?.read_only
  const firstWithItems = useMemo(() => (cols.find(c => !c.rail && c.count) || cols.find(c => c.count) || cols[0])?.stage, [cols])
  const [mobStage, setMobStage] = useState(null)
  // nobody active (a closed job after close-out): show Not selected and Withdrew open instead of an empty board
  const allRail = cols.every(c => c.rail || !c.count)
  const cur = focus || mobStage || firstWithItems
  const pick = s => { setMobStage(s); onFocus?.(s) }
  const kw = sort === 'keyword'

  function state(stage) {
    if (!drag || drag.stage === stage) return ''
    if ((drag.allowed || []).includes(stage)) return 'can'
    return 'no'
  }
  function drop(stage) {
    const a = drag
    setDrag(null); setOver(null)
    if (a && a.stage !== stage) mover.start(a, stage)
  }
  const card = (a, c) => (
    <AppCard key={a.id} app={a} selectable selected={selected?.has(a.id)} onSelect={onSelect} kw={kw} showJob={showJob}
      onMenu={ro || a.read_only ? undefined : mover.menu} readOnly={ro || a.read_only} draggable={!ro && !a.read_only}
      onDragStart={setDrag} onDragEnd={() => { setDrag(null); setOver(null) }} dragging={drag?.id === a.id} />
  )
  const allSel = c => c.items.length > 0 && c.items.every(a => selected?.has(a.id))

  return (
    <>
      <div className="pj-board" role="list" aria-label={t('rj.board.aria')}>
        {cols.filter(c => !(allRail && !c.rail && !c.count && cols.some(x => x.count))).map(c => {
          const st = state(c.stage)
          const isRail = c.rail && !railOpen[c.stage] && !(allRail && c.count)
          if (isRail) {
            return <div key={c.stage} id={"pj-col-" + c.stage} className={"pj-col rail " + st} role="listitem" onClick={() => setRailOpen(o => ({ ...o, [c.stage]: true }))}
              onDragOver={e => { if (st === 'can') { e.preventDefault(); setOver(c.stage) } }} onDragLeave={() => setOver(null)} onDrop={e => { e.preventDefault(); drop(c.stage) }}
              title={t('rj.board.openRail', { s: t('r.stage.' + c.stage) })}>
              <div className="pj-col-h"><span className="n">{c.count}</span><b>{t('r.stage.' + c.stage)}</b></div>
            </div>
          }
          const why = st === 'no' ? (drag?.blocked?.[c.stage] ? t.p(drag.blocked[c.stage]) : t('rj.board.notFrom', { s: t('r.stage.' + drag.stage) })) : null
          return (
            <section key={c.stage} id={"pj-col-" + c.stage} className={'pj-col ' + st + (over === c.stage && st === 'can' ? ' over' : '') + (c.rail ? ' rail open' : '')} role="listitem"
              aria-label={t('r.stage.' + c.stage)}
              onDragOver={e => { if (st === 'can') { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(c.stage) } }}
              onDragLeave={() => setOver(o => (o === c.stage ? null : o))} onDrop={e => { e.preventDefault(); if (st === 'can') drop(c.stage) }}>
              <header className="pj-col-h">
                {c.items.length > 0 && <input type="checkbox" className="pj-check" checked={allSel(c)} onChange={e => onSelectMany?.(c.items, e.target.checked)}
                  aria-label={t('rj.board.selectAll', { s: t('r.stage.' + c.stage) })} title={t('rj.board.selectAll', { s: t('r.stage.' + c.stage) })} />}
                <b>{t('r.stage.' + c.stage)}</b><span className="n">{c.count}</span>
                {c.rail && <button className="pj-col-x" onClick={() => setRailOpen(o => ({ ...o, [c.stage]: false }))} aria-label={t('rj.board.fold')}><Icon n="x" size={14} /></button>}
              </header>
              {why && <div className="pj-col-why">{why}</div>}
              <div className="pj-col-b">
                {c.items.length ? c.items.map(a => card(a, c)) : <div className="pj-col-empty">{st === 'can' ? t('rj.board.dropHere') : t('rj.board.empty')}</div>}
              </div>
            </section>
          )
        })}
      </div>

      <div className="pj-mob">
        <div className="pj-chips" role="tablist" aria-label={t('rj.board.aria')}>
          {cols.map(c => <button key={c.stage} role="tab" aria-selected={cur === c.stage} className={'pj-chip' + (cur === c.stage ? ' on' : '') + (c.count ? '' : ' zero')}
            onClick={() => pick(c.stage)}>{t('r.stage.' + c.stage)} <b>{c.count}</b></button>)}
        </div>
        {(() => {
          const c = cols.find(x => x.stage === cur)
          if (!c) return null
          return <>
            <div className="pj-mob-head"><span>{t('rj.board.inStage', { n: c.count, s: t('r.stage.' + c.stage) })}</span>
              {c.items.length > 0 && <label className="row" style={{ gap: 6, fontSize: 13 }}><input type="checkbox" className="pj-check" checked={allSel(c)}
                onChange={e => onSelectMany?.(c.items, e.target.checked)} /> {t('rj.board.all')}</label>}</div>
            {!ro && c.items.length > 0 && <p className="pj-hint">{t('rj.board.mobHint')}</p>}
            <div className="pj-mob-list">
              {c.items.length ? c.items.map(a => card(a, c)) : <div className="pj-col-empty">{t('rj.board.empty')}</div>}
            </div>
          </>
        })()}
      </div>
    </>
  )
}
