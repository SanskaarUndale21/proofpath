'use client'
// UI strings in English, Hindi and Kannada, split by area. Import from '@/lib/i18n'.
//
// HOW TO ADD TEXT
// 1. Pick the area file in this folder: core.js (nav, common c.* words), learner.js (home, path, lesson, me, login),
//    proof.js (proof, verify, feedback, reports, resume), interview.js (interview, identity), jobs.js (feed, jobs),
//    public.js (landing, how, fairness), canvas.js (visual lab), recruit.js (shared recruiter r.*), r_jobs.js (rj.),
//    r_dossier.js (rd.), r_comms.js (rc.), r_team.js (rt.), r_talent.js (rtl.), r_insights.js (ri.), feed.js (sf.: social feed). New area: copy a module file, import it below
//    and add it to MODULES.
// 2. Add the same key to en, hi and kn, namespaced by page: 'home.title': 'Hi {name}'. Missing hi/kn falls back to en.
//    Simple words: a learner from a small town should understand them. No em dashes.
// 3. In a client component: const t = useT(); then t('home.title', { name }). Never hardcode visible English,
//    including aria-label, placeholder, title and toast text.
// 4. Plural: add 'x.skills_one' next to 'x.skills'; t('x.skills', { n }) picks _one when n === 1.
// 5. Fixed English text that comes from the backend: add it to the module's phrases ({ 'Exact text': { hi, kn } })
//    or patterns ([/^(\d+) commits$/, { hi: '$1 ...', kn: '$1 ...' }]) and render t.p(text).
// 6. Server components cannot use hooks: render a small 'use client' child that calls useT.
// The chosen language lives in localStorage 'pp_lang' and LangCtx (Shell.jsx); switching re-renders every useT user.
//
// API
//   const t = useT()
//   t('key')                      plain
//   t('key', { n: 3, m: 9 })      {n} interpolation; numbers are formatted for the locale
//   t('c.weeks', { n })           plural: uses 'c.weeks_one' when n === 1 and that key exists
//   t.num(1234.5)  t.pct(42)  t.date(iso)  t.dateTime(iso)  t.list(['a','b'])
//   t.p(text)                     backend text built by fixed rules -> hi/kn phrase map, else unchanged
//   t.lang                        current language code
import { createContext, useContext } from 'react'
import core from './core'
import learner from './learner'
import proof from './proof'
import interview from './interview'
import jobs from './jobs'
import pub from './public'
import canvas from './canvas'
import recruit from './recruit'
import rJobs from './r_jobs'
import rDossier from './r_dossier'
import rComms from './r_comms'
import rTeam from './r_team'
import rTalent from './r_talent'
import rInsights from './r_insights'
import rSimple from './r_simple'
import tracks from './tracks'
import account from './account'
import legal from './legal'
import trust from './trust'
import technical from './technical'
import compete from './compete'
import integrity from './integrity'
import feed from './feed'

export const LANGS = ['en', 'hi', 'kn']
const MODULES = [rSimple, core, learner, proof, interview, jobs, pub, canvas, recruit, rJobs, rDossier, rComms, rTeam, rTalent, rInsights, tracks, technical, legal, trust, account, feed, integrity, compete]

export const STRINGS = { en: {}, hi: {}, kn: {} }
const PHRASES = { hi: {}, kn: {} }
const PATTERNS = []
for (const m of MODULES) {
  for (const l of LANGS) Object.assign(STRINGS[l], m[l] || {})
  for (const [en, v] of Object.entries(m.phrases || {})) for (const l of ['hi', 'kn']) if (v?.[l]) PHRASES[l][en.toLowerCase()] = v[l]
  PATTERNS.push(...(m.patterns || []))
}

export const SPEECH_LANG = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }
export const LOCALE = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }
export const LangCtx = createContext({ lang: 'en', setLang: () => {} })
export function useLang() { return useContext(LangCtx) }

const toDate = d => {
  if (d == null || d === '') return null
  const x = d instanceof Date ? d : new Date(typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T00:00:00' : d)
  return isNaN(x) ? null : x
}

function phrase(lang, text) {
  if (lang === 'en' || text == null || typeof text !== 'string') return text
  const hit = PHRASES[lang]?.[text.trim().toLowerCase()]
  if (hit) return hit
  for (const [re, v] of PATTERNS) if (v?.[lang] && re.test(text)) return text.replace(re, v[lang])
  return text
}

const cache = {}
export function makeT(lang) {
  if (!STRINGS[lang]) lang = 'en'
  if (cache[lang]) return cache[lang]
  const loc = LOCALE[lang]
  const num = (n, o) => (typeof n === 'number' && isFinite(n) ? n.toLocaleString(loc, { maximumFractionDigits: 1, ...o }) : n ?? '')
  const t = (k, p) => {
    let key = k
    if (p && typeof p.n === 'number' && p.n === 1 && (STRINGS[lang][k + '_one'] ?? STRINGS.en[k + '_one']) != null) key = k + '_one'
    let s = STRINGS[lang][key] ?? STRINGS.en[key] ?? k
    if (p) for (const [a, b] of Object.entries(p)) s = s.replaceAll('{' + a + '}', typeof b === 'number' ? num(b) : (b ?? ''))
    return s
  }
  t.lang = lang
  t.locale = loc
  t.has = k => STRINGS[lang][k] != null || STRINGS.en[k] != null
  t.num = num
  t.pct = (n, o) => (typeof n === 'number' ? (n / 100).toLocaleString(loc, { style: 'percent', maximumFractionDigits: 0, ...o }) : n ?? '')
  t.date = (d, o) => { const x = toDate(d); return x ? x.toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric', ...o }) : (d ?? '') }
  t.dateTime = (d, o) => { const x = toDate(d); return x ? x.toLocaleString(loc, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...o }) : (d ?? '') }
  t.list = (arr, o) => { try { return new Intl.ListFormat(loc, { style: 'long', type: 'conjunction', ...o }).format((arr || []).map(String)) } catch { return (arr || []).join(', ') } }
  t.p = text => phrase(lang, text)
  cache[lang] = t
  return t
}

// Kept for old callers: translate one key without a hook.
export const translate = (lang, k, p) => makeT(lang)(k, p)

export function useT() {
  const { lang } = useContext(LangCtx)
  return makeT(lang)
}
