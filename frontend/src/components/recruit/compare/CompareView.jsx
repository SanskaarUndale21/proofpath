'use client'
// Compare 2 to 4 applicants of one job (package B). Props: { jobId, ids: [appId], onOpen(id) }.
// Rows: proof, trust, each required skill (level + confidence band), interview, best project, growth in 8 weeks,
// must-haves, days in stage, availability answers. A row gets a "best" mark only on a real difference: skill bands that
// overlap and proof scores within 5 points are "no meaningful difference". Job admins can try other weights live.
import { useMemo, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { ErrorState, StageBadge, useLoad } from '@/components/recruit/kit'
import { dossier } from '@/lib/api_dossier'
import '@/components/recruit/recruit.css'
import '@/components/recruit/dossier/dossier.css'

const W_KEYS = ['skills', 'projects', 'certificates', 'interview']

function who(t, c) { return c.revealed && c.name ? c.name : c.alias }

export default function CompareView({ jobId, ids = [], onOpen }) {
  const t = useT(), { toast } = useUI()
  const key = ids.join(',')
  const { data: d, err, loading, reload } = useLoad(() => (ids.length >= 2 ? dossier.compare(ids) : null), [key])
  const [diffOnly, setDiffOnly] = useState(false)
  const [w, setW] = useState(null)
  const weights = w || d?.weights
  const live = useMemo(() => {
    if (!d || !weights) return {}
    const sum = W_KEYS.reduce((m, k) => m + (+weights[k] || 0), 0) || 1
    return Object.fromEntries(d.columns.map(c => [c.id, Math.round(W_KEYS.reduce((m, k) => m + (c.components[k] || 0) * (+weights[k] || 0), 0) / sum)]))
  }, [d, weights])

  if (ids.length < 2) return <Empty title={t('rd.cmp.pick')} body={t('rd.cmp.pickSub')} />
  if (err) return <ErrorState err={err} onRetry={reload} />
  if (!d) return <><SkelCard /><SkelCard /></>
  const cols = d.columns
  const meta = Object.fromEntries(d.rows_meta.map(m => [m.key, m]))
  const changed = w && W_KEYS.some(k => +w[k] !== d.weights[k])
  const wsum = weights ? W_KEYS.reduce((m, k) => m + (+weights[k] || 0), 0) : 100

  const row = (k, label, cell, grp) => {
    const m = meta[k] || { no_diff: false, best: [] }
    if (diffOnly && (m.no_diff || !m.best.length) && !grp) return null
    return <tr key={k} className={m.no_diff ? 'nd' : ''}>
      <th scope="row" className="lab">{label}{m.no_diff && <span className="ndtag">{t('rd.cmp.noDiff')}</span>}</th>
      {cols.map(c => <td key={c.id} className={m.best.includes(c.id) ? 'best' : ''}>{cell(c)}</td>)}
    </tr>
  }
  const grp = label => <tr className="grp" key={'g' + label}><td className="lab">{label}</td>{cols.map(c => <td key={c.id} />)}</tr>
  const lvl = s => s.level == null ? t('rd.none') : (s.band && s.band[1] > s.band[0] ? t('rd.cmp.band', { l: s.level, lo: s.band[0], hi: s.band[1] }) : String(s.level))
  const kos = [...new Set(cols.flatMap(c => Object.keys(c.knockouts || {})))]

  async function save() {
    if (wsum !== 100) return toast(t('rd.cmp.sum100'))
    try { await dossier.saveWeights(d.job.id, Object.fromEntries(W_KEYS.map(k => [k, +weights[k]]))); toast(t('rd.cmp.saved')); setW(null); reload() }
    catch (e) { toast(e.message) }
  }

  return (
    <div style={{ opacity: loading ? .7 : 1 }}>
      {d.banner && <div className="pd-note" style={{ marginTop: 0 }}><Icon n="scale" size={16} />{t('rd.cmp.banner', { a: d.banner.a, b: d.banner.b })}</div>}
      <div className="spread" style={{ flexWrap: 'wrap', gap: 8, margin: '6px 0 10px' }}>
        <span className="pd-small">{t('rd.cmp.rule')}</span>
        <label className="pd-small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 700 }}>
          <input type="checkbox" checked={diffOnly} onChange={e => setDiffOnly(e.target.checked)} style={{ width: 18, height: 18 }} />{t('rd.cmp.diffOnly')}</label>
      </div>
      <div className="pd-cmp-wrap">
        <table className="pd-cmp">
          <thead><tr><th className="lab">{t('rd.cmp.applicant')}</th>{cols.map(c => <th key={c.id} scope="col">
            <b style={{ display: 'block' }}>{who(t, c)}</b><StageBadge stage={c.stage} />
            <div className="pd-actions" style={{ marginTop: 6 }}>
              {onOpen ? <button className="btn ghost sm" onClick={() => onOpen(c.id)}>{t('rd.cmp.open')}</button>
                : <a className="btn ghost sm" href={`/r/applicant?id=${c.id}`}>{t('rd.cmp.open')}</a>}
            </div>
          </th>)}</tr></thead>
          <tbody>
            {grp(t('rd.cmp.gScores'))}
            {row('proof', t('rd.cmp.proof'), c => <><b>{changed ? live[c.id] : c.proof_effective}</b>{changed && <span className="pd-small"> ({c.proof_effective})</span>}</>)}
            {row('trust', t('rd.cmp.trust'), c => c.trust?.score ?? '-')}
            <tr className="nd"><th scope="row" className="lab">{t('rd.cmp.kw')}</th>{cols.map(c => <td key={c.id} style={{ color: 'var(--dim)' }}>{t.pct(c.keyword ?? 0)}</td>)}</tr>
            {grp(t('rd.cmp.gSkills'))}
            {d.job.skills.map(s => row('skill:' + s.skill_id, <>{s.name}{s.must && <span className="pd-tag mk" style={{ marginLeft: 4 }}>{t('rd.p.must')}</span>}
              <span className="ndtag">{t('rd.cmp.need', { n: s.min_level })}</span></>, c => {
              const x = c.skills[s.skill_id]
              return <span className={x.level != null && x.level >= s.min_level ? '' : 'muted'}>{lvl(x)}{x.conf && <span className="ndtag">{t('rd.conf.' + x.conf)}</span>}</span>
            }))}
            {grp(t('rd.cmp.gMore'))}
            {row('interview', t('rd.cmp.iv'), c => c.interview.done ? <>{c.interview.score}<span className="ndtag">{c.interview_categories.map(x => `${t('rd.i.cat.' + x.cat)} ${x.score}/4`).join(', ')}</span></>
              : c.interview.invited ? t('rd.g.waiting') : t('rd.g.notInvited'))}
            {row('project', t('rd.cmp.project'), c => c.project ? <>{c.project.score}/100<span className="ndtag">{t('rd.band.' + (c.project.band || 'checked'))}{c.project.defense != null ? `, ${t('rd.cmp.defended', { n: c.project.defense })}` : ''}</span></> : t('rd.none'))}
            {row('growth', t('rd.cmp.growth'), c => c.growth_8w == null ? '-' : `${c.growth_8w >= 0 ? '+' : ''}${c.growth_8w}`)}
            {row('must', t('rd.cmp.must'), c => c.must_total ? t('rd.of', { a: c.must_met, b: c.must_total }) : '-')}
            {row('days', t('rd.cmp.days'), c => c.days_in_stage ?? '-')}
            {kos.length > 0 && grp(t('rd.cmp.gAvail'))}
            {kos.map(k => <tr key={'ko' + k}><th scope="row" className="lab">{k}</th>{cols.map(c => <td key={c.id}>{String(c.knockouts?.[k] ?? '-')}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      {d.can_weights && weights && <div className="pd-card" style={{ marginTop: 14 }}>
        <h3>{t('rd.cmp.weights')}<small>{t('rd.cmp.weightsSub', { n: wsum })}</small></h3>
        <div className="pd-wts">{W_KEYS.map(k => <label key={k}>{t('rd.comp.' + k)}: {weights[k]}%
          <input type="range" min={0} max={80} step={5} value={weights[k]} onChange={e => setW({ ...weights, [k]: +e.target.value })} /></label>)}</div>
        <div className="pd-actions">
          <button className="btn sm" disabled={!changed || wsum !== 100} onClick={save}>{t('rd.cmp.save')}</button>
          {changed && <button className="btn ghost sm" onClick={() => setW(null)}>{t('rd.cmp.reset')}</button>}
          {wsum !== 100 && <span className="pd-small">{t('rd.cmp.sum100')}</span>}
        </div>
      </div>}
      <div className="pd-actions no-print"><button className="btn ghost sm" onClick={() => window.print()}><Icon n="download" size={15} />{t('rd.cmp.print')}</button></div>
    </div>
  )
}
