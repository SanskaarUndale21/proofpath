'use client'
// Visual playground: learn by watching and poking, not by reading MCQs.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { Icon, Sheet, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'

const LABS = [
  ['loop_sum', 'Loops, step by step', 'S01'], ['odd_sum', 'Conditions inside loops', 'S01'],
  ['find_max', 'Finding the biggest', 'S06'], ['count_words', 'Dictionaries', 'S06'],
  ['index', 'Why indexes make SQL fast', 'S05'], ['dns', 'What happens when you open a site', 'S20'],
  ['git', 'Git branches, visually', 'S04'],
]

export default function Learn() {
  const t = useT()
  const q = useSearchParams()
  const [lab, setLab] = useState(q.get('lab') || 'loop_sum')
  const skill = q.get('skill')
  const { user } = useAuth()
  const { toast } = useUI()
  const [offer, setOffer] = useState(false)
  async function finish() {
    await api.progress(user.learner_id, { kind: 'lab', ref: lab, skill_id: skill, minutes: 10 })
    toast('Lab marked done'); setOffer(true)
  }
  return (
    <>
      <div className="closebar"><Link href={skill ? `/l/path?skill=${skill}` : '/l'} aria-label="Close"><Icon n="x" /></Link><span className="kicker">The playground</span></div>
      <h1>See it run. Change it. Watch what moves.</h1>
      <p className="muted">Each lab is tiny and works on slow data. Drag the sliders and step through the code line by line.</p>
      <div style={{ margin: '10px 0' }}>
        {LABS.map(([id, name, s]) => <button key={id} className={'chip' + (lab === id ? ' on' : '')} onClick={() => setLab(id)}>{name}</button>)}
      </div>
      <div className="card hot">
        {['loop_sum', 'odd_sum', 'find_max', 'count_words'].includes(lab) && <Tracer id={lab} key={lab} />}
        {lab === 'index' && <IndexRace />}
        {lab === 'dns' && <DnsTrip />}
        {lab === 'git' && <GitGraph />}
      </div>
      <button className="btn block" style={{ minHeight: 52 }} onClick={finish}><Icon n="check" size={20} /> I finished this lab</button>
      <Sheet open={offer} onClose={() => setOffer(false)} title="Prove it now?">
        <h2 style={{ marginTop: 0 }}>Prove it now?</h2>
        <p className="muted">A 3 minute check can raise your level while it is fresh.</p>
        <div className="sheet-actions">
          <Link className="btn" href={`/l/challenge?skill=${skill || ({ loop_sum: 'S01', odd_sum: 'S01', find_max: 'S06', count_words: 'S06', index: 'S05', dns: 'S20', git: 'S04' })[lab]}`}><Icon n="bolt" size={18} /> Prove it now</Link>
          <Link className="btn ghost" href="/l">Later</Link>
        </div>
      </Sheet>
    </>
  )
}

