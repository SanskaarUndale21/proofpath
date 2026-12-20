'use client'
// The feed: profile card | composer + posts | jobs, leaderboard and who to follow. One column on a phone.
// Small pages (8 posts) load as you scroll; "For you" ranks by follows, skills and recency, "Latest" is newest first.
// Query: ?post=<id> pins a shared post, ?author=<handle|org:id> shows one person's or organisation's posts, ?tab=saved.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Empty, useUI } from '@/components/ui'
import EmptyArt from '@/components/viz/Empty'
import { social } from '@/lib/api_social'
import PostCard, { Face, FollowBtn } from './PostCard'
import Composer from './Composer'
import Apply from './Apply'
import { Attention, Board, FeedSettings, FollowSuggest, JobsForYou, ProfileCard, ReportSheet } from './Side'
import './feed.css'

const TABS = [['top', 'sf.tab.top'], ['latest', 'sf.tab.latest'], ['proof', 'sf.tab.proof'], ['jobs', 'sf.tab.jobs'], ['saved', 'sf.tab.saved']]
const q = tab => tab === 'latest' ? { mode: 'latest' } : tab === 'proof' ? { kind: 'proof' } : tab === 'jobs' ? { kind: 'job', mode: 'latest' } : tab === 'saved' ? { saved: 1, mode: 'latest' } : { mode: 'top' }

function SkelPost() {
  return <div className="sf-card sf-post" aria-hidden="true"><div className="sf-head"><span className="skel" style={{ width: 44, height: 44, borderRadius: '50%' }} />
    <span style={{ flex: 1 }}><span className="skel" style={{ display: 'block', height: 12, width: '40%', borderRadius: 4 }} /><span className="skel" style={{ display: 'block', height: 10, width: '60%', marginTop: 8, borderRadius: 4 }} /></span></div>
    <span className="skel" style={{ display: 'block', height: 12, marginTop: 14, borderRadius: 4 }} /><span className="skel" style={{ display: 'block', height: 12, width: '80%', marginTop: 8, borderRadius: 4 }} /></div>
}

