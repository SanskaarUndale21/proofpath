'use client'
// Recruiter account (package D): org and my role, team, templates, privacy, verify a credential, how ranking works.
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, SkelCard } from '@/components/ui'
import { PageHead, useLoad } from '@/components/recruit/kit'
import { useHireMe } from '@/lib/api_hire'
import { team } from '@/lib/api_team'
import '@/components/recruit/team/team.css'
import DataRights from '@/components/account/DataRights'
import OrgInvites from '@/components/account/OrgInvites'

const CAN = {
  admin: ['move', 'reveal', 'team', 'weights', 'score', 'comment'],
  tpo: ['move', 'reveal', 'team', 'weights', 'score', 'comment'],
  recruiter: ['move', 'reveal', 'score', 'comment'],
  hiring_manager: ['score', 'comment'],
  interviewer: ['score', 'comment'],
}
const ALL = ['move', 'reveal', 'team', 'weights', 'score', 'comment']

function Card({ href, icon, title, body, go }) {
  return <Link href={href} className="pt-acard"><h3><Icon n={icon} size={18} /> {title}</h3><p>{body}</p><span className="pt-go">{go} <Icon n="arrow" size={15} /></span></Link>
}

export default function RecruiterMe() {
  const t = useT(), router = useRouter()
  const { user, signOut } = useAuth()
  const me = useHireMe(true)
  const { data: sum } = useLoad(() => team.summary(), [])
  if (!me) return <div className="rx-wide"><SkelCard /><SkelCard /></div>
  const role = me.team_role
  const can = CAN[role] || []
  const inst = me.org_kind === 'institution'
  return (
    <div className="rx-wide">
      <PageHead kicker={t('r.tab.settings') + ' · @' + (user?.handle || me.handle)} title={me.org_name}
        sub={t('rt.acc.sub', { role: t('rt.role.' + role), kind: t('rt.acc.kind.' + (me.org_kind || 'employer')) })} />

      <section className="pt-sec" style={{ marginTop: 10 }}>
        <div className="pt-acc">
          <div className="pt-acard">
            <h3><Icon n="user" size={18} /> {t('rt.acc.youT')}</h3>
            <p>{t('rt.acc.youB', { role: t('rt.role.' + role) })}</p>
            <ul className="pt-can">{ALL.map(k => (
              <li key={k} className={can.includes(k) ? '' : 'no'}><Icon n={can.includes(k) ? 'tick' : 'x'} size={15} /> {t('rt.can.' + k)}</li>))}</ul>
          </div>
          <Card href="/r/me/team" icon="people" title={t('rt.acc.teamT')} go={t('rt.acc.teamGo')}
            body={sum ? t('rt.acc.teamB', { n: sum.items.length, o: sum.items.reduce((a, m) => a + m.owe, 0) }) : t('r.kit.loading')} />
          {!inst && <Card href="/r/me/templates" icon="send" title={t('rt.acc.tplT')} body={t('rt.acc.tplB')} go={t('rt.acc.open')} />}
          <Card href="/r/me/privacy" icon="lock" title={t('rt.acc.privT')} body={t('rt.acc.privB')} go={t('rt.acc.open')} />
          <Card href="/r/settings/notifications" icon="send" title={t('tr.acc.notifT')} body={t('tr.acc.notifB')} go={t('rt.acc.open')} />
          {!inst && <Card href="/r/settings/integrations" icon="layers" title={t('tr.acc.intT')} body={t('tr.acc.intB')} go={t('rt.acc.open')} />}
          <Card href="/verify" icon="shield" title={t('rt.acc.verT')} body={t('rt.acc.verB')} go={t('rt.acc.open')} />
          <Card href="/fairness" icon="scale" title={t('rt.acc.fairT')} body={t('rt.acc.fairB')} go={t('rt.acc.open')} />
        </div>
      </section>

      <section className="pt-sec" aria-labelledby="rs-more-h">
        <header><h2 id="rs-more-h">{t('rs.more.title')}</h2><span className="muted">{t('rs.more.sub')}</span></header>
        <div className="pt-acc">
          {!inst && <Card href="/r/insights" icon="cols" title={t('rs.more.insT')} body={t('rs.more.insB')} go={t('rt.acc.open')} />}
          <Card href="/r/feed" icon="people" title={t('rs.more.feedT')} body={t('rs.more.feedB')} go={t('rt.acc.open')} />
          {!inst && <Card href="/r/talent?tab=drives" icon="list" title={t('rs.more.drivesT')} body={t('rs.more.drivesB')} go={t('rt.acc.open')} />}
          <Card href="/r/jobs?view=pipeline" icon="brief" title={t('rs.more.boardT')} body={t('rs.more.boardB')} go={t('rt.acc.open')} />
        </div>
      </section>

      <section className="pt-sec">
        <header><h2>{t('rt.acc.howT')}</h2></header>
        <div className="card" style={{ margin: 0, border: '1.5px solid var(--tx)' }}>
          <ol className="pt-how">
            <li>{t('rt.acc.how1')}</li><li>{t('rt.acc.how2')}</li><li>{t('rt.acc.how3')}</li><li>{t('rt.acc.how4')}</li>
          </ol>
        </div>
      </section>

      {['admin', 'tpo'].includes(role) && <OrgInvites />}
      <DataRights />

      <div className="card" style={{ padding: '4px 16px', border: '1.5px solid var(--tx)' }}>
        <button className="linkrow" onClick={() => { signOut(); router.push('/') }}><span className="bad-t">{t('logout')}</span><Icon n="arrow" size={16} /></button>
      </div>
    </div>
  )
}