function Tracer({ id }) {
  const [params, setParams] = useState({}), [tr, setTr] = useState(null), [i, setI] = useState(0), [play, setPlay] = useState(false)
  const [guess, setGuess] = useState(''), [checked, setChecked] = useState(null)
  useEffect(() => { api.trace(id, params).then(r => { setTr(r); setI(0); setChecked(null); setGuess('') }) }, [id, JSON.stringify(params)])
  useEffect(() => {
    if (!play || !tr) return
    if (i >= tr.steps.length - 1) { setPlay(false); return }
    const h = setTimeout(() => setI(i + 1), 650); return () => clearTimeout(h)
  }, [play, i, tr])
  if (!tr) return <p className="muted">Loading...</p>
  const st = tr.steps[i], lines = tr.code.split('\n'), last = tr.steps[tr.steps.length - 1]
  const prev = i > 0 ? tr.steps[i - 1].vars : {}
  return (
    <>
      <h2 style={{ marginTop: 0 }}>{tr.title}</h2>
      {Object.entries(tr.params).map(([k, p]) => (
        <div key={k} className="row"><label style={{ width: 24, fontFamily: 'var(--mono)' }}>{k}</label>
          <input type="range" min={p.min} max={p.max} value={params[k] ?? p.value} onChange={e => setParams({ ...params, [k]: +e.target.value })} style={{ flex: 1, margin: 0 }} />
          <b style={{ width: 28, fontFamily: 'var(--mono)' }}>{params[k] ?? p.value}</b></div>
      ))}
      <div className="grid2">
        <div className="code" style={{ padding: 6 }}>
          {lines.map((l, n) => <div key={n} className={'codeline' + (st.line === n + 1 ? ' cur' : '')}><span className="n">{n + 1}</span><span>{l}</span></div>)}
        </div>
        <div>
          <div className="kicker">Memory</div>
          <table><tbody>
            {Object.entries(st.vars).map(([k, v]) => <tr key={k}><td style={{ fontFamily: 'var(--mono)' }}>{k}</td>
              <td style={{ fontFamily: 'var(--mono)', color: prev[k] !== v ? 'var(--ac)' : undefined, transition: 'color .3s' }}>{v}</td></tr>)}
          </tbody></table>
          <div className="kicker" style={{ marginTop: 10 }}>Output</div>
          <pre style={{ minHeight: 40 }}>{st.out.join('\n')}</pre>
        </div>
      </div>
      <input type="range" min="0" max={tr.steps.length - 1} value={i} onChange={e => { setPlay(false); setI(+e.target.value) }} />
      <div className="row">
        <button className="btn ghost sm" onClick={() => setI(Math.max(0, i - 1))}>Back</button>
        <button className="btn sm" onClick={() => { if (i >= tr.steps.length - 1) setI(0); setPlay(!play) }}><Icon n={play ? 'x' : 'play'} size={16} /> {play ? 'Pause' : 'Run'}</button>
        <button className="btn ghost sm" onClick={() => setI(Math.min(tr.steps.length - 1, i + 1))}>Step</button>
        <span className="note">step {i + 1} / {tr.steps.length}</span>
      </div>
      <hr />
      <div className="kicker">Try it: predict before you run</div>
      <div className="row"><input value={guess} onChange={e => setGuess(e.target.value)} placeholder="What will it print?" style={{ flex: 1, margin: 0 }} />
        <button className="btn sm" onClick={() => { setChecked(guess.trim() === last.out.join('\n').trim()); setI(tr.steps.length - 1) }}>check</button></div>
      {checked !== null && <p className={checked ? 'ok-t' : 'bad-t'}>{checked ? 'Exactly right.' : `It prints ${last.out.join(' ')}. Step back through to see why.`}</p>}
    </>
  )
}

function IndexRace() {
  const N = 64
  const [target, setTarget] = useState(41), [scan, setScan] = useState(-1), [bin, setBin] = useState([]), [run, setRun] = useState(false)
  const timer = useRef()
  function go() {
    clearInterval(timer.current); setRun(true)
    let s = 0, lo = 0, hi = N - 1; const path = []; setScan(0); setBin([])
    timer.current = setInterval(() => {
      if (s <= target) setScan(s++)
      if (lo <= hi) { const mid = (lo + hi) >> 1; path.push(mid); setBin([...path]); if (mid === target) lo = hi + 1; else if (mid < target) lo = mid + 1; else hi = mid - 1 }
      if (s > target && lo > hi) { clearInterval(timer.current); setRun(false) }
    }, 120)
  }
  useEffect(() => () => clearInterval(timer.current), [])
  const Row = ({ hit, label, steps }) => (
    <><div className="spread"><b>{label}</b><span className="tag ac">{steps} looks</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(32, 1fr)', gap: 2, margin: '6px 0 14px' }}>
        {Array.from({ length: N }, (_, k) => <div key={k} style={{ height: 14, borderRadius: 3, background: k === target && hit(k) ? 'var(--ok)' : hit(k) ? 'var(--ac)' : 'var(--s2)', transition: 'background .2s' }} />)}
      </div></>)
  return (
    <>
      <h2 style={{ marginTop: 0 }}>Finding customer #{target + 1} of {N}</h2>
      <p className="muted">Without an index the database checks rows one by one. With an index it jumps to the middle, throws away half, and repeats.</p>
      <input type="range" min="0" max={N - 1} value={target} onChange={e => setTarget(+e.target.value)} />
      <Row label="No index: full scan" hit={k => k <= scan} steps={Math.max(0, scan + 1)} />
      <Row label="With index: halve each time" hit={k => bin.includes(k)} steps={bin.length} />
      <button className="btn sm" disabled={run} onClick={go}><Icon n="play" size={16} /> Race</button>
      <div className="note" style={{ marginTop: 8 }}>with 1 million rows: scan up to 1,000,000 looks, index about 20</div>
    </>
  )
}

