'use client'
// Proof tab: why this score (formula table, agree / disagree / adjust on every AI number, originals kept), each required
// skill against the job's level with its confidence band and evidence, what would raise the score (request this proof),
// projects, certificates and the signed credential (verified on the server; a code check that never shows the name).
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, useUI } from '@/components/ui'
import { BANDS } from '@/components/recruit/Trust'
import { tps } from '@/components/feedback/Feedback'
import { dossier } from '@/lib/api_dossier'
import { AdjustedLine, Card, Checks, Judge, OverrideDialog, Redacted, KIND_ICON, fmtV } from './parts'

const ST = { met: 'ok', below: 'warn', unproven: 'dash' }

function Scale({ s }) {
  const x = v => `${(Math.max(0, Math.min(4, v)) / 4) * 100}%`
  return <>
    <div className="pd-scale" aria-hidden="true">
      {[1, 2, 3].map(i => <span key={i} className="grid" style={{ left: x(i) }} />)}
      {s.level != null && <span className={'fill' + (s.status === 'met' ? '' : ' below')} style={{ width: x(s.level) }} />}
      {s.band && s.band[1] > s.band[0] && <span className="band" style={{ left: x(s.band[0]), width: `calc(${x(s.band[1])} - ${x(s.band[0])})` }} />}
      <span className="need" style={{ left: `calc(${x(s.min_level)} - 1.5px)` }} />
    </div>
    <div className="pd-scalek" aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <span key={i}>{i}</span>)}</div>
  </>
}

function WhyScore({ d, ov, setOv, onRemove }) {
  const t = useT()
  const p = d.proof
  const act = target => p.adjusted.find(a => a.target === target)
  return (
    <Card hot title={t('rd.p.why')} aside={t('rd.p.whySub')}>
      <div className="pd-why">
        <div className="total">
          <b>{p.score}{p.original != null && <s>{p.original}</s>}</b>
          <small>{p.original != null ? t('rd.p.afterAdj', { n: p.original }) : t('rd.p.outOf')}</small>
        </div>
        <div style={{ minWidth: 0 }}>
          <table className="pd-ftable">
            <thead><tr><th>{t('rd.p.part')}</th><th className="n">{t('rd.p.score')}</th><th className="n hide-s">{t('rd.p.weight')}</th><th className="n">{t('rd.p.points')}</th></tr></thead>
            <tbody>
              {p.components.map(c => {
                const target = 'component:' + c.key
                return <tr key={c.key}>
                  <td><b>{t('rd.comp.' + c.key)}</b>
                    <div><Judge appId={d.app.id} target={target} votes={p.votes[target]} can={d.can.judge}
                      onAdjust={() => setOv({ target, label: t('rd.comp.' + c.key), current: c.score, original: c.original, max: 100 })} /></div>
                    <AdjustedLine o={act(target)} can={d.can.judge} onRemove={onRemove} />
                  </td>
                  <td className="n"><b>{c.score}</b>{c.original != null && <div><s className="pd-small">{c.original}</s></div>}</td>
                  <td className="n hide-s">{t.pct(c.weight)}</td>
                  <td className="n">{fmtV(c.points)}</td>
                </tr>
              })}
              <tr className="sum"><td>{t('rd.p.total')}</td><td className="n" /><td className="n hide-s">{t.pct(100)}</td><td className="n"><b>{p.score}</b></td></tr>
            </tbody>
          </table>
          <p className="pd-stamp">{t('rd.p.stamp', { r: p.stamp.rubric, at: t.dateTime(p.stamp.screened_at) })} {t('rd.p.formula', {
            s: p.components[0]?.weight, pr: p.components[1]?.weight, c: p.components[2]?.weight, i: p.components[3]?.weight })}</p>
        </div>
      </div>
      {p.why?.length > 0 && <ul className="why" style={{ marginTop: 10 }}>{p.why.map((w, i) => <li key={i}>{tps(t, w)}</li>)}</ul>}
      <div className="pd-note"><Icon n="scale" size={16} />{t('rd.p.humans')}</div>
      <OverrideDialog open={!!ov} onClose={() => setOv(null)} appId={d.app.id} {...(ov || {})} onDone={ov?.onDone} />
    </Card>
  )
}

