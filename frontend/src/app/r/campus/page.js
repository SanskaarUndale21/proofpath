'use client'
// Placement cell Students (package E): the cell's own students who agreed to share progress, by name. Readiness,
// skill heatmap, what to teach next, growth, groups (with a small-group guard), who is ready for open jobs, and the
// student list with nudge, nominate to a drive and a placement report.
import { Suspense, useMemo, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useHireMe } from '@/lib/api_hire'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import { ErrorState, PageHead, StatTile, useLoad } from '@/components/recruit/kit'
import { LineChart } from '@/components/recruit/Growth'
import { campus, downloadReport } from '@/lib/api_talent'
import Heatmap from '@/components/recruit/campus/Heatmap'
import StudentTable from '@/components/recruit/campus/StudentTable'
import NominateSheet from '@/components/recruit/campus/NominateSheet'
import '@/components/recruit/talent/talent.css'

function NudgeSheet({ open, onClose, ids, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  async function go() {
    setBusy(true); setErr('')
    try { const r = await campus.nudge({ learner_ids: ids, note }); toast(t('rtl.cam.nudged', { n: r.sent })); setNote(''); onDone?.(); onClose() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return <Sheet open={open} onClose={onClose} title={t('rtl.cam.nudgeT')}>
    <div className="ptl-sheet"><h2>{t('rtl.cam.nudgeT')}</h2>
      <p className="muted">{t('rtl.cam.nudgeB', { n: ids.length })}</p>
      <label className="l" htmlFor="ptl-ndg">{t('rtl.cam.nudgeNote')}</label>
      <textarea id="ptl-ndg" style={{ minHeight: 70 }} maxLength={300} value={note} onChange={e => setNote(e.target.value)} placeholder={t('rtl.cam.nudgePh')} />
      {err && <div className="note bad-t">{err}</div>}
      <div className="sheet-actions"><button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
        <button className="btn" disabled={busy || !ids.length} onClick={go}>{t('rtl.cam.nudgeBtn', { n: ids.length })}</button></div></div>
  </Sheet>
}

function Students() {
  const t = useT()
  const me = useHireMe(true)
  const { toast } = useUI()
  const [f, setF] = useState({ batch: '', branch: '', role: '' })
  const cell = me?.org_kind === 'institution'
  const d = useLoad(() => (cell ? campus.cohort(f) : null), [cell, f.batch, f.branch, f.role])
  const [qq, setQq] = useState(''), [only, setOnly] = useState(''), [sort, setSort] = useState('stuck')
  const [sel, setSel] = useState([]), [nudge, setNudge] = useState(false), [nom, setNom] = useState(false)
  const rows = useMemo(() => {
    let r = d.data?.students || []
    if (qq.trim()) r = r.filter(s => s.name.toLowerCase().includes(qq.trim().toLowerCase()))
    if (only === 'stuck') r = r.filter(s => s.stuck)
    if (only === 'ready') r = r.filter(s => s.ready)
    if (only === 'near') r = r.filter(s => !s.ready && s.missing.length === 1)
    const by = { stuck: (a, b) => (b.stuck - a.stuck) || (b.readiness - a.readiness), ready: (a, b) => b.readiness - a.readiness,
      growth: (a, b) => b.growth - a.growth, name: (a, b) => a.name.localeCompare(b.name) }[sort]
    return [...r].sort(by)
  }, [d.data, qq, only, sort])
  if (me && me.org_kind !== 'institution') return <div className="rx-wide"><PageHead title={t('r.tab.students')} />
    <Empty title={t('rtl.cam.forCells')} body={t('rtl.cam.forCellsBody')} action={<Link className="btn" href="/r/talent?tab=drives">{t('rtl.tab.drives')}</Link>} /></div>
  if (d.err) return <div className="rx-wide"><PageHead title={t('r.tab.students')} /><ErrorState err={d.err} onRetry={d.reload} /></div>
  if (!d.data) return <div className="rx-wide"><SkelCard /><SkelCard /><SkelCard /></div>
  const x = d.data, s = x.stats, gs = x.growth.series
  const first = gs.find(g => g.avg_total != null), last = gs[gs.length - 1]
  const names = Object.fromEntries(x.students.map(r => [r.learner_id, r.name]))
  async function exportCsv() { try { await downloadReport({ batch: f.batch, branch: f.branch }) } catch (e) { toast(e.message) } }
  return (
    <div className="rx-wide" style={{ paddingBottom: 80 }}>
      <PageHead kicker={me?.org_name} title={t('r.tab.students')} sub={t('rtl.cam.sub')}
        actions={<>
          <button className="btn sm ghost" onClick={exportCsv}><Icon n="download" size={16} /> {t('rtl.cam.export')}</button>
          <button className="btn sm ghost no-print" onClick={() => window.print()}>{t('rtl.cam.print')}</button>
          <Link className="btn sm ghost" href="/r/campus/overview">{t('tr.co.link')}</Link>
          <Link className="btn sm" href="/r/campus/drives">{t('rtl.tab.drives')}</Link></>} />
      <div className="rk-filters">
        <select value={f.batch} onChange={e => setF({ ...f, batch: e.target.value })} aria-label={t('rtl.st.batchF')}>
          <option value="">{t('rtl.cam.allBatches')}</option>{x.options.batches.map(b => <option key={b} value={b}>{t('rtl.cam.batch', { b })}</option>)}</select>
        <select value={f.branch} onChange={e => setF({ ...f, branch: e.target.value })} aria-label={t('rtl.st.branchF')}>
          <option value="">{t('rtl.cam.allBranches')}</option>{x.options.branches.map(b => <option key={b} value={b}>{b}</option>)}</select>
        <select value={f.role} onChange={e => setF({ ...f, role: e.target.value })} aria-label={t('rtl.st.roleF')}>
          <option value="">{t('rtl.cam.allRoles')}</option>{x.options.roles.map(r => <option key={r.role_id} value={r.role_id}>{t.p(r.title)}</option>)}</select>
        {d.loading && <span className="note">{t('r.kit.loading')}</span>}
      </div>
      <div className="rk-stats">
        <StatTile label={t('rtl.cam.sStudents')} value={s.students} sub={x.excluded ? t('rtl.cam.excluded', { n: x.excluded }) : t('rtl.cam.allShare')} />
        <StatTile label={t('rtl.cam.sReady')} value={s.ready_any} sub={t('rtl.cam.sReadySub', { n: s.ready_role })} tone="ac" />
        <StatTile label={t('rtl.cam.sImproved')} value={s.improved} sub={t('rtl.cam.sGain', { n: s.avg_gain })} tone="ok" />
        <StatTile label={t('rtl.cam.sStuck')} value={s.stuck} sub={t('rtl.cam.sStuckSub')} tone={s.stuck ? 'bad' : undefined} />
        <StatTile label={t('rtl.cam.sOffers')} value={s.offers} sub={t('rtl.cam.sApplied', { n: s.applied })} />
      </div>

      <div className="ptl-two">
        <div className="ptl-panel">
          <div className="ptl-row2"><b style={{ fontSize: 16 }}>{t('rtl.cam.heat')}</b><span className="note">{t('rtl.cam.heatSub', { n: x.size })}</span></div>
          <Heatmap rows={x.heatmap} size={x.size} />
          <p className="note">{t('rtl.cam.heatHow')}</p>
        </div>
        <div>
          <div className="ptl-panel">
            <b style={{ fontSize: 16 }}>{t('rtl.cam.teach')}</b>
            {x.missing.length === 0 && <p className="muted">{t('rtl.cam.noMissing')}</p>}
            {x.missing.map(m => <div key={m.skill_id} className="ptl-hbar"><span style={{ minWidth: 0 }}><b>{t.p(m.skill)}</b>
              <div className="note">{t('rtl.cam.forRoles', { r: m.roles.map(r => t.p(r)).join(', ') })}</div></span>
              <span className="ptl-meter"><i style={{ width: `${m.share}%` }} /></span><b className="n">{m.learners}</b></div>)}
            <p className="note">{t('rtl.cam.teachHow')}</p>
          </div>
          <div className="ptl-panel">
            <b style={{ fontSize: 16 }}>{t('rtl.cam.byRole')}</b>
            {x.roles.map(r => <div key={r.role_id} className="ptl-hbar"><span style={{ minWidth: 0 }}><b>{t.p(r.title)}</b>
              <div className="note">{t('rtl.cam.roleLine', { n: r.learners, r: r.ready, m: r.near })}</div></span>
              <span className="ptl-meter mk"><i style={{ width: `${r.readiness}%` }} /></span><b className="n">{r.readiness}%</b></div>)}
            <p className="note">{t('rtl.cam.readyHow')}</p>
          </div>
        </div>
      </div>

      <div className="ptl-two" style={{ marginTop: 12 }}>
        <div className="ptl-panel">
          <div className="ptl-row2"><b style={{ fontSize: 16 }}>{t('rtl.cam.growth')}</b>
            {first && last && <span className="note">{t('rtl.cam.growthLine', { a: first.avg_total, b: last.avg_total })}</span>}</div>
          <LineChart points={gs.map(g => ({ x: t.date(g.week_end, { year: undefined }), y: g.avg_total }))} label={y => t('rtl.cam.avgTotal', { n: y })} />
          <p className="note">{t('rtl.cam.growthHow')}</p>
        </div>
        <div className="ptl-panel">
          <b style={{ fontSize: 16 }}>{t('rtl.cam.groups')}</b>
          {x.groups.map(g => <div key={g.key} style={{ marginTop: 8 }}>
            <div className="cap">{t('rtl.grp.' + g.key)}</div>
            <table className="ptl-heat" style={{ borderSpacing: 0 }}>
              <thead><tr><th>{t('rtl.grp.group')}</th><th>{t('rtl.grp.n')}</th><th>{t('rtl.grp.ready')}</th><th>{t('rtl.grp.avg')}</th><th>{t('rtl.grp.active')}</th></tr></thead>
              <tbody>{g.groups.map(r => <tr key={r.g}><td>{g.key === 'lang' ? t('rtl.lang.' + r.g) : r.g}</td><td style={{ textAlign: 'center' }}>{r.small ? t('rtl.grp.few') : r.n}</td>
                <td style={{ textAlign: 'center' }}>{r.small ? '-' : r.ready_share + '%'}</td><td style={{ textAlign: 'center' }}>{r.small ? '-' : r.readiness + '%'}</td>
                <td style={{ textAlign: 'center' }}>{r.small ? '-' : r.active_share + '%'}</td></tr>)}</tbody></table></div>)}
          <p className="note">{t('rtl.cam.groupsHow')}</p>
        </div>
      </div>

      <div className="ptl-sec"><h2>{t('rtl.cam.jobs')}</h2><span>{t('rtl.cam.jobsSub')}</span></div>
      {x.jobs.length === 0 ? <p className="muted">{t('rtl.cam.noJobs')}</p> : <div className="ptl-list">{x.jobs.map(j => (
        <div key={j.id} className="ptl-item">
          <div className="ptl-row2"><h3>{j.title}</h3><span className="ptl-new">{t('rtl.cam.readyN', { n: j.ready_count })}</span></div>
          <div className="ptl-sum">{j.org} · {t('rtl.cam.needs', { s: j.skills.map(x2 => t.p(x2)).join(', ') })}</div>
          <div className="ptl-tags">{j.ready.map(r => <Link key={r.learner_id} href={`/r/talent/profile?id=${r.learner_id}`} className="ptl-tag ok">{r.name}</Link>)}
            {j.near.map(r => <Link key={r.learner_id} href={`/r/talent/profile?id=${r.learner_id}`} className="ptl-tag dim" title={t('rtl.st.needs', { s: r.missing.join(', ') })}>
              {r.name}: {t.p(r.missing[0])}</Link>)}</div>
          <div className="note">{t('rtl.cam.nearN', { n: j.near_count })}</div>
        </div>))}</div>}

      <div className="ptl-sec"><h2>{t('rtl.cam.list')}</h2><span>{t('rtl.cam.listSub', { n: rows.length, m: x.size })}</span></div>
      <div className="rk-filters">
        <input type="search" value={qq} onChange={e => setQq(e.target.value)} placeholder={t('rtl.cam.searchPh')} aria-label={t('rtl.cam.searchPh')} />
        <div className="ptl-chips">{[['', t('rtl.cam.fAll')], ['stuck', t('rtl.st.stuck')], ['ready', t('rtl.st.isReady')], ['near', t('rtl.drv.near')]].map(([k, l]) =>
          <button key={k || 'all'} className={'ptl-chip' + (only === k ? ' on' : '')} onClick={() => setOnly(k)}>{l}</button>)}</div>
        <select value={sort} onChange={e => setSort(e.target.value)} aria-label={t('rtl.f.sort')}>
          <option value="stuck">{t('rtl.cam.sortStuck')}</option><option value="ready">{t('rtl.cam.sortReady')}</option>
          <option value="growth">{t('rtl.cam.sortGrowth')}</option><option value="name">{t('rtl.cam.sortName')}</option></select>
      </div>
      {rows.length === 0 ? <Empty title={t('rtl.cam.noRows')} /> : <StudentTable rows={rows} sel={sel} onSel={setSel} />}
      <p className="note">{t('rtl.cam.stuckHow')} {t('rtl.cam.cohortHow')}</p>

      {sel.length > 0 && <div className="ptl-selbar"><b>{t('rtl.d.selected', { n: sel.length })}</b>
        <button className="btn sm" onClick={() => setNudge(true)}>{t('rtl.cam.nudge')}</button>
        <button className="btn sm ghost" onClick={() => setNom(true)}>{t('rtl.cam.nominate')}</button>
        <button className="btn sm ghost" onClick={() => setSel([])} aria-label={t('rtl.d.clear')}><Icon n="x" size={14} /></button></div>}
      <NudgeSheet open={nudge} onClose={() => setNudge(false)} ids={sel} onDone={() => setSel([])} />
      <NominateSheet open={nom} onClose={() => setNom(false)} learnerIds={sel} names={names} onDone={() => setSel([])} />
    </div>
  )
}

export default function StudentsPage() {
  return <Suspense fallback={<SkelCard />}><Students /></Suspense>
}
