'use client'
// One applicant: /r/applicant?id=app_x&tab=resume|proof|interview|trust|growth|team|activity
// Opens on the Resume tab. tab=technical: the proctored technical round (invite, result, integrity timeline). Header with the three numbers, blind banner with a logged reveal, tabs, and the decision bar
// (package C) in the right column on desktop, above the tabs on phones. Package B.
import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { SubTabs, useLoad } from '@/components/recruit/kit'
import { dossier } from '@/lib/api_dossier'
import DecisionBar from '@/components/recruit/comms/DecisionBar'
import TeamTab from '@/components/recruit/team/TeamTab'
import { BlindBanner, Glance, Header, ReadOnly } from '@/components/recruit/dossier/Header'
import ResumeTab from '@/components/recruit/dossier/ResumeTab'
import ProofTab from '@/components/recruit/dossier/ProofTab'
import InterviewTab from '@/components/recruit/dossier/InterviewTab'
import TechnicalTab from '@/components/recruit/dossier/TechnicalTab'
import TrustTab from '@/components/recruit/dossier/TrustTab'
import GrowthTab from '@/components/recruit/dossier/GrowthTab'
import ActivityTab from '@/components/recruit/dossier/ActivityTab'
import { EvidenceDrawer } from '@/components/recruit/dossier/parts'
import '@/components/recruit/recruit.css'
import '@/components/recruit/dossier/dossier.css'

const TABS = ['resume', 'proof', 'interview', 'technical', 'trust', 'growth', 'team', 'activity']

function Applicant() {
  const t = useT(), router = useRouter(), q = useSearchParams()
  const id = q.get('id')
  const tab = TABS.includes(q.get('tab')) ? q.get('tab') : 'resume'
  const [cycle, setCycle] = useState(null)
  const [ev, setEv] = useState(null)
  const { data: d, err, loading, reload } = useLoad(() => (id ? dossier.get(id, cycle) : null), [id, cycle])
  useEffect(() => { setCycle(null) }, [id])
  const go = useCallback(k => {
    const p = new URLSearchParams(q.toString()); p.set('tab', k)
    router.replace(`/r/applicant?${p.toString()}`, { scroll: false })
  }, [q, router])

  if (!id) return <Empty title={t('rd.noId')} body={t('rd.noIdSub')} />
  if (err) {
    const msg = err.message || ''
    const other = /another organisation|assigned/i.test(msg)
    return <Empty title={other ? t('rd.err.other') : /not found/i.test(msg) ? t('rd.err.missing') : t('r.kit.loadFail')} body={other ? msg : msg}
      action={<button className="btn ghost" onClick={reload}>{t('r.kit.retry')}</button>} />
  }
  if (!d) return <div className="rx-wide"><SkelCard /><SkelCard /><SkelCard /></div>

  const fl = (d.trust.flags || []).filter(f => !['cleared', 'confirmed'].includes(f.status)).length
  const turns = (d.interview.chapters || []).reduce((m, c) => m + c.turns.length, 0)
  const tabs = [
    ['resume', t('rd.tab.resume'), d.resume.summary.total ? t('rd.of', { a: d.resume.summary.proven, b: d.resume.summary.total }) : null],
    ['proof', t('rd.tab.proof'), d.proof.score],
    ['interview', t('rd.tab.interview'), d.interview.done ? turns : null],
    ['technical', t('tx.rt.tab'), null],
    ['trust', t('rd.tab.trust'), fl || null],
    ['growth', t('rd.tab.growth'), null],
    ['team', t('rd.tab.team'), d.app.scorecards.assigned || null],
    ['activity', t('rd.tab.activity'), null],
  ]
  const skill = ev ? d.proof.skills.find(s => s.skill_id === ev) : null
  const onEvidence = sid => setEv(sid)
  return (
    <div className="rx-wide" style={{ paddingBottom: 96, opacity: loading ? .75 : 1, transition: 'opacity .15s' }}>
      <Header d={d} tab={tab} />
      <BlindBanner d={d} onRevealed={reload} />
      <ReadOnly d={d} />
      {d.moved_to_review && <p className="pd-small" style={{ margin: '8px 0 0' }}><Icon n="eye" size={12} /> {t('rd.movedReview')}</p>}
      <div className="pd-layout">
        <div className="pd-main">
          <div className="pd-tabs"><SubTabs tabs={tabs} value={tab} onChange={go} /></div>
          <div role="tabpanel" aria-label={tabs.find(x => x[0] === tab)[1]}>
            {tab === 'resume' && <ResumeTab d={d} onEvidence={onEvidence} onCycle={setCycle} />}
            {tab === 'proof' && <ProofTab d={d} onEvidence={onEvidence} reload={reload} />}
            {tab === 'interview' && <InterviewTab d={d} go={go} reload={reload} />}
            {tab === 'technical' && <TechnicalTab d={d} />}
            {tab === 'trust' && <TrustTab d={d} reload={reload} />}
            {tab === 'growth' && <GrowthTab d={d} />}
            {tab === 'team' && <TeamTab appId={d.app.id} revealed={!d.blind} />}
            {tab === 'activity' && <ActivityTab appId={d.app.id} key={d.app.stage + d.proof.overrides.length} />}
          </div>
        </div>
        <aside className="pd-aside" aria-label={t('rd.decide')}>
          {!d.app.read_only && <div className="pd-decide"><DecisionBar app={d.app} onChange={reload} /></div>}
          <Glance d={d} go={go} />
        </aside>
      </div>
      <EvidenceDrawer skill={skill} onClose={() => setEv(null)} />
    </div>
  )
}

export default function Page() { return <Suspense><Applicant /></Suspense> }
