'use client'
// Pipeline: Shortlisted, Interview, Hired. Tabs on mobile, columns on desktop.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { Empty, LevelDots, SkelCard, useUI } from '@/components/ui'

const COLS = [['shortlisted', 'Shortlisted'], ['interview', 'Interview'], ['hired', 'Hired']]

export default function Pipeline() {
  const t = useT()
  const { toast } = useUI()
  const [p, setP] = useState(null), [tab, setTab] = useState('shortlisted')
  const load = () => api.pipeline().then(setP)
  useEffect(() => { load() }, [])
  async function move(x, stage) { await api.moveStage({ learner_id: x.learner_id, stage }); toast(`${x.learner_id} → ${stage}`); load() }
  if (!p) return <SkelCard />
  const Card = ({ x }) => (
    <div className="card" style={{ margin: '8px 0' }}>
      <div className="spread"><Link href={`/r/candidate?id=${x.learner_id}`} style={{ color: 'inherit' }}><b>Candidate {x.learner_id}</b></Link>{x.credential_id && <span className="tag ok">signed</span>}</div>
      {x.top.map(s => <div key={s.skill_id} className="spread" style={{ padding: '2px 0' }}><span className="muted" style={{ fontSize: 14 }}>{s.skill}</span><LevelDots level={s.level} /></div>)}
      {x.query && <div className="note" style={{ marginTop: 4 }}>{x.query.slice(0, 60)}</div>}
      <div className="row" style={{ marginTop: 8 }}>
        {COLS.filter(([s]) => s !== x.stage).map(([s, l]) => <button key={s} className="btn ghost sm" onClick={() => move(x, s)}>→ {l}</button>)}
      </div>
    </div>
  )
  const active = p.filter(x => x.stage !== 'not_now')
  return (
    <>
      <h1>{t('tPipeline')}</h1>
      {active.length === 0 ? <Empty title="No one here yet" body="Shortlist candidates from search." action={<Link className="btn" href="/r">{t('search')}</Link>} /> : <>
        <div className="tabs" style={{ marginBottom: 10 }}>{COLS.map(([s, l]) => <button key={s} className={tab === s ? 'on' : ''} onClick={() => setTab(s)}>{l} · {p.filter(x => x.stage === s).length}</button>)}</div>
        <div className="cols">
          {COLS.map(([s, l]) => <div key={s} className={'col-' + s} style={{ display: undefined }} data-show={tab === s}>
            <div className="cap hide-sm">{l}</div>
            {p.filter(x => x.stage === s).map(x => <Card key={x.learner_id} x={x} />)}
          </div>)}
        </div>
      </>}
    </>
  )
}
