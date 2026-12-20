// Small helpers shared by the feed components.
export const ago = (t, iso) => {
  const m = (Date.now() - new Date(iso)) / 6e4
  if (!(m >= 0)) return ''
  if (m < 1) return t('sf.now')
  if (m < 60) return t('sf.agoM', { n: Math.round(m) })
  if (m < 1440) return t('sf.agoH', { n: Math.round(m / 60) })
  if (m < 10080) return t('sf.agoD', { n: Math.round(m / 1440) })
  return t.date(iso)
}

export const postUrl = id => (typeof window === 'undefined' ? '' : window.location.origin) + '/feed?post=' + id

export const feedHome = user => (user?.role === 'recruiter' ? '/r/feed' : user?.role === 'learner' ? '/l/feed' : '/feed')

// Split post text into plain text, @mentions (only handles the server matched) and links.
export function tokens(text, mentions = []) {
  const known = new Set((mentions || []).map(m => m.toLowerCase()))
  const out = []
  const re = /(@[a-z0-9_.]{2,30})|(https?:\/\/[^\s]+)/gi
  let last = 0, m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ t: 'text', v: text.slice(last, m.index) })
    if (m[1]) {
      const h = m[1].slice(1).replace(/\.$/, '').toLowerCase()
      out.push(known.has(h) ? { t: 'mention', v: m[1], h } : { t: 'text', v: m[1] })
    } else out.push({ t: 'link', v: m[2] })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ t: 'text', v: text.slice(last) })
  return out
}
