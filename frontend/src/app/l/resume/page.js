'use client'
// Resume and projects: upload, see each claim checked against proof, verify GitHub projects, defend them.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, LevelDots, Sheet, SkelCard, useUI } from '@/components/ui'

const toB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f) })
const BAND = { verified: ['ok', 'Verified'], needs_defense: ['ac', 'Needs defense'], unverified: ['bad', 'Not verified'] }
const STATUS = { proven: ['ok', 'Proven'], below_claim: ['ac', 'Below your claim'], unproven: ['', 'Not proven yet'] }

export default function Resume() {
  const { user } = useAuth()
  const { toast } = useUI()
  const lid = user.learner_id
  const [data, setData] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [certs, setCerts] = useState([]), [paste, setPaste] = useState(false), [text, setText] = useState(''), [url, setUrl] = useState(''), [defend, setDefend] = useState(null)
  const load = () => api.claims(lid).then(setData).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])

  async function upload(file) {
    setBusy(true); setErr('')
    try {
      if (file.size > 3e6) throw new Error('That file is over 3 MB. Export a smaller PDF or paste the text.')
      const r = await api.resume(lid, file.type === 'application/pdf' || file.name.endsWith('.pdf') ? { pdf_b64: await toB64(file) } : { text: await file.text() })
      toast(`Found ${r.claims.length} skills and ${r.projects.length} projects`); setCerts(r.certificates_claimed || []); await load()
      if (r.errors?.length) setErr(r.errors.join(' '))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function sendText() {
    setBusy(true); setErr('')
    try { const r = await api.resume(lid, { text }); toast(`Found ${r.claims.length} skills`); setCerts(r.certificates_claimed || []); setPaste(false); await load() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function addDoc(file) {
    setBusy(true); setErr('')
    try {
      if (file.size > 4e6) throw new Error('That file is over 4 MB. Upload a smaller PDF or photo.')
      const r = await api.addProof(lid, { file_b64: await toB64(file), mime: file.type || 'application/pdf', filename: file.name })
      toast(`Checked: ${BAND[r.report.band]?.[1] || r.report.band}`); await load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function addRepo() {
    setBusy(true); setErr('')
    try { await api.addProject(lid, { url }); setUrl(''); await load() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  if (!data) return err ? <Empty title="Could not load" body={err} action={<button className="btn" onClick={load}>Retry</button>} /> : <><SkelCard /><SkelCard /></>
  const st = data.status || []
  return (
    <>
      <h1>Back up your resume</h1>
      <p className="lede" style={{ marginTop: -6 }}>Employers stop trusting resumes because anyone can write anything. Here every line gets checked, and you prove the ones that matter.</p>

      <div className="card hot">
        <h3>{data.resume ? 'Update your resume' : 'Add your resume'}</h3>
        <p className="muted" style={{ margin: '0 0 10px' }}>PDF or text. We read the skills and GitHub links. Nothing is shared without you.</p>
        <div className="row">
          <label className="btn" style={{ cursor: busy ? 'wait' : 'pointer' }}>
            <Icon n="download" size={18} /> {busy ? 'Reading' : 'Upload PDF'}
            <input type="file" accept=".pdf,.txt,application/pdf,text/plain" hidden disabled={busy} onChange={e => e.target.files[0] && upload(e.target.files[0])} />
          </label>
          <button className="btn ghost" onClick={() => setPaste(!paste)}>Paste text instead</button>
        </div>
        {paste && <><textarea style={{ marginTop: 10 }} value={text} onChange={e => setText(e.target.value)} placeholder="Paste your resume here" />
          <button className="btn block" disabled={busy || text.trim().length < 30} onClick={sendText}>Check my resume</button></>}
        {err && <p className="bad-t" style={{ marginBottom: 0 }}>{err}</p>}
        {certs.length > 0 && <div className="note" style={{ marginTop: 10 }}>
          <b>Certificates written in your resume without proof:</b> {certs.join('; ')}. A line of text cannot be checked.
          Paste the issuer's verify link (Coursera, NPTEL, Credly and so on) below, or upload the certificate file, and we check it with the issuer.</div>}
      </div>

      {st.length > 0 && <>
        <div className="sec"><h3>Your claims</h3><span className="muted">{st.filter(c => c.status === 'proven').length} of {st.length} proven</span></div>
        <div className="card" style={{ padding: '4px 16px' }}>
          {st.map(c => (
            <div key={c.skill_id} className="claim">
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{c.skill}</b> <span className={'tag ' + STATUS[c.status][0]}>{STATUS[c.status][1]}</span>
                <div className="meta" title={c.line}>"{c.line.slice(0, 90)}"</div>
                <div className="muted" style={{ fontSize: 13 }}>Claimed level {c.claimed_level}, proven {c.proven_level ?? 'none'}</div>
              </div>
              {c.status !== 'proven' && <Link className="btn sm" href={`/l/challenge?skill=${c.skill_id}`}>Prove it</Link>}
            </div>
          ))}
        </div>
      </>}

      <div className="sec"><h3>Projects and proof</h3></div>
      <div className="card">
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input style={{ margin: 0 }} value={url} onChange={e => setUrl(e.target.value)} placeholder="GitHub, Kaggle, live site, Behance, Play Store link" />
          <button className="btn" disabled={busy || url.length < 5} onClick={addRepo}>Check</button>
        </div>
        <label className="btn ghost block" style={{ marginTop: 10, cursor: busy ? 'wait' : 'pointer' }}>
          <Icon n="download" size={18} /> Upload a certificate, internship letter or report
          <input type="file" accept=".pdf,image/*" hidden disabled={busy} onChange={e => e.target.files[0] && addDoc(e.target.files[0])} />
        </label>
        <details className="note" style={{ margin: '10px 0 0' }}><summary>How we verify</summary>
          <p><b>GitHub:</b> who owns it, share of commits by you, how many days it was built over, README, live demo, and whether it is a common tutorial copy. Read through GitHub's public API.</p>
          <p><b>Other links:</b> we open the page, check it is live, has real content and is not behind a login, then an AI model reads it to judge whether it shows hands-on work and names you. AI notes never decide alone.</p>
          <p><b>Documents:</b> AI reads the name, issuer, date and certificate id, we open the issuer's verify link if there is one, look for signs of editing, and check no other account uploaded the same file.</p>
          <p><b>Then you defend it:</b> three questions written from the work itself. A passed defense turns it into evidence recruiters can trust.</p>
        </details>
      </div>
      {data.projects.length === 0 && <Empty title="No projects yet" body="Add a GitHub link above, or include it in your resume." />}
      {data.projects.map(p => <Project key={p.id} p={p} onDefend={() => setDefend(p)} />)}

      <Defense p={defend} onClose={() => setDefend(null)} onDone={() => { setDefend(null); load() }} />
    </>
  )
}

function Project({ p, onDefend }) {
  const r = p.report || {}
  const b = BAND[r.band] || ['', r.band]
  const d = p.defense
  return (
    <div className="card">
      <div className="spread">
        <div style={{ minWidth: 0 }}><b style={{ fontFamily: 'var(--serif)', fontSize: 19 }}>{p.repo}</b>
          <div className="meta">{r.kind || 'GitHub repository'}{p.source === 'github' ? `, ${p.name}` : ''}</div></div>
        <div style={{ textAlign: 'right' }}><div className="big2">{r.score ?? 0}</div><span className={'tag ' + b[0]}>{b[1]}</span></div>
      </div>
      {r.description && <p className="muted" style={{ margin: '6px 0' }}>{r.description}</p>}
      <div style={{ marginTop: 6 }}>
        {(r.checks || []).map(c => (
          <div key={c.name} className={'check ' + (c.ok ? 'ok' : c.ok === null ? '' : 'bad')}>
            <span className="dot"><Icon n={c.ok ? 'tick' : c.ok === null ? 'help' : 'x'} size={14} /></span>
            <div style={{ flex: 1 }}><b style={{ fontWeight: 600 }}>{c.name}</b> <span className="tag" style={{ fontSize: 11 }}>{c.by || 'GitHub'}</span><div className="muted">{c.detail}</div></div>
          </div>))}
      </div>
      {d?.score != null
        ? <div className={'banner ' + (p.status === 'defended' ? 'ok' : 'bad')} style={{ marginTop: 10, fontSize: 17 }}>
            <Icon n={p.status === 'defended' ? 'check' : 'alert'} /> {p.status === 'defended' ? `Defended, ${d.score} of 4. Added as evidence.` : `Defense ${d.score} of 4. Try again with more detail.`}</div>
        : null}
      {r.exists !== false && <button className={'btn block ' + (d?.score != null ? 'ghost' : '')} style={{ marginTop: 10 }} onClick={onDefend}>
        <Icon n="mic" size={18} /> {d?.score != null ? 'Defend again' : 'Defend it, 3 questions'}</button>}
    </div>
  )
}

function Defense({ p, onClose, onDone }) {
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
    <Sheet open={!!p} onClose={res ? onDone : onClose} title="Project defense">
      <h2 style={{ marginTop: 0 }}>Defend {p?.repo}</h2>
      {err && <p className="bad-t">{err}</p>}
      {!qs && !err && <><div className="skel" style={{ height: 22, width: '70%' }} /><div className="skel" style={{ height: 120, marginTop: 12 }} /><p className="muted">Reading your code to write questions only the author would know.</p></>}
      {qs && !res && <>
        <p className="guide-n">Question {i + 1} of {qs.length}{qs[i].file ? `, about ${qs[i].file}` : ''}</p>
        <p style={{ fontSize: 18, fontWeight: 600, margin: '4px 0 10px' }}>{qs[i].q}</p>
        <textarea value={ans[i]} onPaste={e => e.preventDefault()} onChange={e => setAns(ans.map((a, k) => k === i ? e.target.value : a))}
          placeholder="Explain in your own words, any language. Pasting is off." />
        <div className="sheet-actions">
          {i > 0 && <button className="btn ghost" onClick={() => setI(i - 1)}>Back</button>}
          {i < qs.length - 1 ? <button className="btn" disabled={!ans[i].trim()} onClick={() => setI(i + 1)}>Next</button>
            : <button className="btn" disabled={busy || ans.some(a => !a.trim())} onClick={submit}>{busy ? 'Checking' : 'Submit answers'}</button>}
        </div>
      </>}
      {res && <>
        <div className={'banner ' + (res.status === 'defended' ? 'ok' : 'bad')}><Icon n={res.status === 'defended' ? 'check' : 'alert'} /> {res.score} of 4</div>
        {res.grades.map((g, k) => <div key={k} className="block"><b>Question {k + 1}: {g.score}/4</b><div className="muted">{g.reason}</div></div>)}
        <div className="sheet-actions"><button className="btn" onClick={onDone}>Done</button></div>
      </>}
    </Sheet>
  )
}
