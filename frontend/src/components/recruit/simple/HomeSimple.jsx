'use client'
// Home building blocks: "Needs your attention" (at most 5 rows from /api/hire/home today) and one card per open job with
// plain counts and one next step.
import CountUp from '@/components/viz/CountUp'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { countBuckets } from './plain'
import './simple.css'

const ICON = { interviews_today: 'cam', confirm_hire: 'check', scorecards_due: 'list', mentions: 'people', iv_done: 'mic',
  to_schedule: 'clock', new_applicants: 'brief', offers_waiting: 'send', waiting: 'again' }
const GO = { interviews_today: 'open', confirm_hire: 'confirm', scorecards_due: 'rate', mentions: 'read', iv_done: 'review',
  to_schedule: 'schedule', new_applicants: 'review', offers_waiting: 'see', waiting: 'see' }
// what a busy owner of a small firm looks at first
const ORDER = ['confirm_hire', 'interviews_today', 'new_applicants', 'iv_done', 'offers_waiting', 'to_schedule', 'scorecards_due', 'mentions', 'waiting']
const MAX = 5

export function Attention({ items }) {
  const t = useT()
  const list = [...(items || [])].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).slice(0, MAX)
  return (
    <section className="rs-sec rs-att" aria-labelledby="rs-att-h">
      <header className="rs-sech"><h2 id="rs-att-h">{t('rs.att.title')}</h2></header>
      {!list.length ? <div className="rs-clear"><Icon n="check" size={20} /><span><b>{t('rt.today.clearT')}</b><br />{t('rs.att.clearB')}</span></div>
        : <ul className="rs-attl">
          {list.map(x => {
            const p = x.params || {}
            const time = p.time ? t.dateTime(p.time, { day: undefined, month: undefined }) : ''
            return <li key={x.kind}>
              <Link href={x.link || '/r'} className={'rs-attr k-' + x.kind}>
                <span className="rs-attic"><Icon n={ICON[x.kind] || 'arrow'} size={18} /></span>
                <span className="rs-attx"><b>{t('rt.today.' + x.kind, { n: x.n, time, days: p.days })}</b>
                  {p.jobs?.length > 0 && <small>{p.jobs.length === 1 ? p.job : t('rs.att.jobs', { n: p.jobs.length })}</small>}</span>
                <span className="rs-go">{t('rt.go.' + (GO[x.kind] || 'open'))}<Icon n="arrow" size={15} /></span>
              </Link>
            </li>
          })}
        </ul>}
    </section>
  )
}

function next(t, j, b) {
  if (b.new) return { href: `/r/job?id=${j.id}&b=new`, label: t('rs.job.reviewNew', { n: b.new }) }
  if (b.interview) return { href: `/r/job?id=${j.id}&b=interview`, label: t('rs.job.seeIv') }
  if (b.shortlisted) return { href: `/r/job?id=${j.id}&b=shortlisted`, label: t('rs.job.seeShort') }
  if (!j.total) return { href: `/r/job?id=${j.id}`, label: t('rs.job.share') }
  return { href: `/r/job?id=${j.id}`, label: t('rs.job.open') }
}

export function JobCards({ jobs }) {
  const t = useT()
  return (
    <div className="rs-jobs">
      {jobs.map(j => {
        const b = countBuckets(j.counts), go = next(t, j, b)
        const when = j.days_left != null && j.days_left >= 0 ? t('rs.job.daysLeft', { n: j.days_left }) : t('rs.job.openFor', { n: j.days_open || 0 })
        return (
          <article key={j.id} className="rs-job">
            <Link href={`/r/job?id=${j.id}`} className="rs-jobt"><h3>{j.title}</h3>
              <span className="rs-jobm">{t('rs.job.total', { n: j.total })} · {when}</span></Link>
            <div className="rs-counts">
              {[['new', b.new], ['shortlisted', b.shortlisted], ['interview', b.interview], ['offer', b.offer]].map(([k, v]) => (
                <Link key={k} href={`/r/job?id=${j.id}&b=${k}`} className={'rs-count' + (v ? '' : ' zero') + (k === 'new' && v ? ' hot' : '')}>
                  <b><CountUp value={v} /></b><span>{t('rs.cnt.' + k)}</span></Link>))}
            </div>
            <Link href={go.href} className={'btn' + (b.new ? '' : ' ghost') + ' rs-jobgo'}>{go.label} <Icon n="arrow" size={16} /></Link>
          </article>
        )
      })}
    </div>
  )
}