export default function SocialFeed() {
  const t = useT()
  const { toast } = useUI()
  const { user, ready } = useAuth()
  const [tab, setTab] = useState('top'), [author, setAuthor] = useState(null), [pin, setPin] = useState(null), [init, setInit] = useState(false)
  const [items, setItems] = useState([]), [next, setNext] = useState(0), [loading, setLoading] = useState(false), [err, setErr] = useState('')
  const [side, setSide] = useState(null), [settings, setSettings] = useState(false), [applyTo, setApplyTo] = useState(null), [report, setReport] = useState(null)
  const gen = useRef(0), sentinel = useRef(null)

  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    if (p.get('author')) setAuthor(p.get('author'))
    if (TABS.some(([k]) => k === p.get('tab'))) setTab(p.get('tab'))
    if (p.get('post')) social.get(p.get('post')).then(setPin).catch(() => {})
    setInit(true)
  }, [])
  const loadSide = useCallback(() => social.side().then(setSide).catch(() => {}), [])
  useEffect(() => { if (ready) loadSide() }, [ready, user?.id, loadSide])

  const page = useCallback(async (cursor, reset) => {
    const g = gen.current
    setLoading(true); setErr('')
    try {
      const r = await social.feed({ ...q(tab), author: author || undefined, cursor, limit: 8 })
      if (g !== gen.current) return
      setItems(x => reset ? r.items : [...x, ...r.items.filter(p => !x.some(y => y.id === p.id))])
      setNext(r.next)
    } catch (e) { if (g === gen.current) setErr(e.message) } finally { if (g === gen.current) setLoading(false) }
  }, [tab, author])
  useEffect(() => { if (!init || !ready) return; gen.current++; setItems([]); setNext(0); page(0, true) }, [init, ready, tab, author, user?.id, page])

  useEffect(() => {   // infinite scroll: load the next small page when the end comes near
    const el = sentinel.current
    if (!el || next == null || loading) return
    const io = new IntersectionObserver(es => { if (es[0].isIntersecting) page(next) }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [next, loading, page])

  const url = (patch) => { try { const u = new URL(window.location.href); for (const [k, v] of Object.entries(patch)) v ? u.searchParams.set(k, v) : u.searchParams.delete(k); window.history.replaceState(null, '', u) } catch { /* old browser */ } }
  const pickTab = k => { if (k === 'saved' && !user) { toast(t('sf.loginFirst')); return } setTab(k); setAuthor(null); url({ tab: k === 'top' ? '' : k, author: '' }) }
  const openAuthor = a => { if (!a) return; setAuthor(a); setTab('latest'); url({ author: a, tab: '' }); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const back = () => { setAuthor(null); setTab('top'); url({ author: '', tab: '' }) }
  const change = (p, ev) => {
    setItems(x => x.map(y => {
      if (y.id === p.id) return p
      if (ev?.follow) {   // following someone updates every post by them
        const same = ev.follow.org_id ? y.org?.org_id === ev.follow.org_id : (!y.org && y.author?.handle === ev.follow.handle)
        return same ? { ...y, following: ev.on } : y
      }
      return y
    }))
    if (pin?.id === p.id) setPin(p)
    if (ev?.follow) loadSide()
  }
  const remove = (id, msg) => { setItems(x => x.filter(y => y.id !== id)); if (pin?.id === id) setPin(null); if (msg) toast(msg) }
  const posted = p => { setItems(x => [p, ...x]); loadSide() }

  const me = side?.me
  const learner = user?.role === 'learner'
  const head = author && (items[0] ? (author.startsWith('org:') ? items.find(p => p.org)?.org : items.find(p => !p.org)?.author) : null)
  const headFollowing = author && items.some(p => (author.startsWith('org:') ? p.org : !p.org) && p.following)
  const followHead = async () => {
    const b = author.startsWith('org:') ? { org_id: author.slice(4) } : { handle: author }
    try { await social.follow(b, !headFollowing); change({ id: '_' }, { follow: b, on: !headFollowing }) } catch (e) { toast(e.message) }
  }
  const isMe = author && me && !author.startsWith('org:') && me.author?.handle === author

  const list = items.filter(p => p.id !== pin?.id)
  return (
    <div className="sf-root">
      <aside className="sf-left">
        {user ? <ProfileCard me={me} onSettings={() => setSettings(true)} onSaved={() => pickTab('saved')} onMine={() => openAuthor(user.role === 'recruiter' && me?.org ? 'org:' + me.org.org_id : user.handle)} />
          : <section className="sf-card sf-pcard"><div className="sf-pcard-top"><b>{t('sf.anon.title')}</b><p className="muted">{t('sf.anon.body')}</p><a className="btn sm" href="/login">{t('sf.anon.join')}</a></div></section>}
      </aside>

      <div className="sf-main">
        {!author && learner && <Attention items={side?.attention} />}
        {!author && <Composer me={me} user={user} onPosted={posted} />}
        {author ? <div className="sf-card sf-authorbar">
          <button className="sf-icon" onClick={back} aria-label={t('sf.back')}><ArrowLeft size={20} /></button>
          {head ? <><Face who={head} size={48} /><div style={{ minWidth: 0, flex: 1 }}><b className="sf-name">{head.label}</b><span className="sf-headline">{head.type === 'org' ? (head.kind === 'institution' ? t('sf.kind.institutionOrg') : t('sf.kind.companyOrg')) : t.p(head.headline)}</span></div>
            {user && !isMe && <FollowBtn on={headFollowing} onClick={followHead} />}</> : <b style={{ flex: 1 }}>{author.startsWith('org:') ? t('sf.byOrg') : '@' + author}</b>}
        </div> : <div className="sf-tabs" role="tablist" aria-label={t('sf.tabs')}>
          {TABS.filter(([k]) => k !== 'saved' || user).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => pickTab(k)}>{t(l)}</button>)}
        </div>}

        {pin && !author && <PostCard p={pin} pinned user={user} onChange={change} onRemove={remove} onAuthor={openAuthor} onApply={setApplyTo} onReport={(p, c) => setReport({ post: p, comment: c })} />}
        {list.map((p, i) => <div key={p.id} className="sf-item">
          <PostCard p={p} user={user} onChange={change} onRemove={remove} onAuthor={openAuthor} onApply={setApplyTo} onReport={(post, c) => setReport({ post, comment: c })} />
          {!author && tab === 'top' && i === 1 && learner && <JobsForYou jobs={side?.jobs} inline />}
          {!author && tab === 'top' && i === 5 && <FollowSuggest s={side?.suggestions} user={user} onAuthor={openAuthor} onFollow={(b, on) => change({ id: '_' }, { follow: b, on })} inline />}
        </div>)}
        {loading && <><SkelPost /><SkelPost /></>}
        {!loading && err && <Empty title={t('sf.loadErr')} body={t.p(err)} action={<button className="btn" onClick={() => page(next ?? 0, items.length === 0)}>{t('c.retry')}</button>} />}
        {!loading && !err && items.length === 0 && <EmptyArt kind="posts" title={t(tab === 'saved' ? 'sf.empty.saved' : author ? 'sf.empty.author' : 'sf.empty.all')} body={t(tab === 'saved' ? 'sf.empty.savedB' : 'sf.empty.allB')} />}
        <div ref={sentinel} />
        {!loading && next != null && <button className="btn ghost block sf-loadmore" onClick={() => page(next)}>{t('sf.more2')}</button>}
        {!loading && next == null && items.length > 0 && <p className="sf-end">{t('sf.end')}</p>}
      </div>

      <aside className="sf-right">
        {learner && <JobsForYou jobs={side?.jobs} />}
        {learner && <Board lb={side?.leaderboard} />}
        <FollowSuggest s={side?.suggestions} user={user} onAuthor={openAuthor} onFollow={(b, on) => change({ id: '_' }, { follow: b, on })} />
        <p className="sf-foot">{t('sf.fair')}</p>
      </aside>

      {user && <FeedSettings open={settings} onClose={() => setSettings(false)} me={me} onSaved={() => { setSettings(false); loadSide(); gen.current++; page(0, true) }} />}
      <ReportSheet target={report} onClose={() => setReport(null)} onDone={r => { if (!r.comment) remove(r.post.id); setReport(null) }} />
      <Apply post={applyTo} user={user} onClose={() => setApplyTo(null)} onDone={() => { gen.current++; page(0, true); loadSide() }} />
    </div>
  )
}
