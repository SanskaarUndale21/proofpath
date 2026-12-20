'use client'
// Integrity tab (was Trust): one plain sentence and a grade on top, then only what needs a person (open flags, medium
// and high integrity events). The full record (trust factors, every flag with its review history, identity, proctoring,
// challenge answers, verification steps, every session) stays one tap away under "Show full record".
// Flags never reject anyone and never change a score or a stage.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, useUI } from '@/components/ui'
import Trust from '@/components/recruit/Trust'
import { dossier } from '@/lib/api_dossier'
import { Card } from './parts'
import { AppIntegrity } from '@/components/integrity/Timeline'

const STATUS = { unreviewed: 'dash', asked: 'warn', cleared: 'ok', confirmed: 'bad' }

function FlagRow({ d, f, onDone }) {
  const t = useT(), { toast } = useUI()
  const [note, setNote] = useState(''), [busy, setBusy] = useState(''), [confirming, setConfirming] = useState(false)
  async function set(status) {
    setBusy(status)
    try { await dossier.flag(d.app.id, f.key, { status, note: note.trim() }); toast(t('rd.f.saved.' + status)); setNote(''); setConfirming(false); onDone() }
    catch (e) { toast(e.message) }
    setBusy('')
  }
  async function retake() {
    setBusy('retake')
    try { await dossier.proofRequest(d.app.id, { kind: 'interview_retake' }); toast(t('rd.f.retakeSent')); onDone() } catch (e) { toast(e.message) }
    setBusy('')
  }
  return (
    <div className={'pd-flag ' + f.severity}>
      <div className="top">
        <b>{t.p(f.label)}</b>
        <span className="pd-tag">{t('rd.f.sev.' + f.severity)}</span>
        <span className={'pd-tag ' + STATUS[f.status]}>{t('rd.f.st.' + f.status)}</span>
      </div>
      <div className="pd-small" style={{ marginTop: 4 }}>{f.key === 'iv:risk' ? t('rd.f.val.risk', { v: t('rd.risk.' + f.value) }) : t('rd.f.val.n', { n: f.value })}</div>
      {f.signals?.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13.5 }}>{f.signals.map(s => <li key={s}>{t.p(s)}</li>)}</ul>}
      {f.reviews?.length > 0 && <ul className="hist">{f.reviews.map((r, i) => <li key={i}><b>{t('rd.f.st.' + r.status)}</b>, {r.by}, {t.dateTime(r.at)}{r.note ? `: ${r.note}` : ''}</li>)}</ul>}
      {d.can.judge && <>
        {(confirming || f.status === 'unreviewed' || f.status === 'asked') && <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500}
          placeholder={confirming ? t('rd.f.notePhConfirm') : t('rd.f.notePh')} aria-label={t('rd.f.noteAria')} />}
        <div className="pd-actions">
          <button className="btn ghost sm" disabled={!!busy} onClick={() => set('cleared')}><Icon n="tick" size={14} />{t('rd.f.clear')}</button>
          {!confirming ? <button className="btn ghost sm" disabled={!!busy} onClick={() => setConfirming(true)}><Icon n="alert" size={14} />{t('rd.f.confirm')}</button>
            : <button className="btn sm" disabled={!!busy || note.trim().length < 5} onClick={() => set('confirmed')}>{t('rd.f.confirmNow')}</button>}
          <button className="btn ghost sm" disabled={!!busy || f.status === 'asked'} onClick={() => set('asked')}><Icon n="send" size={14} />{t('rd.f.ask')}</button>
          {f.key === 'iv:risk' && <button className="btn ghost sm" disabled={!!busy} onClick={retake}><Icon n="again" size={14} />{t('rd.f.retake')}</button>}
        </div>
        {confirming && <p className="pd-small" style={{ marginBottom: 0 }}>{t('rd.f.confirmRule')}</p>}
      </>}
    </div>
  )
}

