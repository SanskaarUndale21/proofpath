'use client'
// Path: "your road to the job". 1) where you stand vs the job, 2) the one thing to learn next, 3) the week by week plan.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { getRoad } from '@/components/path/road'
import { GapList, NextUp, RolePicker, Step, Summary, WeekPlan } from '@/components/path/PathViews'

export default function PathPage() {
  const { user } = useAuth()
  const { openSkill, toast } = useUI()
  const q = useSearchParams()
  const lid = user.learner_id
  const [d, setD] = useState(null), [meta, setMeta] = useState(null), [err, setErr] = useState(false), [busy, setBusy] = useState(false)
  const load = () => { setErr(false); return getRoad(lid).then(setD).catch(() => setErr(true)) }
  useEffect(() => { load(); getMeta().then(setMeta); if (q.get('skill')) openSkill(q.get('skill')) }, [lid])

  async function changeRole(role_id) {
    setBusy(true)
    try { await api.patchLearner(lid, { target_role: role_id }); await load(); toast('Plan updated for the new job') }
    catch { toast('Could not change the job, try again') }
    setBusy(false)
  }
  async function markDone(i) {
    setBusy(true)
    try { await api.progress(lid, { kind: 'lesson', ref: i.resource_id, skill_id: i.skill_id, minutes: Math.min(i.minutes, 240) }); await load(); toast('Marked done') }
    catch { toast('Could not save, try again') }
    setBusy(false)
  }

  if (err) return <Empty title="Can't load your plan" body="Check your connection." action={<button className="btn" onClick={load}>Retry</button>} />
  if (!d) return <><SkelCard /><SkelCard /><SkelCard /></>
  const s = d.summary, allUntested = s.total > 0 && s.untested === s.total
  return (
    <>
      <div className="kicker">Your road to</div>
      <div className="pp-head"><h1>{d.learner.role}</h1></div>
      <p className="pp-explain">This page compares what you have proved with what this job needs. It shows your gaps, the one thing to learn next, and a week by week plan that ends in a proof step.</p>
      <Summary s={s} skills={d.skills} />
      {allUntested && (
        <div className="pp-banner">
          <p><b>You have not proved any skill for this job yet.</b> Take a 10 minute check first. Skills you already know drop out of the plan.</p>
          <Link className="btn" href="/l/challenge"><Icon n="bolt" size={18} /> Take the check</Link>
        </div>
      )}
      <RolePicker meta={meta} value={d.learner.role_id} onChange={changeRole} busy={busy} />

      <Step n="1" title="Where you stand" sub="Each skill the job needs, your proven level and why. Foundations first." right={<Link className="note" href="/l/feedback">See your feedback</Link>} />
      <GapList skills={d.skills} onOpen={openSkill} />

      <Step n="2" title="Learn this next" sub="One skill, one free resource, then prove it." />
      {d.next ? <NextUp n={d.next} onDone={markDone} busy={busy} />
        : <div className="pp-banner"><p><b>Nothing left to learn for this job.</b> Sign your proof and start applying.</p>
          <Link className="btn" href="/l/proof?issue=1"><Icon n="shield" size={18} /> Sign my proof</Link>
          <Link className="btn ghost" href="/l/feed"><Icon n="brief" size={18} /> See jobs</Link></div>}

      {d.weeks.length > 0 && <>
        <Step n="3" title="Week by week plan" sub={`${d.weeks.length} ${d.weeks.length === 1 ? 'week' : 'weeks'} at ${s.hours} hours a week. Tick each one when you finish it.`} />
        <WeekPlan weeks={d.weeks} onDone={markDone} busy={busy} />
      </>}
    </>
  )
}
