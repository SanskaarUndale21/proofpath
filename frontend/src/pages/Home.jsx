// Landing: hero, three doors, the "same degree" story, how it works, trust. Owner: P4.
import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import { Icon } from '../ui'
import { api } from '../api'

const FALLBACK = ['Python', 'SQL', 'JavaScript', 'HTML and CSS', 'Git', 'Debugging', 'Software testing', 'Data cleaning', 'Excel', 'Written communication', 'Attention to detail', 'Customer support', 'Networking basics', 'Linux basics']

function Door({ to, icon, title, sub, primary }) {
  return (
    <Link to={to} className={'role-card' + (primary ? ' primary' : '')}>
      <span className="ico"><Icon n={icon} size={22} /></span>
      <span className="grow"><b>{title}</b><span className="sub">{sub}</span></span>
      <Icon n="arrow" className="arrow" />
    </Link>
  )
}

export default function Home() {
  const t = useT()
  const [skills, setSkills] = useState(FALLBACK)
  useEffect(() => { api.meta().then(m => setSkills(m.skills.map(s => s.name))).catch(() => {}) }, [])
  const strip = [...skills, ...skills]
  return (
    <div className="page-in">
      <section className="hero">
        <span className="eyebrow">CodeBharat 2026 · {t('demoNote')}</span>
        <h1 className="display">{t('heroA')}<br /><em>{t('heroB')}</em><br /><span className="strike">{t('heroC')}</span></h1>
        <p className="lead">{t('heroSub')}</p>
        <div className="hero-actions">
          <div className="primary"><Door primary to="/onboard" icon="user" title={t('learner')} sub={t('learnerSub')} /></div>
          <Door to="/recruiter" icon="search" title={t('recruiter')} sub={t('recruiterSub')} />
          <Door to="/verify" icon="shield" title={t('verify')} sub={t('verifySub')} />
        </div>
      </section>

      <div className="marquee" aria-hidden="true"><div className="marquee-track">{strip.map((s, i) => <span className="chip" key={i}>{s}</span>)}</div></div>

      <section className="section">
        <h2>{t('sameDegree')}</h2>
        <p className="muted" style={{ marginTop: 8, maxWidth: '58ch' }}>{t('sameDegreeSub')}</p>
        <div className="paper-pair">
          <div className="paper"><div className="t">Certificate</div><div className="nm">Asha</div><div className="ln">B.Sc. · Tier 3</div><div className="seal"><Icon n="award" size={22} /></div></div>
          <div className="paper proof"><div className="t">ProofPath</div><div className="nm">Asha</div><div className="ln">Python 3 · Bug reports 3 · Debugging 2</div><div className="seal"><Icon n="check" size={22} /></div></div>
        </div>
      </section>

      <section className="section">
        <h2>{t('howTitle')}</h2>
        <ol className="steps-list">
          {[1, 2, 3, 4].map(i => <li key={i}><div><b>{t('how' + i)}</b><span className="muted small">{t('how' + i + 'd')}</span></div></li>)}
        </ol>
      </section>

      <section className="section">
        <h2>{t('trustTitle')}</h2>
        <div className="trust">
          <div className="card"><Icon n="scale" /><b>{t('trust1')}</b><span className="muted small">{t('trust1d')}</span></div>
          <div className="card"><Icon n="lock" /><b>{t('trust2')}</b><span className="muted small">{t('trust2d')}</span></div>
          <div className="card"><Icon n="phone" /><b>{t('trust3')}</b><span className="muted small">{t('trust3d')}</span></div>
        </div>
        <Link className="btn ghost" style={{ marginTop: 16 }} to="/fairness"><Icon n="scale" />{t('fairness')}</Link>
      </section>
    </div>
  )
}
