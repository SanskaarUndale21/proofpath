'use client'
// Placement cell overview: headline numbers, readiness distribution, batch progress (small-group guard), skills to teach
// next, campus drives with their funnel, and CSV exports.
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useHireMe } from '@/lib/api_hire'
import { campusApi } from '@/lib/api_trust'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import '@/components/trust/trust.css'

const FS = ['nominated', 'invited', 'registered', 'started', 'proved', 'interviewed', 'offered']

function Spread({ dist, n }) {
  const col = ['var(--line2)', 'var(--line2)', 'var(--mari)', 'var(--ac)', 'var(--ac)']
  return <span className="co-mini" aria-hidden="true">{dist.map((v, i) => <i key={i} style={{ width: (n ? 100 * v / n : 0) + '%', background: col[i], opacity: i === 3 ? .6 : 1 }} />)}</span>
}

export default function CampusOverview() {
  const t = useT()
  const { toast } = useUI()
  const me = useHireMe(true)
  const cell = me?.org_kind === 'institution'
  const d = useLoad(() => (cell ? campusApi.overview() : null), [cell])
  const dl = fn => fn().catch(e => toast(e.message))
  if (me && me.org_kind !== 'institution') return <div className="rx-wide"><PageHead title={t('tr.co.title')} />
    <Empty title={t('rtl.cam.forCells')} body={t('rtl.cam.forCellsBody')} /></div>
  if (d.err) return <div className="rx-wide"><PageHead title={t('tr.co.title')} /><ErrorState err={d.err} onRetry={d.reload} /></div>
  if (!d.data) return <div className="rx-wide"><SkelCard /><SkelCard /><SkelCard /></div>
  const x = d.data, n = x.students, max = Math.max(1, ...x.distribution.map(b => b.n))
  const pct = v => (n ? (100 * v) / n : 0) + '%'
  return (
    <div className="rx-wide tx-wrap">
      <Link href="/r/campus" className="tx-back"><Icon n="back" size={16} /> {t('tr.co.toStudents')}</Link>
      <PageHead kicker={me?.org_name} title={t('tr.co.title')} sub={t('tr.co.sub')}
        actions={<>
          <button className="btn sm ghost" onClick={() => dl(campusApi.studentsCsv)}><Icon n="download" size={15} /> {t('tr.co.exp.students')}</button>
          <button className="btn sm ghost" onClick={() => dl(campusApi.batchesCsv)}><Icon n="download" size={15} /> {t('tr.co.exp.batches')}</button>
          <button className="btn sm ghost" onClick={() => dl(campusApi.drivesCsv)}><Icon n="download" size={15} /> {t('tr.co.exp.drives')}</button></>} />
      <div className="co-tiles">
        <div><b>{t.num(n)}</b><span>{t('tr.co.students')}</span></div>
        <div><b>{t.num(x.ready.ready)}</b><span>{t('tr.co.ready')}</span></div>
        <div><b>{t.num(x.ready.near)}</b><span>{t('tr.co.near')}</span></div>
        <div><b>{t.num(x.stats.applied)}</b><span>{t('tr.co.applied')}</span></div>
        <div><b>{t.num(x.stats.offers)}</b><span>{t('tr.co.offers')}</span></div>
        <div><b>{t.num(x.stats.stuck)}</b><span>{t('tr.co.stuck')}</span></div>
      </div>
      {x.excluded > 0 && <p className="tx-hint" style={{ marginTop: 8 }}>{t('tr.co.excluded', { n: x.excluded })}</p>}
      <div className="tx-grid2">
        <section className="tx-sec">
          <h2>{t('tr.co.distH')}</h2>
          <p className="tx-lead">{t('tr.co.distB')}</p>
          <div className="co-dist" role="img" aria-label={x.distribution.map(b => `${t('tr.co.bucket', { a: b.from, b: b.to })}: ${b.n}`).join(', ')}>
            {x.distribution.map(b => <div className="co-col" key={b.from}><b>{b.n}</b><i style={{ height: (100 * b.n / max) * .78 + '%' }} />
              <small>{t('tr.co.bucket', { a: b.from, b: b.to })}</small></div>)}
          </div>
          <div className="co-split" aria-hidden="true"><i className="r" style={{ width: pct(x.ready.ready) }} /><i className="n" style={{ width: pct(x.ready.near) }} /><i className="f" style={{ width: pct(x.ready.far) }} /></div>
          <div className="co-legend"><span className="r">{t('tr.co.ready')} {x.ready.ready}</span><span className="n">{t('tr.co.near')} {x.ready.near}</span><span>{t('tr.co.far')} {x.ready.far}</span></div>
        </section>
        <section className="tx-sec">
          <h2>{t('tr.co.missingH')}</h2>
          {!x.top_missing.length ? <p className="tx-hint">-</p> : (
            <table className="tx-table"><tbody>{x.top_missing.map(m => (
              <tr key={m.skill_id}><td><b>{t.p(m.skill)}</b><div className="tx-hint">{m.roles.map(r => t.p(r)).join(', ')}</div></td>
                <td className="num">{m.learners}</td><td className="num">{t.pct(m.share)}</td></tr>))}</tbody></table>)}
        </section>
      </div>
      <section className="tx-sec">
        <h2>{t('tr.co.batchH')}</h2>
        <div className="tx-tablewrap"><table className="tx-table">
          <thead><tr><th>{t('tr.co.col.batch')}</th><th className="num">{t('tr.co.col.students')}</th><th className="num">{t('tr.co.col.readiness')}</th>
            <th className="num">{t('tr.co.col.ready')}</th><th className="num">{t('tr.co.col.applied')}</th><th className="num">{t('tr.co.col.offers')}</th>
            <th className="num">{t('tr.co.col.stuck')}</th><th>{t('tr.co.col.spread')}</th></tr></thead>
          <tbody>{x.batches.map(b => (
            <tr key={b.batch}><td><b>{b.batch === 'Not given' ? t('tr.co.notGiven') : b.batch}</b>{b.small && <div className="tx-hint">{t('tr.co.small', { n: x.min_group })}</div>}</td>
              <td className="num">{b.students}</td><td className="num">{b.readiness == null ? '-' : t.pct(b.readiness)}</td>
              <td className="num">{b.ready}</td><td className="num">{b.applied}</td><td className="num">{b.offers}</td><td className="num">{b.stuck}</td>
              <td><Spread dist={b.dist} n={b.students} /></td></tr>))}</tbody>
        </table></div>
      </section>
      <section className="tx-sec">
        <h2>{t('tr.co.drivesH')}</h2>
        {!x.drives.length ? <p className="tx-hint">{t('tr.co.drivesEmpty')}</p> : x.drives.map(v => (
          <div className="co-drive" key={v.id}>
            <header><div><h3><Link href={'/r/campus/drives?id=' + v.id}>{v.title}</Link></h3>
              <p>{v.org} · {v.jobs.join(', ')}{v.register_by ? ' · ' + t('tr.co.regBy', { d: t.date(v.register_by) }) : ''}</p></div>
              <span className="tx-tag">{t('tr.co.cap', { n: v.capacity })}</span></header>
            <div className="co-funnel">{FS.map(s => <div key={s}><b>{v.funnel[s] || 0}</b>{t('tr.co.fs.' + s)}</div>)}</div>
          </div>))}
      </section>
    </div>
  )
}