function SkillRow({ d, s, onEvidence, setOv, onRemove }) {
  const t = useT()
  const target = 'skill:' + s.skill_id
  const kinds = s.evidence.reduce((m, e) => ({ ...m, [e.kind]: (m[e.kind] || 0) + 1 }), {})
  const o = d.proof.adjusted.find(a => a.target === target)
  return (
    <div className="pd-skill">
      <div className="top">
        <b>{s.name}</b>
        {s.must && <span className="pd-tag mk">{t('rd.p.must')}</span>}
        <span className="pd-small">{t('rd.p.share', { n: s.share })}</span>
        <span className="sp" />
        <span className={'pd-tag ' + ST[s.status]}>{t('rd.sk.' + s.status)}</span>
      </div>
      <Scale s={s} />
      <div className="meta">
        <span>{t('rd.p.needHave', { need: s.min_level, have: s.level ?? t('rd.none') })}{s.original_level != null && <> (<s>{s.original_level}</s>)</>}</span>
        {s.claimed_level != null && <span>{t('rd.p.claims', { n: s.claimed_level })}</span>}
        <span>{s.confidence ? t('rd.p.conf', { c: t('rd.conf.' + s.confidence), lo: fmtV(s.band?.[0]), hi: fmtV(s.band?.[1]) }) : t('rd.conf.none')}</span>
        {s.last_at && <span>{t('rd.p.last', { d: t.date(s.last_at) })}</span>}
        <span>{t('rd.p.attempts', { n: s.attempts })}</span>
      </div>
      <div className="chips">
        {Object.entries(kinds).map(([k, n]) => <button key={k} className="pd-chip" onClick={() => onEvidence(s.skill_id)}><Icon n={KIND_ICON[k]} size={14} />{t('rd.src.' + k)} <small>{n}</small></button>)}
        {s.evidence.length === 0 && <span className="pd-small">{t('rd.p.noEv')}</span>}
        <span className="sp" style={{ flex: 1 }} />
        <Judge appId={d.app.id} target={target} votes={d.proof.votes[target]} can={d.can.judge}
          onAdjust={() => setOv({ target, label: t('rd.p.adjSkill', { s: s.name }), current: s.level ?? 0, original: s.original_level ?? s.level, max: 4 })} />
      </div>
      <AdjustedLine o={o} can={d.can.judge} onRemove={onRemove} />
    </div>
  )
}

function Raise({ d, onRequested }) {
  const t = useT(), { toast } = useUI()
  const [busy, setBusy] = useState('')
  const open = new Set(d.proof.requests.filter(r => r.status === 'open').map(r => r.kind + ':' + (r.skill_id || '')))
  const gaps = d.proof.skills.filter(s => s.status !== 'met')
  async function ask(skill_id, kind) {
    setBusy(kind + skill_id)
    try { await dossier.proofRequest(d.app.id, { skill_id, kind }); toast(t('rd.p.reqSent')); onRequested() } catch (e) { toast(e.message) }
    setBusy('')
  }
  return (
    <Card title={t('rd.p.raise')} aside={t('rd.p.raiseSub')}>
      {d.proof.next_steps?.length > 0 && <ul className="why" style={{ marginTop: 0 }}>{d.proof.next_steps.map((w, i) => <li key={i}>{tps(t, w)}</li>)}</ul>}
      {gaps.map(s => {
        const k = 'challenge:' + s.skill_id
        return <div key={s.skill_id} className="pd-req">
          <span><b>{s.name}</b> <span className="pd-small">{t('rd.p.needHave', { need: s.min_level, have: s.level ?? t('rd.none') })}</span></span>
          {open.has(k) ? <span className="pd-tag warn">{t('rd.p.requested')}</span>
            : <button className="btn ghost sm" disabled={!d.can.judge || !!busy} onClick={() => ask(s.skill_id, 'challenge')}><Icon n="send" size={14} />{t('rd.p.request')}</button>}
        </div>
      })}
      {!d.projects.some(p => p.band === 'verified') && <div className="pd-req">
        <span><b>{t('rd.p.reqProject')}</b></span>
        {open.has('project:') ? <span className="pd-tag warn">{t('rd.p.requested')}</span>
          : <button className="btn ghost sm" disabled={!d.can.judge || !!busy} onClick={() => ask(null, 'project')}><Icon n="send" size={14} />{t('rd.p.request')}</button>}
      </div>}
      {gaps.length === 0 && !d.proof.next_steps?.length && <p className="pd-sub" style={{ margin: 0 }}>{t('rd.p.allMet')}</p>}
      {d.proof.requests.length > 0 && <p className="pd-small" style={{ marginBottom: 0 }}>{t('rd.p.reqList', { list: t.list(d.proof.requests.map(r => r.skill || t('rd.p.kind.' + r.kind))) })}</p>}
    </Card>
  )
}

