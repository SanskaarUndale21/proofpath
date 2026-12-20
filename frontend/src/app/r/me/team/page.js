'use client'
// Team (package D): members, roles, open work per person, add a member by handle (mock invite), what each role can do.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, SkelCard, useUI } from '@/components/ui'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import { team } from '@/lib/api_team'
import '@/components/recruit/team/team.css'

export default function TeamPage() {
  const t = useT(), { toast } = useUI()
  const { data: d, err, loading, reload, setData } = useLoad(() => team.summary(), [])
  const [h, setH] = useState(''), [role, setRole] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  if (err && !d) return <div className="rx-wide"><PageHead title={t('rt.team.title')} /><ErrorState err={err} onRetry={reload} /></div>
  if (loading && !d) return <div className="rx-wide"><PageHead title={t('rt.team.title')} /><SkelCard /><SkelCard /></div>
  const r0 = role || d.roles[d.roles.length - 1]
  async function add(e) {
    e.preventDefault(); setBusy(true); setMsg('')
    try { await team.add(h.trim(), r0); toast(t('rt.team.added', { h: h.trim() })); setH(''); reload() } catch (e2) { setMsg(t.p(e2.message)) } finally { setBusy(false) }
  }
  async function change(m, v) {
    try { await team.role(m.user_id, v); setData(x => ({ ...x, items: x.items.map(y => y.user_id === m.user_id ? { ...y, team_role: v } : y) })); toast(t('rt.team.changed')) }
    catch (e2) { toast(t.p(e2.message)) }
  }
  return (
    <div className="rx-wide">
      <PageHead kicker={d.org.name} title={t('rt.team.title')} sub={t('rt.team.sub', { n: d.items.length })} />
      <div className="pt-members" role="table" aria-label={t('rt.team.title')}>
        <div className="pt-mrow pt-mhead" role="row">
          <span /><span role="columnheader">{t('rt.team.member')}</span><span role="columnheader">{t('rt.team.role')}</span>
          <span role="columnheader" style={{ textAlign: 'center' }}>{t('rt.team.oweH')}</span>
          <span role="columnheader" style={{ textAlign: 'center' }}>{t('rt.team.subH')}</span>
          <span role="columnheader" style={{ textAlign: 'center' }}>{t('rt.team.comH')}</span>
        </div>
        {d.items.map(m => (
          <div key={m.user_id} className="pt-mrow" role="row">
            <span className="pt-av" aria-hidden="true">{(m.name || '?').slice(0, 1).toUpperCase()}</span>
            <span role="cell"><b>{m.name}</b>{m.me && <small className="muted"> {t('rt.sc.you')}</small>}<br /><small className="muted">@{m.handle}</small></span>
            <span role="cell" className="pt-mrole"><i className="rk-lbl">{t('rt.team.role')} </i>
              {d.can_admin && !m.me ? (
                <select value={m.team_role} onChange={e => change(m, e.target.value)} aria-label={t('rt.team.roleOf', { n: m.name })}>
                  {d.roles.map(r => <option key={r} value={r}>{t('rt.role.' + r)}</option>)}
                </select>) : <b>{t('rt.role.' + m.team_role)}</b>}
            </span>
            <span role="cell" className="pt-mnum"><i className="rk-lbl">{t('rt.team.oweH')}</i>{t.num(m.owe)}</span>
            <span role="cell" className="pt-mnum"><i className="rk-lbl">{t('rt.team.subH')}</i>{t.num(m.submitted_30d)}</span>
            <span role="cell" className="pt-mnum"><i className="rk-lbl">{t('rt.team.comH')}</i>{t.num(m.comments_30d)}</span>
          </div>
        ))}
      </div>

      {d.can_admin ? (
        <section className="pt-sec" style={{ marginTop: 18 }}>
          <header><h2>{t('rt.team.addT')}</h2></header>
          <form className="pt-invite" onSubmit={add}>
            <label>{t('rt.team.handle')}<input value={h} onChange={e => setH(e.target.value)} placeholder="@handle" required minLength={2} /></label>
            <label>{t('rt.team.role')}<select value={r0} onChange={e => setRole(e.target.value)}>{d.roles.map(r => <option key={r} value={r}>{t('rt.role.' + r)}</option>)}</select></label>
            <button className="btn" disabled={busy || h.trim().length < 2}><Icon n="people" size={16} /> {t('rt.team.add')}</button>
          </form>
          {msg && <p className="note bad-t">{msg}</p>}
          <p className="note">{t('rt.team.mock')}</p>
        </section>
      ) : <p className="note" style={{ marginTop: 14 }}>{t('rt.team.onlyAdmin')}</p>}

      <section className="pt-sec">
        <header><h2>{t('rt.team.rolesT')}</h2></header>
        <div className="pt-roles">{d.roles.map(r => <div key={r}><b>{t('rt.role.' + r)}</b>{t('rt.roleB.' + r)}</div>)}</div>
      </section>
    </div>
  )
}
