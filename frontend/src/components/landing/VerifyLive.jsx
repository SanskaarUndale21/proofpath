'use client'
// S7 Check it yourself: a real credential verified on the page. Prefilled with the demo code; runs once when the
// section is 40% in view. Four check lines appear one by one (found, signature checked in this browser with the
// shared lib/verify helper, not revoked, history chain). "Change one level" edits the local copy and re-runs only the
// signature, which fails. If the register cannot be reached, a saved sample (public/landing/sample-credential.json)
// is checked instead and labelled.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { verifyLocal } from '@/lib/verify'
import { useT } from '@/lib/i18n'
import Seal from '@/components/viz/Seal'
import { reducedMotion, useInView } from '@/components/viz/motion'
import { MarkText } from './LandingFX'
import './verify.css'

const DEMO = '202631031'
const sleep = ms => new Promise(r => setTimeout(r, reducedMotion() ? 0 : ms))
const group = d => d.replace(/\D/g, '').slice(0, 9).replace(/(\d{3})(?=\d)/g, '$1 ')
const IDLE = ['idle', 'idle', 'idle', 'idle']

export default function VerifyLive() {
  const t = useT()
  const [ref, seen] = useInView(0.4)
  const [code, setCode] = useState(group(DEMO))
  const [lines, setLines] = useState(IDLE)
  const [cred, setCred] = useState(null)
  const [orig, setOrig] = useState(null)
  const [state, setState] = useState('idle')   // idle | busy | ok | bad | none
  const [offline, setOffline] = useState(false)
  const [flip, setFlip] = useState(false)
  const [shake, setShake] = useState(0)
  const ran = useRef(false)
  const runId = useRef(0)

  const set = (i, v) => setLines(l => l.map((x, j) => (j === i ? v : x)))

  async function run(raw) {
    const id = ++runId.current
    const live = () => id === runId.current
    const k = raw.replace(/\D/g, '')
    setState('busy'); setLines(IDLE); setOffline(false); setFlip(false)
    if (k.length !== 9) { setState('none'); return }
    set(0, 'wait')
    let c = null, off = false
    try { c = await api.byCode(k) } catch (e) {
      if (e?.status === 404 || k !== DEMO) { await sleep(250); if (live()) { set(0, 'bad'); setState('none'); setCred(null) } return }
      off = true
      c = await fetch('/landing/sample-credential.json').then(r => r.json()).catch(() => null)
    }
    await sleep(250)
    if (!live() || !c) return
    setOffline(off); setCred(c); setOrig(c); set(0, 'ok')
    set(1, 'wait')
    const issuer = off ? null : await api.issuer().catch(() => null)
    const sig = await verifyLocal(c, issuer?.public_key_b64 || c.proof?.publicKey)
    await sleep(250)
    if (!live()) return
    set(1, sig.ok ? 'ok' : 'bad')
    let server = null
    if (!off) { set(2, 'wait'); set(3, 'wait'); server = await api.verify(c).catch(() => null) }
    await sleep(250)
    if (!live()) return
    const chk = n => { const x = server?.checks?.find(y => y.name === n); return x ? (x.ok ? 'ok' : 'bad') : 'skip' }
    set(2, off ? 'skip' : chk('status'))
    await sleep(250)
    if (!live()) return
    set(3, off ? 'skip' : chk('chain'))
    setState(sig.ok ? 'ok' : 'bad')
  }

  async function tamper() {
    if (!orig) return
    runId.current++
    const c = JSON.parse(JSON.stringify(cred || orig))
    const s = c.credentialSubject.skills[0]
    s.level = s.level >= 4 ? s.level - 1 : s.level + 1
    setCred(c); setFlip(true); setLines(l => ['ok', 'wait', 'skip', 'skip']); setState('busy')
    const sig = await verifyLocal(c, c.proof?.publicKey)
    await sleep(320)
    setLines(['ok', sig.ok ? 'ok' : 'bad', 'skip', 'skip'])
    setState(sig.ok ? 'ok' : 'bad')
    if (!sig.ok) setShake(x => x + 1)
  }
  const reset = () => { setCode(group(DEMO)); run(DEMO) }

  useEffect(() => { if (seen && !ran.current) { ran.current = true; run(DEMO) } }, [seen])
  // the hero card's code sends visitors here
  useEffect(() => {
    const on = () => { setCode(group(DEMO)); run(DEMO) }
    addEventListener('lp-verify', on)
    return () => removeEventListener('lp-verify', on)
  }, [])

  const sub = cred?.credentialSubject
  const skills = sub?.skills || []
  const tampered = cred && orig && cred !== orig
  const L = [t('lp2.vf.c1'), t('lp2.vf.c2'), t('lp2.vf.c3'), t('lp2.vf.c4')]

  return (
    <section ref={ref} className="lp-sec vf" id="verify" aria-labelledby="vf-h">
      <div className="vf-txt">
        <p className="lp-eb">{t('lp2.vf.eb')}</p>
        <h2 className="lp-h2" id="vf-h"><MarkText text={t('lp2.vf.h')} mark={t('lp2.vf.hm')} /></h2>
        <p className="lp-intro">{t('lp2.vf.intro')}</p>
        <div className="vf-acts">
          <button type="button" className="btn ghost" onClick={() => { setCode(group(DEMO)); run(DEMO) }}>{t('lp2.vf.demo')}</button>
          <button type="button" className="btn ghost" onClick={tamper} disabled={!orig || state === 'busy'}>{t('lp2.vf.tamper')}</button>
          {tampered && <button type="button" className="btn ghost" onClick={reset}>{t('lp2.vf.reset')}</button>}
        </div>
        <p className="vf-note">{t('lp2.vf.foot')}</p>
      </div>

      <div key={shake} className={'vf-panel ' + state + (shake ? ' shook' : '')}>
        <form className="vf-form" onSubmit={e => { e.preventDefault(); run(code) }}>
          <input className="vf-in mono" inputMode="numeric" autoComplete="off" aria-label={t('lp2.vf.input')} value={code}
            onChange={e => setCode(group(e.target.value))} />
          <button type="submit" className="btn">{t('lp2.vf.go')}</button>
        </form>
        <ul className="vf-lines" aria-live="polite">
          {state === 'none' ? <li className="bad"><i aria-hidden="true" />{t('lp2.vf.none')}</li>
            : L.map((x, i) => (
              <li key={i} className={lines[i]}>
                <i aria-hidden="true" />
                <span>{i === 1 && lines[1] === 'bad' ? t('lp2.vf.bad') : x}</span>
                {lines[i] === 'wait' && <small className="vz-sr">{t('lp2.vf.wait')}</small>}
              </li>
            ))}
        </ul>
        {offline && <p className="vf-off"><span>{t('lp2.vf.sample')}</span>{t('lp2.vf.off')}</p>}
        <div className={'vf-cred' + (cred && state !== 'none' ? ' show' : '')}>
          {sub && <>
            <div className="vf-ch">
              <b>{sub.displayName}</b>
              <span className={'vf-seal' + (state === 'ok' ? ' on' : state === 'bad' ? ' off' : '')}><Seal size={34} /><em>{state === 'bad' ? t('lp2.vf.fail') : t('lp2.vf.ok')}</em></span>
            </div>
            <ul className="vf-sk">
              {skills.slice(0, 4).map((s, i) => (
                <li key={s.skill_id}><span>{t.p(s.skill)}</span>
                  <span className="vf-seg" aria-hidden="true">{[1, 2, 3, 4].map(n => <i key={n} className={n <= s.level ? 'f' : ''} />)}</span>
                  <b key={(i === 0 && flip ? 'x' : '') + s.level} className={i === 0 && flip ? 'flip' : ''}>L{s.level}</b></li>
              ))}
            </ul>
            <div className="vf-cf">
              <span>{t('lp2.vf.signed', { d: t.date(cred.validFrom) })}{skills.length > 4 ? ' · ' + t('lp2.vf.more', { n: skills.length - 4 }) : ''}</span>
              <Link href={`/verify?code=${code.replace(/\D/g, '')}`}>{t('lp2.vf.open')} <span aria-hidden="true">{'\u2192'}</span></Link>
            </div>
          </>}
        </div>
      </div>
    </section>
  )
}
