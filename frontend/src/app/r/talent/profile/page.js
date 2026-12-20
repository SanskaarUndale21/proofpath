'use client'
// Blind talent profile (package E). id = the org alias (K-XXXXX); a placement cell may also open its own student by id
// and then sees the name. Proven skills with evidence, growth from the signed chain, the credential verified on the
// server (only the verdict comes back), blind projects, identity and integrity counts. No resume and no interview
// transcript: those are shared only when the person applies.
import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { useHireMe } from '@/lib/api_hire'
import { Empty, Icon, LevelDots, SkelCard } from '@/components/ui'
import { ErrorState, PageHead, StageBadge, useLoad } from '@/components/recruit/kit'
import { LineChart } from '@/components/recruit/Growth'
import { talent } from '@/lib/api_talent'
import InviteSheet from '@/components/recruit/talent/InviteSheet'
import AddToPoolSheet from '@/components/recruit/talent/AddToPoolSheet'
import { Conf, StatusTag, When } from '@/components/recruit/talent/parts'
import '@/components/recruit/talent/talent.css'

function Profile() {
  const t = useT(), q = useSearchParams()
  const id = q.get('id')
  const me = useHireMe(true)
  const p = useLoad(() => (id ? talent.profile(id) : null), [id])
  const [inv, setInv] = useState(false), [pool, setPool] = useState(false)
  if (!id) return <div className="rx-wide"><Link href="/r/talent" className="rx-back"><Icon n="back" size={18} /> {t('rtl.title')}</Link>
    <Empty title={t('rs.noProfile')} body={t('rs.noProfileBody')} action={<Link className="btn" href="/r/talent">{t('rs.findPeople')}</Link>} /></div>
  if (p.err) return <div className="rx-wide"><Link href="/r/talent" className="rx-back"><Icon n="back" size={18} /> {t('rtl.title')}</Link><ErrorState err={p.err} onRetry={p.reload} /></div>
  if (!p.data) return <div className="rx-wide"><SkelCard /><SkelCard /></div>
  const x = p.data, c = x.card, cred = x.credential
  const employer = me?.org_kind !== 'institution'
  const pts = x.growth?.points || []
  return (
    <div className="rx-wide" style={{ paddingBottom: 40 }}>
      <Link href={x.own_student ? '/r/campus' : '/r/talent'} className="rx-back"><Icon n="back" size={18} /> {x.own_student ? t('r.tab.students') : t('rtl.title')}</Link>
      <PageHead kicker={x.name ? t('rtl.p.student') : t('rtl.p.kicker')}
        title={<span className="row" style={{ gap: 8 }}>{x.name || t('r.blind.alias', { a: x.alias })} <StatusTag status={c.status} /></span>}
        sub={t('rtl.card.wants', { r: t.p(c.target_role) || '-' }) + (c.field ? ` · ${t.p(c.field)}` : '')}
        actions={employer && <>
          <button className="btn sm" onClick={() => setInv(true)}><Icon n="send" size={16} /> {t('rtl.card.invite')}</button>
          <button className="btn sm ghost" onClick={() => setPool(true)}><Icon n="people" size={16} /> {t('rtl.card.pool')}</button></>} />
      {!x.name && <div className="ptl-note"><Icon n="eye" size={14} /> {t('rtl.p.blind')}</div>}

      <div className="rk-stats">
        <div className="rk-stat"><span className="rk-stat-l">{t('rtl.p.proven')}</span><b>{c.proven_skills}</b><small>{t('rtl.p.provenSub', { n: c.total_level })}</small></div>
        <div className={'rk-stat' + (x.growth_8w > 0 ? ' ac' : '')}><span className="rk-stat-l">{t('rtl.p.growth')}</span><b>{x.growth_8w > 0 ? '+' : ''}{x.growth_8w}</b><small>{t('rtl.p.growthSub')}</small></div>
        <div className="rk-stat"><span className="rk-stat-l">{t('rtl.p.last')}</span><b style={{ fontSize: 22 }}><When at={c.last_proved_at} /></b><small>{c.languages.map(l => t.p(l)).join(', ')}</small></div>
        <div className={'rk-stat' + (cred.valid ? ' ok' : '')}><span className="rk-stat-l">{t('rtl.p.cred')}</span><b style={{ fontSize: 22 }}>{!cred.present ? t('rtl.p.credNone') : cred.valid ? t('rtl.p.credOk') : t('rtl.p.credBad')}</b>
          <small>{cred.present ? t('rtl.p.credChain', { n: cred.chain }) : t('rtl.p.credNoneSub')}</small></div>
      </div>

      <div className="ptl-prof">
        <div style={{ minWidth: 0 }}>
          <div className="ptl-sec"><h2>{t('rtl.p.skills')}</h2><span>{t('rtl.p.skillsSub')}</span></div>
          <div className="ptl-panel" style={{ padding: '4px 14px' }}>
            {x.skills.length === 0 && <p className="muted">{t('rtl.p.noSkills')}</p>}
            {x.skills.map(s => (
              <details key={s.skill_id} className="ptl-skillcard">
                <summary><span style={{ minWidth: 0 }}>{t.p(s.name)} <span className="note">{t('rtl.p.attempts', { n: s.attempts || s.evidence.length })}</span></span>
                  <Conf c={s.confidence} /><LevelDots level={s.level} /></summary>
                {s.evidence.map((e, i) => (
                  <div key={i} className="ptl-ev"><span className="ptl-tag st">{t.has('rtl.src.' + e.source) ? t('rtl.src.' + e.source) : e.source}</span>{' '}
                    <span className="note">{t('rtl.lvl', { n: e.level })} · {t.date(e.at)}</span>
                    <div style={{ marginTop: 4 }}>{t.p(e.detail)}</div>
                    {e.quotes.map(qq => <div key={qq} className="quote" style={{ marginTop: 4 }}>{qq}</div>)}
                  </div>))}
              </details>))}
          </div>

          <div className="ptl-sec"><h2>{t('rtl.p.growthT')}</h2><span>{pts.length > 1 ? t('rtl.p.growthLine', { a: pts[0].total, b: pts[pts.length - 1].total }) : ''}</span></div>
          <div className="ptl-panel">
            <LineChart points={pts.map(g => ({ x: t.date(g.at, { year: undefined }), y: g.total }))} label={y => t('rtl.p.total', { n: y })} />
            <ul className="rx-tl" style={{ marginTop: 8 }}>{pts.map((g, i) => <li key={i}>
              <time>{t.date(g.at)} · {g.source === 'signed credential' ? t('rtl.p.signedPt') : t('rtl.p.livePt')}</time>
              <b>{t('rtl.p.total', { n: g.total })}</b>
              <div className="muted" style={{ fontSize: 13.5 }}>{g.first ? t('rtl.p.start') : g.changes.length === 0 ? t('rtl.p.noChange')
                : g.changes.map(ch => `${t.p(ch.skill)} ${ch.from ?? 0} > ${ch.to}`).join(', ')}</div></li>)}</ul>
            <p className="note">{t('rtl.p.growthHow')}</p>
          </div>

          <div className="ptl-sec"><h2>{t('rtl.p.projects')}</h2><span>{t('rtl.p.projectsSub')}</span></div>
          {x.projects.length === 0 ? <p className="muted">{t('rtl.p.noProjects')}</p> : x.projects.map((pr, k) => (
            <div key={k} className="ptl-panel">
              <div className="ptl-row2"><b>{t.p(pr.kind) || t('rtl.p.project', { n: k + 1 })}</b>
                <span className={'ptl-tag' + (pr.band === 'verified' ? ' ok' : '')}>{t.p((pr.band || '').replace('_', ' '))} {pr.score != null ? `${pr.score}/100` : ''}</span></div>
              <div className="note" style={{ margin: '4px 0' }}>{(pr.languages || []).join(', ')}{pr.commits != null ? ` · ${t('rtl.p.commits', { n: pr.commits, d: pr.days || 0 })}` : ''}
                {' · '}{pr.defense != null ? t('rtl.p.defended', { n: pr.defense }) : t('rtl.p.notDefended')}</div>
              <div className="ptl-tags">{(pr.checks || []).map(ch => <span key={ch.name} className={'ptl-tag' + (ch.ok ? ' ok' : '')}>
                <Icon n={ch.ok ? 'tick' : 'x'} size={11} /> {t.p(ch.name)}</span>)}</div>
            </div>))}
        </div>

        <aside style={{ minWidth: 0 }}>
          <div className="ptl-sec"><h2>{t('rtl.p.trust')}</h2></div>
          <div className={'ptl-verdict' + (cred.present ? (cred.valid ? ' ok' : ' bad') : '')}><Icon n={cred.valid ? 'shield' : 'alert'} size={20} />
            <span>{!cred.present ? t('rtl.p.credNoneLong') : cred.valid ? t('rtl.p.credOkLong') : t('rtl.p.credBadLong')}</span></div>
          {cred.present && <div className="ptl-panel" style={{ marginTop: 8 }}>
            <div className="note">{t('rtl.p.credIssued', { d: t.date(cred.issued_at), n: cred.skills })}</div>
            {cred.checks.map(ch => <div key={ch.name} className={'check ' + (ch.ok ? 'ok' : 'bad')}><span className="dot"><Icon n={ch.ok ? 'tick' : 'x'} size={14} /></span>
              <div><b>{t.has('rtl.chk.' + ch.name) ? t('rtl.chk.' + ch.name) : ch.name}</b><div className="muted">{t.p(ch.detail)}</div></div></div>)}
            <p className="note">{t('rtl.p.credServer')}</p>
          </div>}
          <div className="ptl-panel" style={{ marginTop: 12 }}>
            <b>{t('rtl.p.identity')}</b>
            <div className="ptl-tags" style={{ marginTop: 6 }}>
              <span className={'ptl-tag' + (x.identity.checked ? ' ok' : ' dim')}>{x.identity.checked ? t('rtl.p.idYes') : t('rtl.p.idNo')}</span>
              {x.identity.checked && <span className="ptl-tag">{t('rtl.p.idChecks', { n: x.identity.checks })}</span>}
              {x.identity.flags > 0 && <span className="ptl-tag" style={{ borderColor: 'var(--warn)', color: 'var(--warn)' }}>{t('rtl.p.idFlags', { n: x.identity.flags })}</span>}
            </div>
            {x.integrity?.answers > 0 && <div className="ptl-tags" style={{ marginTop: 6 }}>
              <span className="ptl-tag dim">{t('rtl.p.answers', { n: x.integrity.answers })}</span>
              <span className="ptl-tag dim">{t('rtl.p.fast', { n: x.integrity.fast_correct })}</span>
              <span className="ptl-tag dim">{t('rtl.p.pasted', { n: x.integrity.pasted })}</span>
              <span className="ptl-tag dim">{t('rtl.p.tabs', { n: x.integrity.tab_switches })}</span></div>}
            <p className="note">{t('rtl.p.flagsNever')}</p>
          </div>
          <div className="ptl-panel" style={{ marginTop: 12 }}>
            <b>{t('rtl.p.prefs')}</b>
            <div className="ptl-meta" style={{ marginTop: 6, display: 'grid' }}>
              <span>{t('rtl.card.worksIn', { l: [...c.locations, ...(c.remote ? [t('rtl.loc.remote')] : [])].join(', ') })}</span>
              <span>{t('rtl.card.openTo', { k: c.open_to.map(k => t('rtl.kind.' + k)).join(', ') })}</span>
              <span>{t('rtl.p.langs', { l: c.languages.map(l => t.p(l)).join(', ') })}</span>
            </div>
            <p className="note">{t('rtl.f.locHelp')}</p>
          </div>
          {(x.applications.length > 0 || x.invites.length > 0 || x.pools.length > 0) && <div className="ptl-panel" style={{ marginTop: 12 }}>
            <b>{t('rtl.p.withYou')}</b>
            {x.applications.map(a => <Link key={a.id} href={`/r/applicant?id=${a.id}`} className="linkrow" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0' }}>
              <span>{a.job_title}</span><StageBadge stage={a.stage} /></Link>)}
            {x.invites.map((i, k) => <div key={k} className="ptl-meta" style={{ padding: '4px 0' }}>{t('rtl.p.invitedTo', { j: i.job_title })} · {t('rtl.inv.st.' + i.status)} · <When at={i.at} /></div>)}
            {x.pools.length > 0 && <div className="ptl-tags" style={{ marginTop: 6 }}>{x.pools.map(pl => <Link key={pl.id} href={`/r/talent/pool?id=${pl.id}`} className="ptl-tag st">{pl.name}</Link>)}</div>}
          </div>}
        </aside>
      </div>
      {employer && <>
        <InviteSheet open={inv} onClose={() => setInv(false)} aliases={[x.alias]} onDone={() => p.reload()} />
        <AddToPoolSheet open={pool} onClose={() => setPool(false)} aliases={[x.alias]} onDone={() => p.reload()} />
      </>}
      {x.skills.length === 0 && x.projects.length === 0 && <Empty title={t('rtl.p.empty')} />}
    </div>
  )
}

export default function ProfilePage() {
  return <Suspense fallback={<SkelCard />}><Profile /></Suspense>
}
