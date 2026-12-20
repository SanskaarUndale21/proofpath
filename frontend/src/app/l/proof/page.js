'use client'
// Proof: the signed credential (QR, share, history chain) + the evidence behind every level.
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { GrowthChart } from '@/components/Viz'
import { Icon, useUI } from '@/components/ui'
import Seal from '@/components/viz/Seal'
import Stamp from '@/components/viz/Stamp'
import TiltCard from '@/components/viz/TiltCard'
import EmptyArt from '@/components/viz/Empty'
import { Segs } from '@/components/viz/SkillBars'
import { SkelCred, SkelRows } from '@/components/viz/Skeleton'

export default function Proof() {
  const t = useT()
  const q = useSearchParams()
  const { user } = useAuth()
  const { toast, openSkill } = useUI()
  const lid = user.learner_id
  const [list, setList] = useState(null), [cred, setCred] = useState(null), [qr, setQr] = useState(''), [link, setLink] = useState('')
  const [code, setCode] = useState(''), [prof, setProf] = useState(null), [busy, setBusy] = useState(false), [diff, setDiff] = useState(null)

  async function show(c) {
    setCred(c); setCode('')
    const { code: k } = await api.credCode(c.id)
    setCode(k)
    // The QR carries the signed credential itself, so a scan verifies even if that server has never seen the code
    let packed = ''
    try { const { packCredential } = await import('@/lib/verify'); packed = await packCredential(c) } catch { /* code only */ }
    const url = `${location.origin}/verify?code=${k}` + (packed && packed.length < 1800 ? `&c=${packed}` : '')
    setLink(url); setQr(await QRCode.toDataURL(url, { margin: 2, width: 360, errorCorrectionLevel: 'L', color: { dark: '#121211', light: '#F9F6EE' } }))
  }
  async function load() { const l = await api.credentials(lid); setList(l); if (l.length) show(l[l.length - 1]); return l }
  async function issue() {
    setBusy(true)
    const before = list?.[list.length - 1]
    await api.issue(lid)
    const l = await load()
    const now = l[l.length - 1]
    const prev = Object.fromEntries((before?.credentialSubject.skills || []).map(s => [s.skill_id, s.level]))
    setDiff(now.credentialSubject.skills.filter(s => s.level !== (prev[s.skill_id] ?? 0)).map(s => ({ ...s, from: prev[s.skill_id] ?? 0 })))
    setBusy(false); toast(t('valid'))
  }
  async function share() {
    if (navigator.share) { try { await navigator.share({ title: t('proof.shareTitle'), url: link }) } catch { /* cancelled */ } }
    else { navigator.clipboard?.writeText(link); toast(t('proof.linkCopied')) }
  }
  useEffect(() => {
    load().then(l => { if (q.get('issue')) issue() })
    api.profile(lid).then(setProf)
  }, [])
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(cred, null, 2)], { type: 'application/json' }))
    a.download = 'hireup-credential.json'; a.click()
  }
  if (!list) return <><h1>{t('yourProof')}</h1><div className="split"><aside className="split-side"><SkelCred /></aside><div className="split-main"><SkelRows n={5} /></div></div></>

  return (
    <>
      <h1>{t('yourProof')}</h1>
      <div className="split">
      <aside className="split-side stick">
      {diff && <div className="card hot levelup">
        <div className="kicker">{t('whatChanged')}</div>
        {diff.length ? diff.map(s => <div key={s.skill_id} className="spread" style={{ padding: '4px 0' }}><span>{s.skill}</span><span><span className="muted">{s.from}</span> <b className="ok-t">{s.level}</b></span></div>)
          : <p className="muted" style={{ margin: 0 }}>{t('noChange')}</p>}
      </div>}
      {!cred ? <EmptyArt kind="credential" title={t('credNone')} body={t('proof.signBody')}
        action={<button className="btn" disabled={busy} onClick={issue}><Icon n="shield" size={18} /> {t('ns_credential_b')}</button>} />
        : <>
        <TiltCard className={'vz-cred' + (diff ? ' vz-celebrate' : '')}>
          <div className="vz-cred-face">
            <span className="vz-guil" aria-hidden="true" />
            <div className="vz-cred-top">
              <div style={{ minWidth: 0 }}>
                <div className="vz-cred-k">{t('vz.credKicker')}</div>
                <h2 className="vz-cred-name">{cred.credentialSubject.displayName}</h2>
                <div className="vz-cred-k">{t('credSigned', { date: t.date(cred.validFrom) })}</div>
              </div>
              <Stamp play={!!diff} label={diff ? t('vz.issued') : null}><Seal ring sheen size={74} /></Stamp>
            </div>
            <dl className="vz-cred-meta">
              <div><dt>{t('vz.skills')}</dt><dd className="n">{t.num(cred.credentialSubject.skills.filter(s => s.level > 0).length)}</dd></div>
              <div><dt>{t('vz.signed')}</dt><dd>{t.date(cred.validFrom, { year: undefined })}</dd></div>
              <div><dt>{t('vz.key')}</dt><dd className="mono">Ed25519</dd></div>
            </dl>
            {qr && <div className="vz-qrframe"><img src={qr} alt={t('proof.qrAlt')} width="232" height="232" /></div>}
            {code && <div className="vcode" aria-label={t('proof.codeAria')}>{code.slice(0, 3)} {code.slice(3, 6)} {code.slice(6)}</div>}
            <div className="vz-sig">
              <span className="vz-sig-ln" aria-hidden="true">HireUp</span>
              <small>{t('vz.sigNote')}</small>
              <span className="mono">{cred.id.split(':').pop().slice(0, 8)}</span>
            </div>
          </div>
        </TiltCard>
        <div className="note" style={{ textAlign: 'center', marginTop: 10 }}>{t('proof.codeNote', { host: typeof location !== 'undefined' ? location.host : '' })}</div>
        <div className="vz-cred-acts vz-sticky">
          <button className="btn" onClick={share}><Icon n="share" size={18} /> {t('ns_share_b')}</button>
          {code && <button className="btn ghost" onClick={() => { navigator.clipboard?.writeText(code); toast(t('proof.codeCopied')) }}>{t('proof.copyCode')}</button>}
          <a className="btn ghost" href={link} target="_blank">{t('tVerify')}</a>
          <button className="btn ghost" disabled={busy} onClick={issue}>{busy ? '…' : t('ns_credential_b')}</button>
        </div>
        </>}
      {cred && <details className="card"><summary className="muted" style={{ cursor: 'pointer' }}>{t('proof.more')}</summary>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn ghost sm" onClick={async () => { await api.revoke(cred.id); toast(t('proof.revoked')) }}>{t('proof.revoke')}</button></div></details>}
      </aside>

      <div className="split-main">
      <div className="sec"><h3>{t('evidence')}</h3><span className="note">{t('why')}</span></div>
      {!prof ? <SkelRows n={5} /> : <div className="card" style={{ padding: '4px 16px' }}>
        {prof.skills.map(s => <button key={s.skill_id} className="linkrow" onClick={() => openSkill(s.skill_id)}>
          <span style={{ flex: 1 }}>{s.skill}<span className="meta">{t.has('proof.src.' + s.why[0]?.source) ? t('proof.src.' + s.why[0]?.source) : t.has('c.src.' + s.why[0]?.source) ? t('c.src.' + s.why[0]?.source) : s.why[0]?.source}, {t('proof.conf', { c: t.has('proof.confv.' + s.confidence) ? t('proof.confv.' + s.confidence) : s.confidence })}</span></span>
          {s.level >= 2 && <Seal size={15} />}<Segs level={s.level} /><Icon n="arrow" size={16} /></button>)}
      </div>}
      {prof?.integrity?.answers > 0 && <div className="card">
        <div className="cap">{t('proof.integrity')}</div>
        <div className="row" style={{ marginTop: 6 }}><span className="tag">{t('fb.answers', { n: prof.integrity.answers })}</span>
          <span className={'tag ' + (prof.integrity.fast_correct ? 'bad' : 'ok')}>{t('proof.fast', { n: prof.integrity.fast_correct })}</span>
          <span className={'tag ' + (prof.integrity.pasted ? 'bad' : 'ok')}>{t('proof.pasted', { n: prof.integrity.pasted })}</span>
          <span className={'tag ' + (prof.integrity.tab_switches ? 'bad' : 'ok')}>{t('proof.tabs', { n: prof.integrity.tab_switches })}</span></div>
        <div className="note">{t.p(prof.integrity.note)}</div></div>}

      {list.length > 1 && <>
        <div className="sec"><h3>{t('growth')}</h3></div>
        <GrowthChart creds={list} onPick={openSkill} />
        <div className="sec" style={{ marginTop: 18 }}><h3 style={{ fontSize: 17 }}>{t('proof.history')}</h3></div>
        <div className="card" style={{ padding: '4px 16px' }}>
          {list.slice().reverse().map((c, i) => <button key={c.id} className="linkrow" onClick={() => show(c)}>
            <span>{t.date(c.validFrom)}{i === 0 && <span className="tag ok" style={{ marginLeft: 6 }}>{t('proof.latest')}</span>}</span>
            <span className="note">{t('proof.totalLinked', { n: c.credentialSubject.skills.reduce((a, s) => a + s.level, 0) })}</span></button>)}
        </div>
        <div className="note">{t('proof.chainNote')}</div>
      </>}
      </div>
      </div>
    </>
  )
}
