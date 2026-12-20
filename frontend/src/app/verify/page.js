'use client'
// Public verify page: anyone, no login. Checks run on this device where possible, then on the server.
import { Icon } from '@/components/ui'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { checkEvidence, unpackCredential, verifyLocal } from '@/lib/verify'
import { useT } from '@/lib/i18n'
import { Lvl } from '@/components/Viz'

const sleep = ms => new Promise(r => setTimeout(r, ms))

export default function Verify() {
  const t = useT()
  const q = useSearchParams()
  const [cred, setCred] = useState(null), [checks, setChecks] = useState([]), [valid, setValid] = useState(null)
  const [code, setCode] = useState(''), [err, setErr] = useState('')
  const [text, setText] = useState(''), [chain, setChain] = useState(null), [busy, setBusy] = useState(false)

  useEffect(() => {
    (async () => {
      let c = null
      if (q.get('code')) { setCode(q.get('code')); c = await api.byCode(q.get('code')).catch(() => null) }
      if (!c && q.get('c')) c = await unpackCredential(q.get('c')).catch(() => null)
      if (!c && q.get('id')) c = await api.credential(q.get('id')).catch(() => null)
      if (c) { setCred(c); setText(JSON.stringify(c, null, 2)); run(c) }
    })()
  }, [])

  async function run(c) {
    setBusy(true); setChecks([]); setValid(null); setChain(null)
    const out = []
    const push = async x => { out.push(x); setChecks([...out]); await sleep(260) }
    const issuer = await api.issuer().catch(() => null)
    const local = await verifyLocal(c, issuer?.public_key_b64)
    await push({ k: 'local', name: 'Shape, issuer and signature (this device)', ok: local.ok !== false, detail: local.detail })
    let server = null
    try { server = await api.verify(c) } catch { await push({ k: 'server', name: 'Server', ok: null, detail: 'Offline: only on-device checks ran' }) }
    if (server) for (const x of server.checks) await push({ k: x.name, name: x.name[0].toUpperCase() + x.name.slice(1), ok: x.ok, detail: x.detail })
    try {
      const ev = await api.evidence(c.id)
      const e = await checkEvidence(c, ev)
      await push({ k: 'evLocal', name: 'Evidence (this device)', ok: e.ok, detail: e.detail })
      setChain(await api.chain(c.id))
    } catch { /* not in registry */ }
    setValid(out.every(x => x.ok !== false)); setBusy(false)
  }
  function tamper() {
    const c = JSON.parse(text)
    c.credentialSubject.skills[0].level = Math.min(4, c.credentialSubject.skills[0].level + 2)
    setText(JSON.stringify(c, null, 2)); setCred(c); run(c)
  }
  async function runCode() {
    setErr('')
    const k = code.replace(/\D/g, '')
    if (k.length !== 9) { setErr(t('verify.need9')); return }
    try { const c = await api.byCode(k); setCred(c); setText(JSON.stringify(c, null, 2)); run(c) }
    catch { setErr(t('verify.noCode')); setCred(null); setChecks([]); setValid(null) }
  }
  function runText() { try { const c = JSON.parse(text); setCred(c); run(c) } catch { setChecks([{ k: 'format', name: 'Format', ok: false, detail: 'Not valid JSON' }]); setValid(false) } }

  return (
    <div className="narrow widen">
      <div className="split">
      <div className="split-main">
      <div className="kicker">{t('verifyCred')}</div>
      <h1>{t('verify.title')}</h1>
      <p className="muted">{t('verify.lede')}</p>
      <form className="codebox" onSubmit={e => { e.preventDefault(); runCode() }}>
        <input inputMode="numeric" autoComplete="off" aria-label={t('verify.codeAria')} placeholder="123 456 789" maxLength={11}
          value={code} onChange={e => setCode(e.target.value.replace(/[^\d ]/g, ''))} />
        <button className="btn" disabled={busy}>{t('check')}</button>
      </form>
      {err && <p className="bad-t">{err}</p>}
      {valid !== null && <div className={'banner ' + (valid ? 'ok' : 'bad')}><Icon n={valid ? 'check' : 'alert'} size={24} /> {valid ? t('valid') : t('invalid')}</div>}
      {cred && <div className="card">
        <div className="spread"><h2 style={{ margin: 0 }}>{cred.credentialSubject?.displayName}</h2><span className="note">{t.date(cred.validFrom)}</span></div>
        {cred.credentialSubject?.skills?.map(s => <div key={s.skill_id} className="spread" style={{ padding: '5px 0', borderBottom: '1px solid var(--line)' }}><span>{s.skill}</span><Lvl v={s.level} /></div>)}
      </div>}
      {checks.length > 0 && <div className="card">{checks.map((x, i) => (
        <div key={i} className={'check ' + (x.ok === false ? 'bad' : 'ok')}><span className="dot"><Icon n={x.ok === false ? 'x' : x.ok === null ? 'help' : 'tick'} size={14} /></span>
          <div><b>{x.k && t.has('verify.ck.' + x.k) ? t('verify.ck.' + x.k) : x.name}</b><div className="muted">{t.p(x.detail)}</div></div></div>))}
        {busy && <div className="note">{t('verify.checking')}</div>}</div>}
      {chain?.length > 0 && <div className="card">
        <div className="kicker">{t('verify.chain')}</div>
        {chain.map((h, i) => <div key={h.id} className="spread" style={{ padding: '4px 0' }}><span className="note" style={{ whiteSpace: 'nowrap' }}>{t.date(h.at)}</span>
          <span>{t('verify.totalLevel', { n: Object.values(h.levels).reduce((a, b) => a + b, 0) })} {i > 0 && <span className="ok-t">{t('verify.linkedPrev')}</span>}</span></div>)}
      </div>}
      </div>
      <aside className="split-side stick">
      {cred && <div className="row"><button className="btn ghost" disabled={busy} onClick={tamper}>{t('verify.fake')}</button></div>}
      <details className="card" style={{ marginTop: 12 }}><summary className="muted" style={{ cursor: 'pointer' }}>{t('verify.advanced')}</summary>
        <textarea style={{ fontFamily: 'var(--mono)', fontSize: 12, minHeight: 160, marginTop: 10 }} value={text} onChange={e => setText(e.target.value)} placeholder={t('verify.rawPh')} />
        <button className="btn ghost sm" disabled={!text || busy} onClick={runText}>{t('check')}</button></details>
      </aside>
      </div>
    </div>
  )
}