function DnsTrip() {
  const HOPS = [['user', 'Your phone', 'asks: where is shop.in?'], ['home', 'Wi-Fi router', 'checks its cache'], ['search', 'DNS resolver', 'asks the root servers'],
    ['path', '.in servers', 'point to shop.in\'s name server'], ['book', 'Name server', 'answers: 103.21.4.8'], ['screen', 'Web server', 'sends the page back']]
  const [k, setK] = useState(0)
  return (
    <>
      <h2 style={{ marginTop: 0 }}>Typing shop.in and pressing enter</h2>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '10px 0' }}>
        {HOPS.map(([e, n, d], i) => (
          <div key={n} onClick={() => setK(i)} style={{ minWidth: 110, textAlign: 'center', padding: 10, borderRadius: 12, cursor: 'pointer', border: '1px solid ' + (i === k ? 'var(--ac)' : 'var(--line)'), background: i <= k ? 'var(--acbg)' : 'var(--s2)', transition: 'all .3s' }}>
            <div style={{ color: 'var(--ac)', display: 'grid', placeItems: 'center', marginBottom: 4 }}><Icon n={e} size={26} /></div><b style={{ fontSize: 13 }}>{n}</b></div>
        ))}
      </div>
      <div className="caption">{HOPS[k][2]}</div>
      <div className="row"><button className="btn ghost sm" onClick={() => setK(Math.max(0, k - 1))}><Icon n="back" size={16} /></button>
        <button className="btn sm" onClick={() => setK((k + 1) % HOPS.length)}>Next hop</button></div>
      <div className="note" style={{ marginTop: 8 }}>IT support tip: if steps 1 to 4 fail, the site "doesn't open" even though the internet works</div>
    </>
  )
}

function GitGraph() {
  const [commits, setCommits] = useState([{ id: 'a1', br: 'main', msg: 'first page' }])
  const [branch, setBranch] = useState('main'), [branches, setBranches] = useState(['main'])
  const add = () => setCommits([...commits, { id: Math.random().toString(16).slice(2, 6), br: branch, msg: branch === 'main' ? 'fix on main' : 'work on ' + branch }])
  const newBranch = () => { const b = 'feature' + branches.length; setBranches([...branches, b]); setBranch(b) }
  const merge = () => { if (branch === 'main') return; setCommits([...commits, { id: Math.random().toString(16).slice(2, 6), br: 'main', msg: 'merge ' + branch, merge: branch }]); setBranch('main') }
  const lane = b => branches.indexOf(b)
  return (
    <>
      <h2 style={{ marginTop: 0 }}>Branches are parallel timelines</h2>
      <svg viewBox={`0 0 ${Math.max(300, commits.length * 56 + 40)} ${branches.length * 44 + 20}`} className="graph">
        {branches.map((b, i) => <text key={b} x="4" y={i * 44 + 30} fontSize="10" style={{ fill: 'var(--dim)' }}>{b}</text>)}
        {commits.map((c, i) => {
          const x = 70 + i * 56, y = lane(c.br) * 44 + 26
          const p = commits.slice(0, i).reverse().find(d => d.br === c.br) || commits[i - 1]
          const pi = commits.indexOf(p)
          const m = c.merge && commits.slice(0, i).reverse().find(d => d.br === c.merge)
          return <g key={c.id}>
            {p && <line x1={70 + pi * 56} y1={lane(p.br) * 44 + 26} x2={x} y2={y} style={{ stroke: 'var(--line2)' }} strokeWidth="2" />}
            {m && <line x1={70 + commits.indexOf(m) * 56} y1={lane(m.br) * 44 + 26} x2={x} y2={y} style={{ stroke: 'var(--ac)' }} strokeWidth="2" strokeDasharray="4 3" />}
            <circle cx={x} cy={y} r="9" fill={c.br === 'main' ? 'var(--ac)' : 'var(--info)'} />
          </g>
        })}
      </svg>
      <div className="row">
        <span className="tag ac">on: {branch}</span>
        <button className="btn sm" onClick={add}>git commit</button>
        <button className="btn ghost sm" onClick={newBranch}>git switch -c</button>
        <button className="btn ghost sm" disabled={branch === 'main'} onClick={merge}>git merge into main</button>
      </div>
      <div className="note" style={{ marginTop: 8 }}>{commits[commits.length - 1].msg}</div>
    </>
  )
}
