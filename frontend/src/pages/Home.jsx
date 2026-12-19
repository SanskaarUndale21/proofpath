import { Link } from 'react-router-dom'
import { useT } from '../i18n'

export default function Home() {
  const t = useT()
  return (
    <>
      <h1>{t('tagline')}</h1>
      <Link className="btn" to="/onboard">{t('learner')}</Link>
      <Link className="btn ghost" to="/recruiter">{t('recruiter')}</Link>
      <Link className="btn ghost" to="/verify">{t('verify')}</Link>
      <Link className="btn ghost" to="/fairness">{t('fairness')}</Link>
      <p className="muted">No college name. No marks. Only what you can do. Demo uses fictional data.</p>
    </>
  )
}
