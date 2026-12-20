'use client'
// Funnel tab: stage funnel with conversion, time in stage, sources, proof completion, offers, device and language mix.
import { useT } from '@/lib/i18n'
import { StatTile } from '@/components/recruit/kit'
import { Bar, Card, gLabel, pctOf, daysOf } from './parts'
import StageTimes from './StageTimes'
import SourceTable from './SourceTable'

export function FunnelChart({ data }) {
  const t = useT()
  const top = data.stages[0]?.n || 0
  return (
    <div className="pi-funnel" role="list" aria-label={t('ri.f.title')}>
      {data.stages.map((s, i) => {
        const lbl = t('ri.f.rowLabel', { stage: t('r.stage.' + s.stage), n: s.n, p: pctOf(t, top ? s.n / top : 0) })
        return (
          <div key={s.stage} className="pi-frow" role="listitem">
            <span className="pi-fname">{t('r.stage.' + s.stage)}</span>
            <span className="pi-fbar"><Bar value={s.n} max={top} tone={i === 0 ? 'ink' : s.stage === 'hired' ? 'mk' : 'ink'} label={lbl} h={18} /></span>
            <b className="pi-fn">{t.num(s.n)}</b>
            <span className="pi-fconv">{s.conv == null ? t('ri.f.start') : t('ri.f.conv', { p: pctOf(t, s.conv) })}</span>
          </div>
        )
      })}
      <p className="pi-sub" style={{ marginTop: 8 }}>{t('ri.f.exits', { a: data.exits.not_now, b: data.exits.withdrawn })}</p>
    </div>
  )
}

function Completion({ p }) {
  const t = useT()
  const keys = ['resume', 'skill_proven', 'interview', 'project', 'certificate', 'all_skills']
  return (
    <div className="pi-bars">
      {keys.map(k => (
        <div key={k} className="pi-brow">
          <span>{t('ri.pc.' + k)}</span>
          <Bar value={p[k] || 0} max={1} label={t('ri.pc.' + k) + ': ' + pctOf(t, p[k])} />
          <b>{pctOf(t, p[k])}</b>
        </div>
      ))}
    </div>
  )
}

function Mix({ rows, dim }) {
  const t = useT()
  if (!rows?.length) return <p className="pi-sub">{t('ri.none')}</p>
  return (
    <div className="pi-bars">
      {rows.map(r => (
        <div key={r.g} className="pi-brow">
          <span>{gLabel(t, dim, r.g)}</span>
          {r.share == null ? <span className="pi-na">{t('ri.lt5')}</span> : <Bar value={r.share} max={1} label={gLabel(t, dim, r.g) + ': ' + pctOf(t, r.share)} />}
          <b>{r.share == null ? '<5' : pctOf(t, r.share)}</b>
        </div>
      ))}
    </div>
  )
}

export default function FunnelPanel({ data, compact }) {
  const t = useT()
  const tt = data.time_to, o = data.offers
  return (
    <>
      <div className="rk-stats">
        <StatTile label={t('ri.f.applicants')} value={t.num(data.total)} sub={t('ri.f.applicantsSub')} />
        <StatTile label={t('ri.f.toShort')} value={daysOf(t, tt.shortlist.median_days)} sub={t('ri.f.p90', { d: daysOf(t, tt.shortlist.p90_days), n: tt.shortlist.n })} />
        <StatTile label={t('ri.f.toOffer')} value={daysOf(t, tt.offer.median_days)} sub={t('ri.f.p90', { d: daysOf(t, tt.offer.p90_days), n: tt.offer.n })} />
        <StatTile label={t('ri.f.accept')} value={pctOf(t, o.accept_rate)} sub={t('ri.f.acceptSub', { a: o.accepted, s: o.sent, w: o.waiting })} />
      </div>
      <div className="pi-grid">
        <Card title={t('ri.f.title')} sub={t('ri.f.sub')}><FunnelChart data={data} /></Card>
        <Card title={t('ri.ts.title')} sub={t('ri.ts.sub')}><StageTimes rows={data.time_in_stage} /></Card>
      </div>
      {!compact && <>
        <Card title={t('ri.src.title')} sub={t('ri.src.sub')}><SourceTable rows={data.sources} /></Card>
        <div className="pi-grid">
          <Card title={t('ri.pc.title')} sub={t('ri.pc.sub')}><Completion p={data.proof_completion} /></Card>
          <Card title={t('ri.mix.title')} sub={t('ri.mix.sub')}>
            <div className="cap">{t('ri.dim.device')}</div><Mix rows={data.mix.device} dim="device" />
            <div className="cap" style={{ marginTop: 10 }}>{t('ri.dim.lang')}</div><Mix rows={data.mix.lang} dim="lang" />
          </Card>
        </div>
      </>}
    </>
  )
}
