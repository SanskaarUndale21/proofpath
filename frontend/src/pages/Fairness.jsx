// Fairness report. Owner: P4 (numbers from P2).
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useT } from '../i18n'

export default function Fairness() {
  const t = useT(), [r, setR] = useState(null)
  useEffect(() => { api.fairness().then(setR) }, [])
  if (!r) return <p>{t('loading')}</p>
  return (
    <>
      <h1>{t('fairness')}</h1>
      <div className="card">
        <h2>Scorer vs human scores</h2>
        <p>Exact: {Math.round(r.agreement.exact * 100)}%, within 1 level: {Math.round(r.agreement.within_1 * 100)}% (n={r.agreement.n})</p>
        <p className="muted">By language: {Object.entries(r.agreement.by_lang_exact).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ')}</p>
      </div>
      <div className="card">
        <h2>Same answer, different person</h2>
        <table><tbody>
          {r.probes.map(p => <tr key={p.set} className={p.spread ? 'bad' : 'ok'}>
            <td>{p.set}</td><td>{Object.values(p.scores).join(' / ')}</td><td>spread {p.spread}</td></tr>)}
        </tbody></table>
        <p className="muted">The scorer only sees answer text. Names, gender, college and language labels never reach it.</p>
      </div>
    </>
  )
}