function Numbers({ n }) {
  const t = useT()
  if (!n) return null
  const cells = [
    [n.lines_mine ?? '-', n.lines_all != null ? t('rd.pj.lines', { n: n.lines_all }) : t('rd.pj.linesPending'), n.lines_all && n.lines_mine / n.lines_all < .5],
    [n.commits ?? 0, n.commits_total ? t('rd.pj.commits', { n: n.commits_total, p: n.commit_share }) : t('rd.pj.commitsBy'), n.commit_share != null && n.commit_share < 60],
    [n.days ?? 0, t('rd.pj.days'), (n.days ?? 0) < 3],
    [n.uploads ?? 0, t('rd.pj.uploads'), n.uploads > 0],
  ]
  return <div className="rx-nums">{cells.map(([v, l, warn]) => <div key={l} className={warn ? 'warn' : ''}><b>{v}</b><small>{l}</small></div>)}</div>
}

function Projects({ d }) {
  const t = useT()
  return (
    <Card title={t('rd.pj.title')} aside={d.blind ? t('rd.pj.blind') : null}>
      {d.projects.length === 0 && <p className="pd-sub" style={{ margin: 0 }}>{t('rd.pj.none')}</p>}
      {d.projects.map((p, k) => {
        const b = BANDS[p.band] || ['', p.band]
        return <div key={p.id} className="pd-card" style={{ boxShadow: 'none' }}>
          <h3>{p.name || t('rd.pj.n', { n: k + 1 })}<span className={'rx-band ' + b[0]}>{t('rd.band.' + (p.band || 'checked'))} {p.score}/100</span></h3>
          <p className="pd-sub">{t.p(p.kind)}{p.relevant ? `, ${t('rd.pj.relevant')}` : ''}</p>
          {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="pd-small">{p.url}</a>}
          <Numbers n={p.numbers} />
          <details><summary className="pd-small" style={{ cursor: 'pointer', fontWeight: 700 }}>{t('rd.pj.checks', { n: p.groups.reduce((m, g) => m + g.checks.length, 0) })}</summary><Checks groups={p.groups} /></details>
          <div className="rx-group"><h4><Icon n="mic" size={14} />{t('rd.pj.defense')}</h4>
            {!p.defense ? <p className="pd-sub" style={{ margin: 0 }}>{t('rd.pj.notDefended')}</p> : <>
              <p style={{ margin: '2px 0 6px' }}><b>{p.defense.score}/4</b> <span className="pd-small">{t('rd.pj.defAvg', { n: p.defense.questions.length, d: t.date(p.defense.at) })}</span></p>
              {p.defense.questions.map((q, i) => <div key={i} className="pd-turn">
                <div className="q">Q{i + 1}. <Redacted text={q.q} />{q.file && <span className="pd-small"> ({q.file})</span>}</div>
                <div className="a">{q.answer ? <Redacted text={q.answer} /> : <span className="muted">{t('rd.pj.noAnswer')}</span>}</div>
                <div className="meta"><span className={'rx-sc' + (q.grade >= 3 ? ' hi' : '')}>{q.grade ?? '?'}</span><span className="muted">{tps(t, q.reason)}</span></div>
              </div>)}</>}
          </div>
        </div>
      })}
    </Card>
  )
}

function Certs({ d }) {
  const t = useT()
  return (
    <Card title={t('rd.ce.title')}>
      {d.certificates.length === 0 && <p className="pd-sub" style={{ margin: 0 }}>{t('rd.ce.none')}</p>}
      {d.certificates.map((c, k) => {
        const b = BANDS[c.band] || ['', c.band]
        return <div key={c.id} style={{ padding: '8px 0', borderTop: k ? '1px solid var(--line)' : 0 }}>
          <div className="spread" style={{ gap: 8, flexWrap: 'wrap' }}><b>{c.title || t('rd.ce.n', { k: t.p(c.kind), n: k + 1 })}</b>
            <span className={'rx-band ' + b[0]}>{t('rd.band.' + (c.band || 'checked'))} {c.score}/100</span></div>
          <div className="pd-small">{t.p(c.kind)}{c.issuer ? `, ${c.issuer}` : ''}</div>
          <Checks groups={c.groups} />
        </div>
      })}
    </Card>
  )
}