export default function TrustTab({ d, reload }) {
  const t = useT()
  const tr = d.trust, id = tr.identity, ch = tr.challenge || {}
  const dev = tr.device || {}
  const weak = /basic|feature|low/i.test(dev.device || '') || /patchy|2g|slow|poor/i.test(dev.connectivity || '')
  const open = tr.flags.filter(f => !['cleared', 'confirmed'].includes(f.status))
  const risk = d.interview?.done ? d.interview.risk : null
  const grade = open.length ? 'look' : risk && risk !== 'clear' ? 'note' : 'clear'
  return (
    <>
    <div className={'rs-trusthead ' + grade} role="status">
      <span className="rs-grade">{t('rs.tr.grade.' + grade)}</span>
      <p>{open.length ? t('rs.tr.look', { n: open.length }) : grade === 'note' ? t('rs.tr.note') : t('rs.tr.clear')}
        {tr.score?.score != null && <span className="rs-trustn"> {t('rs.tr.score', { n: tr.score.score })}</span>}</p>
    </div>
    <p className="pd-small" style={{ marginTop: 6 }}><Icon n="scale" size={13} /> {t('rd.t.never')}</p>
    {open.length > 0 && <Card title={t('rs.tr.toCheck')} aside={t('rd.t.flagsN', { n: open.length })}>
      {open.map(f => <FlagRow key={f.key} d={d} f={f} onDone={reload} />)}
    </Card>}
    <div style={{ marginTop: 12 }}><Card title={t('ig.title')}><AppIntegrity aid={d.app.id} simple /></Card></div>
    <details className="rs-more">
      <summary>{t('rs.tr.full')}</summary>
    <div className="pd-cols">
      <div style={{ minWidth: 0 }}>
        {tr.score ? <div style={{ marginBottom: 16 }}><Trust t={tr.score} hot /></div> : <div className="pd-empty"><b>{t('rd.t.noTrust')}</b></div>}
        <Card title={t('rd.t.steps')}>
          <ol className="vsteps">{(d.proof.steps || []).map(s => (
            <li key={s.name} className={s.ok ? 'ok' : s.ok === false ? 'bad' : ''}>
              <span className="dot"><Icon n={s.ok ? 'tick' : s.ok === false ? 'x' : 'help'} size={13} /></span>
              <div><b>{t.p(s.name)}</b><div className="muted">{t.p(s.detail)}</div></div>
            </li>))}</ol>
        </Card>
      </div>
      <div style={{ minWidth: 0 }}>
        <Card title={t('rd.t.flags')} aside={t('rd.t.flagsN', { n: tr.flags.length })}>
          {tr.flags.length === 0 && <p className="pd-sub" style={{ margin: 0 }}>{t('rd.t.noFlags')}</p>}
          {tr.flags.map(f => <FlagRow key={f.key} d={d} f={f} onDone={reload} />)}
        </Card>
        <Card title={t('rd.t.identity')}>
          <div className="pd-kv">
            <span>{t('rd.t.enrolled')}</span><span>{id.enrolled ? t('rd.yes') : t('rd.no')}</span>
            <span>{t('rd.t.faceChecks')}</span><span>{id.checks}</span>
            <span>{t('rd.t.faceFlags')}</span><span>{id.flags}</span>
            <span>{t('rd.t.noFace')}</span><span>{id.no_face}</span>
            {id.session && <><span>{t('rd.t.session')}</span><span>{t('rd.t.sessionV', { n: id.session.checks, f: id.session.flags })}</span></>}
          </div>
          {!id.enrolled && <p className="pd-small" style={{ marginBottom: 0 }}>{t('rd.t.notEnrolled')}</p>}
        </Card>
        <Card title={t('rd.t.proctor')}>
          {tr.proctor.length === 0 ? <p className="pd-sub" style={{ margin: 0 }}>{tr.proctor_recorded === false ? t('rd.i.notRecorded') : t('rd.i.noMarkers')}</p>
            : <div className="pd-kv">{tr.proctor.flatMap(m => [<span key={m.key + 'l'}>{t.p(m.label)}</span>, <span key={m.key + 'v'}>{m.value}</span>])}</div>}
        </Card>
        <Card title={t('rd.t.challenge')}>
          <div className="pd-kv">
            <span>{t('rd.t.answers')}</span><span>{ch.answers ?? 0}</span>
            <span>{t('rd.t.pasted')}</span><span>{ch.pasted ?? 0}</span>
            <span>{t('rd.t.tabs')}</span><span>{ch.tab_switches ?? 0}</span>
            <span>{t('rd.t.fast')}</span><span>{ch.fast_correct ?? 0}</span>
          </div>
        </Card>
        <p className="pd-small">{dev.device || dev.connectivity ? t('rd.t.device', { d: dev.device || t('rd.t.unknown'), c: dev.connectivity || t('rd.t.unknown') }) : ''}
          {weak ? ` ${t('rd.t.weak')}` : ''}</p>
        <Link href="/verify" className="pd-small" style={{ fontWeight: 700 }}>{t('rd.t.verifyLink')}</Link>
      </div>
    </div>
    </details>
    </>
  )
}
