'use client'
// Resume and projects: upload (PDF, Word, photo, text), review what was read, then each claim is checked against proof
// on "Your resume, verified" (/l/resume/verified). Verify GitHub projects, defend them.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { api, getMeta } from '@/lib/api'
import { rv } from '@/lib/api_resume'
import ResumeReview from '@/components/resume/ResumeReview'
import { useAuth } from '@/lib/auth'
import { useT } from '@/lib/i18n'
import { Empty, Icon, LevelDots, Sheet, SkelCard, useUI } from '@/components/ui'

const toB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f) })
const BAND = { verified: 'ok', needs_defense: 'ac', unverified: 'bad' }
const STATUS = { proven: 'ok', below_claim: 'ac', unproven: '' }
const bandLabel = (t, b) => (b && t.has('resume.band.' + b) ? t('resume.band.' + b) : b)

export default function Resume() {
  const { user } = useAuth()
  const { toast } = useUI()
  const t = useT()
  const lid = user.learner_id
  const [data, setData] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [certs] = useState([]), [paste, setPaste] = useState(false), [text, setText] = useState(''), [url, setUrl] = useState(''), [defend, setDefend] = useState(null)
  const [review, setReview] = useState(null), [meta, setMeta] = useState(null)
  const router = useRouter()
  const load = () => api.claims(lid).then(setData).catch(e => setErr(e.message))
  useEffect(() => { load(); getMeta().then(setMeta).catch(() => {}) }, [])

  // step 1: read the file (nothing saved), step 2: the learner reviews, step 3: save and verify
  async function upload(file) {
    setBusy(true); setErr('')
    try {
      if (file.size > 6e6) throw new Error(t('rv.tooBig'))
      const plain = /^text\//.test(file.type) || /\.txt$/i.test(file.name)
      setReview(await rv.parse(lid, plain ? { text: await file.text() } : { file_b64: await toB64(file), filename: file.name, mime: file.type }))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function sendText() {
    setBusy(true); setErr('')
    try { setReview(await rv.parse(lid, { text })); setPaste(false) }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function confirm(parsed, claims) {
    setBusy(true); setErr('')
    try {
      const r = await rv.confirm(lid, { text: review.text || '', parsed, claims })
      toast(t('rv.saved', { n: r.claims.length }))
      router.push('/l/resume/verified')
    } catch (e) { setErr(e.message); setBusy(false) }
  }
  async function addDoc(file) {
    setBusy(true); setErr('')
    try {
      if (file.size > 4e6) throw new Error(t('resume.tooBig4'))
      const r = await api.addProof(lid, { file_b64: await toB64(file), mime: file.type || 'application/pdf', filename: file.name })
      toast(t('resume.checked', { b: bandLabel(t, r.report.band) })); await load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function addRepo() {
    setBusy(true); setErr('')
    try { await api.addProject(lid, { url }); setUrl(''); await load() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  if (review) return <>{err && <div className="banner bad"><Icon n="alert" /> {err}</div>}
    <ResumeReview parsed={review} meta={meta} busy={busy} onSave={confirm} onCancel={() => { setReview(null); setErr('') }} /></>
  if (!data) return err ? <Empty title={t('resume.loadErr')} body={err} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} /> : <><SkelCard /><SkelCard /></>
  const st = data.status || []
  return (
    <>
      <h1>{t('resume.title')}</h1>
      <p className="lede" style={{ marginTop: -6 }}>{t('resume.lede')}</p>

      <div className="split">
      <aside className="split-side stick">
      <div className="card hot">
        <h3>{data.resume ? t('resume.update') : t('resume.add')}</h3>
        <p className="muted" style={{ margin: '0 0 10px' }}>{t('rv.addSub')}</p>
        <div className="row">
          <label className="btn" style={{ cursor: busy ? 'wait' : 'pointer' }}>
            <Icon n="download" size={18} /> {busy ? t('resume.reading') : t('rv.uploadAny')}
            <input type="file" accept=".pdf,.docx,.txt,.jpg,.jpeg,.png,.webp,application/pdf,text/plain,image/*,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden disabled={busy} onChange={e => e.target.files[0] && upload(e.target.files[0])} />
          </label>
          <button className="btn ghost" onClick={() => setPaste(!paste)}>{t('resume.pasteInstead')}</button>
        </div>
        {paste && <><textarea style={{ marginTop: 10 }} value={text} onChange={e => setText(e.target.value)} placeholder={t('resume.pastePh')} />
          <button className="btn block" disabled={busy || text.trim().length < 30} onClick={sendText}>{t('resume.checkMine')}</button></>}
        {err && <p className="bad-t" style={{ marginBottom: 0 }}>{err}</p>}
        {data.resume && <Link className="btn block" style={{ marginTop: 10 }} href="/l/resume/verified"><Icon n="shield" size={18} /> {t('rv.seeVerified')}</Link>}
        {certs.length > 0 && <div className="note" style={{ marginTop: 10 }}>
          <b>{t('resume.certsHead')}</b> {certs.join('; ')}. {t('resume.certsBody')}</div>}
      </div>

      <div className="sec"><h3>{t('resume.projHead')}</h3></div>
      <div className="card">
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input style={{ margin: 0 }} value={url} onChange={e => setUrl(e.target.value)} placeholder={t('resume.urlPh')} />
          <button className="btn" disabled={busy || url.length < 5} onClick={addRepo}>{t('check')}</button>
        </div>
        <label className="btn ghost block" style={{ marginTop: 10, cursor: busy ? 'wait' : 'pointer' }}>
          <Icon n="download" size={18} /> {t('resume.uploadDoc')}
          <input type="file" accept=".pdf,image/*" hidden disabled={busy} onChange={e => e.target.files[0] && addDoc(e.target.files[0])} />
        </label>
        <details className="note" style={{ margin: '10px 0 0' }}><summary>{t('resume.how')}</summary>
          <p><b>{t('resume.howGh')}</b> {t('resume.howGhB')}</p>
          <p><b>{t('resume.howLinks')}</b> {t('resume.howLinksB')}</p>
          <p><b>{t('resume.howDocs')}</b> {t('resume.howDocsB')}</p>
          <p><b>{t('resume.howDefend')}</b> {t('resume.howDefendB')}</p>
        </details>
      </div>
      </aside>
      <div className="split-main">
      {st.length > 0 && <>
        <div className="sec"><h3>{t('resume.claims')}</h3><span className="muted">{t('resume.provenOf', { a: st.filter(c => c.status === 'proven').length, b: st.length })}</span></div>
        <div className="card" style={{ padding: '4px 16px' }}>
          {st.map(c => (
            <div key={c.skill_id} className="claim">
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{c.skill}</b> <span className={'tag ' + STATUS[c.status]}>{t('resume.st.' + c.status)}</span>
                <div className="meta" title={c.line}>"{c.line.slice(0, 90)}"</div>
                <div className="muted" style={{ fontSize: 13 }}>{t('resume.claimedLine', { c: c.claimed_level, p: c.proven_level ?? t('resume.none') })}</div>
              </div>
              {c.status !== 'proven' && <Link className="btn sm" href={`/l/resume/check?skill=${c.skill_id}`}>{t('resume.proveIt')}</Link>}
            </div>
          ))}
        </div>
      </>}

      {data.projects.length === 0 && <Empty title={t('resume.noProj.t')} body={t('resume.noProj.b')} />}
      {data.projects.map(p => <Project key={p.id} p={p} onDefend={() => setDefend(p)} />)}
      </div>
      </div>

      <Defense p={defend} onClose={() => setDefend(null)} onDone={() => { setDefend(null); load() }} />
    </>
  )
}

function Project({ p, onDefend }) {
  const t = useT()
  const r = p.report || {}
  const b = [BAND[r.band] || '', bandLabel(t, r.band)]
  const d = p.defense
  return (
    <div className="card">
      <div className="spread">
        <div style={{ minWidth: 0 }}><b style={{ fontFamily: 'var(--serif)', fontSize: 19 }}>{p.repo}</b>
          <div className="meta">{t.p(r.kind || 'GitHub repository')}{p.source === 'github' ? `, ${p.name}` : ''}</div></div>
        <div style={{ textAlign: 'right' }}><div className="big2">{r.score ?? 0}</div><span className={'tag ' + b[0]}>{b[1]}</span></div>
      </div>
      {r.description && <p className="muted" style={{ margin: '6px 0' }}>{r.description}</p>}
      <div style={{ marginTop: 6 }}>
        {(r.checks || []).map(c => (
          <div key={c.name} className={'check ' + (c.ok ? 'ok' : c.ok === null ? '' : 'bad')}>
            <span className="dot"><Icon n={c.ok ? 'tick' : c.ok === null ? 'help' : 'x'} size={14} /></span>
            <div style={{ flex: 1 }}><b style={{ fontWeight: 600 }}>{t.p(c.name)}</b> <span className="tag" style={{ fontSize: 11 }}>{t.p(c.by || 'GitHub')}</span><div className="muted">{t.p(c.detail)}</div></div>
          </div>))}
      </div>
      {d?.score != null
        ? <div className={'banner ' + (p.status === 'defended' ? 'ok' : 'bad')} style={{ marginTop: 10, fontSize: 17 }}>
            <Icon n={p.status === 'defended' ? 'check' : 'alert'} /> {p.status === 'defended' ? t('resume.defended', { s: d.score }) : t('resume.defenseLow', { s: d.score })}</div>
        : null}
      {r.exists !== false && <button className={'btn block ' + (d?.score != null ? 'ghost' : '')} style={{ marginTop: 10 }} onClick={onDefend}>
        <Icon n="mic" size={18} /> {d?.score != null ? t('resume.defendAgain') : t('resume.defendIt')}</button>}
    </div>
  )
}

function Defense({ p, onClose, onDone }) {
  const t = useT()
  const [qs, setQs] = useState(null), [ans, setAns] = useState([]), [i, setI] = useState(0), [res, setRes] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!p) return
    setQs(null); setRes(null); setI(0); setErr('')
    api.defenseStart(p.id).then(r => { setQs(r.questions); setAns(r.questions.map(() => '')) }).catch(e => setErr(e.message))
  }, [p?.id])
  async function submit() {
    setBusy(true)
    try { setRes(await api.defenseAnswer(p.id, ans)) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={!!p} onClose={res ? onDone : onClose} title={t('resume.sheet')}>
      <h2 style={{ marginTop: 0 }}>{t('resume.defendX', { name: p?.repo })}</h2>
      {err && <p className="bad-t">{err}</p>}
      {!qs && !err && <><div className="skel" style={{ height: 22, width: '70%' }} /><div className="skel" style={{ height: 120, marginTop: 12 }} /><p className="muted">{t('resume.writingQs')}</p></>}
      {qs && !res && <>
        <p className="guide-n">{t('resume.qOf', { i: i + 1, n: qs.length })}{qs[i].file ? t('resume.aboutFile', { file: qs[i].file }) : ''}</p>
        <p style={{ fontSize: 18, fontWeight: 600, margin: '4px 0 10px' }}>{qs[i].q}</p>
        <textarea value={ans[i]} onPaste={e => e.preventDefault()} onChange={e => setAns(ans.map((a, k) => k === i ? e.target.value : a))}
          placeholder={t('resume.ansPh')} />
        <div className="sheet-actions">
          {i > 0 && <button className="btn ghost" onClick={() => setI(i - 1)}>{t('back')}</button>}
          {i < qs.length - 1 ? <button className="btn" disabled={!ans[i].trim()} onClick={() => setI(i + 1)}>{t('next')}</button>
            : <button className="btn" disabled={busy || ans.some(a => !a.trim())} onClick={submit}>{busy ? t('resume.checking') : t('resume.submitAns')}</button>}
        </div>
      </>}
      {res && <>
        <div className={'banner ' + (res.status === 'defended' ? 'ok' : 'bad')}><Icon n={res.status === 'defended' ? 'check' : 'alert'} /> {t('resume.scoreOf', { s: res.score })}</div>
        {res.grades.map((g, k) => <div key={k} className="block"><b>{t('resume.qScore', { k: k + 1, s: g.score })}</b><div className="muted">{g.reason}</div></div>)}
        <div className="sheet-actions"><button className="btn" onClick={onDone}>{t('done')}</button></div>
      </>}
    </Sheet>
  )
}
