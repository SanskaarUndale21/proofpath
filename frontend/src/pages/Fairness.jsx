// Fairness report: probes, scorer agreement, item bias, claimed vs proven. Honest numbers. Owner: P4 (numbers from P2).
import { useT } from '../i18n'
import { api } from '../api'
import { Icon, ErrorBox, PageSkeleton, useAsync } from '../ui'
import { m, Reveal, CountUp, EASE } from '../motion'

const pct = v => Math.round(v * 100)

export default function Fairness() {
  const t = useT(), q = useAsync(() => api.fairness(), [])
  if (q.loading) return <div className="wrap page"><PageSkeleton /></div>
  if (q.error) return <div className="wrap page"><ErrorBox error={q.error} onRetry={q.reload} /></div>
  const r = q.data, a = r.agreement, bl = a.by_lang_exact || a.by_lang || {}
  const allZero = r.probes.every(p => p.spread === 0)
  const dif = r.dif || []
  const cvp = r.claimed_vs_proven?.claimed_but_unproven_pct
  const flagged = dif.filter(d => d.flag)

  return (
    <div className="wrap page">
      <div className="page-head"><span className="eyebrow">{t('fairness')}</span><h1>{t('fairTitle')}</h1><p>{t('fairSub')}</p></div>

      <div className="fair-grid">
        <Reveal><div className="card"><div className="row"><Icon n="scale" size={24} /><h3>{t('probes')}</h3></div><p className="small muted" style={{ margin: '8px 0 14px', maxWidth: '60ch' }}>{t('probesD')}</p>
          <div className="row" style={{ gap: 14 }}><span className="big-num"><CountUp to={r.probes.filter(p => p.spread === 0).length} />/{r.probes.length}</span><span className={'badge ' + (allZero ? 'ok' : 'bad')}>{allZero ? t('identical') : t('flagged')}</span></div>
          <div className="grid2" style={{ marginTop: 10, columnGap: 32 }}>{r.probes.map(p => (
            <div className="probe" key={p.set}>
              <div className="row between"><b className="small">{p.set}</b><span className={'badge ' + (p.spread ? 'bad' : 'ok')}>{t('spread')} {p.spread}</span></div>
              <div className="dots">{Object.entries(p.scores).map(([n, s]) => <span key={n}><span className="lvl sm l2" style={{ minWidth: 22, height: 22, fontSize: 14 }}>{s}</span>{n.split(' (')[0]}</span>)}</div>
            </div>))}</div>
          <p className="tiny muted" style={{ marginTop: 12 }}>{t('blindNote')}</p>
        </div></Reveal>

        <Reveal delay={.12}><div className="card"><div className="row"><Icon n="target" size={24} /><h3>{t('agreement')}</h3></div>
          <div className="row" style={{ gap: 32, margin: '16px 0 6px', alignItems: 'flex-end' }}>
            <div><div className={'big-num' + (a.exact < 0.7 ? ' warn' : '')}><CountUp to={pct(a.exact)} suffix="%" /></div><div className="small muted">{t('exact')}</div></div>
            <div><div className="big-num"><CountUp to={pct(a.within_1)} suffix="%" /></div><div className="small muted">{t('within1')}</div></div>
          </div>
          <div className="tiny muted">n = {a.n} {t('sampleN')}</div>
          {a.exact < 0.7 && <span className="badge tan" style={{ marginTop: 12 }}>{t('improving')}</span>}
          <div className="label" style={{ marginTop: 22 }}>{t('byLang')}</div>
          {Object.entries(bl).map(([k, v]) => <div className="hbar" key={k}><span><b>{k.toUpperCase()}</b></span><div className="tr"><m.i className={v < 0.7 ? 'warn' : ''} initial={{ width: 0 }} whileInView={{ width: pct(v) + '%' }} viewport={{ once: true }} transition={{ duration: 1, ease: EASE }} /></div><span>{pct(v)}%</span></div>)}
        </div></Reveal>

        {dif.length > 0 && <Reveal><div className="card"><h3>{t('dif')}</h3><p className="small muted" style={{ margin: '8px 0 12px' }}>{t('difD')}</p>
          <div className="row" style={{ gap: 14 }}><span className="big-num">{flagged.length}</span><span className={'badge ' + (flagged.length ? 'tan' : 'ok')}>{flagged.length ? t('flagged') : t('clean')}</span></div>
          <div className="tiny muted" style={{ marginTop: 6 }}>{dif.length} items</div>
          {flagged.slice(0, 5).map(d => <div key={d.item_id} className="small" style={{ marginTop: 8 }}><b>{d.item_id}</b> <span className="muted">{d.detail}</span></div>)}</div></Reveal>}
        {cvp != null && <Reveal delay={.1}><div className="card"><h3>{t('cvp')}</h3><p className="small muted" style={{ margin: '8px 0 12px' }}>{t('cvpD')}</p>
          <div className="big-num warn"><CountUp to={cvp} suffix="%" /></div></div></Reveal>}
      </div>
    </div>
  )
}