function Credential({ d }) {
  const t = useT()
  const c = d.credential
  const [code, setCode] = useState(''), [res, setRes] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  async function check() {
    setBusy(true); setErr(''); setRes(null)
    try { setRes(await dossier.checkCode(d.app.id, code)) } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return (
    <Card title={t('rd.cr.title')} aside={t('rd.cr.sub')}>
      {!c.present ? <div className="pd-verdict none"><Icon n="help" size={18} />{t('rd.cr.none')}</div> : <>
        <div className={'pd-verdict ' + (c.valid ? 'ok' : 'bad')}><Icon n={c.valid ? 'shield' : 'alert'} size={18} />{c.valid ? t('rd.cr.valid') : t('rd.cr.invalid')}</div>
        <p className="pd-small">{t('rd.cr.meta', { d: t.date(c.issued_at), u: t.date(c.valid_until), n: c.chain })}</p>
        <details><summary className="pd-small" style={{ cursor: 'pointer', fontWeight: 700 }}>{t('rd.cr.checks', { n: c.checks.length })}</summary>
          {c.checks.map(x => <div key={x.name} className={'rx-check ' + (x.ok ? 'ok' : 'bad')}><span className="ic"><Icon n={x.ok ? 'tick' : 'x'} size={13} /></span>
            <div><b style={{ fontWeight: 650 }}>{t('rd.cr.ck.' + x.name)}</b><div className="muted">{tps(t, x.detail)}</div></div></div>)}</details>
      </>}
      <label className="cap" htmlFor="pd-code" style={{ marginTop: 12, display: 'block' }}>{t('rd.cr.code')}</label>
      <div className="pd-code">
        <input id="pd-code" inputMode="numeric" maxLength={11} value={code} onChange={e => setCode(e.target.value.replace(/[^\d ]/g, ''))} placeholder="123 456 789" />
        <button className="btn sm" disabled={busy || code.replace(/\D/g, '').length !== 9} onClick={check}>{t('rd.cr.check')}</button>
      </div>
      {err && <p className="note bad-t">{err}</p>}
      {res && <div className={'pd-verdict ' + (!res.found ? 'none' : res.match && res.valid ? 'ok' : 'bad')} style={{ marginTop: 8 }}>
        <Icon n={res.match && res.valid ? 'tick' : 'alert'} size={16} />
        {!res.found ? t('rd.cr.notFound') : !res.match ? t('rd.cr.other') : res.valid ? t('rd.cr.match', { d: t.date(res.issued_at) }) : t('rd.cr.matchBad')}</div>}
      <p className="pd-small" style={{ marginBottom: 0 }}>{t('rd.cr.privacy')}</p>
    </Card>
  )
}

export default function ProofTab({ d, onEvidence, reload, patchProof }) {
  const t = useT(), { toast } = useUI()
  const [ov, setOv] = useState(null)
  async function remove(o) {
    try { await dossier.removeOverride(d.app.id, o.id); toast(t('rd.ov.removed')); reload() } catch (e) { toast(e.message) }
  }
  const openOv = x => setOv({ ...x, onDone: () => reload() })
  return (
    <div>
      <WhyScore d={d} ov={ov} setOv={openOv} onRemove={remove} />
      <Card title={t('rd.p.skills')} aside={t('rd.p.skillsSub', { a: d.proof.skills.filter(s => s.status === 'met').length, b: d.proof.skills.length })}>
        {d.proof.skills.map(s => <SkillRow key={s.skill_id} d={d} s={s} onEvidence={onEvidence} setOv={openOv} onRemove={remove} />)}
        <p className="pd-small" style={{ marginBottom: 0 }}>{t('rd.p.bandNote')}</p>
      </Card>
      <div className="pd-cols even">
        <div style={{ minWidth: 0 }}><Raise d={d} onRequested={reload} /><Credential d={d} /></div>
        <div style={{ minWidth: 0 }}><Certs d={d} />
          {d.proof.overrides.length > 0 && <Card title={t('rd.p.history')} aside={t('rd.p.historySub')}>
            {d.proof.overrides.map(o => <div key={o.id} className="pd-req">
              <span><b>{labelOf(t, d, o.target)}</b> <span className="pd-small">{fmtV(o.from)} {'->'} {fmtV(o.to)}, {o.by}, {t.date(o.at)}</span>
                <span className="pd-small" style={{ display: 'block' }}>{o.reason}</span></span>
              <span className={'pd-tag ' + (o.active ? 'warn' : 'dash')}>{o.active ? t('rd.p.active') : t('rd.p.undone')}</span>
            </div>)}
          </Card>}
        </div>
      </div>
      <Projects d={d} />
    </div>
  )
}

export function labelOf(t, d, target) {
  if (target.startsWith('skill:')) return d.proof.skills.find(s => s.skill_id === target.slice(6))?.name || target
  if (target.startsWith('component:')) return t('rd.comp.' + target.slice(10))
  if (target.startsWith('interview:turn:')) return t('rd.i.answerN', { n: +target.split(':')[2] + 1 })
  return target
}
