// Path tab data: one call for gap + next up + weekly plan (GET /api/learners/{id}/road).
import { store } from '@/lib/api'

export async function getRoad(lid) {
  const tok = store.get('token')
  const res = await fetch(`/api/learners/${lid}/road`, { headers: tok ? { Authorization: 'Bearer ' + tok } : {} })
  if (!res.ok) throw new Error(res.statusText)
  return res.json()
}

// "600" -> "10 h", "45" -> "45 min"
export const fmtTime = m => (m < 60 ? `${m} min` : `${Math.round(m / 30) / 2} h`)

// Skills that have a matching experiment on the canvas lab.
const CANVAS = {
  S01: ['loop', 'coding'], S06: ['loop', 'coding'], S07: ['loop', 'coding'], S32: ['loop', 'coding'],
  S33: ['led', 'electronics'], S38: ['rc', 'electronics'], S36: ['rc', 'electronics'], S34: ['gate', 'electronics'], S35: ['gate', 'electronics'],
  S39: ['motor', 'electrical'], S40: ['motor', 'electrical'], S42: ['motor', 'electrical'],
  S43: ['titration', 'chemistry'], S44: ['titration', 'chemistry'], S47: ['titration', 'chemistry'],
  S48: ['sine', 'math'], S51: ['spring', 'physics'], S52: ['emi', 'finance'], S59: ['npv', 'finance'],
  S15: ['fraud', 'ai'], S53: ['fraud', 'ai'], S62: ['notice', 'law'], S64: ['notice', 'law'],
}
export const canvasHref = sid => (CANVAS[sid] ? `/l/canvas?example=${CANVAS[sid][0]}&field=${CANVAS[sid][1]}` : null)

export const STATUS = {
  ready: { label: 'Ready', cls: 'ok' },
  almost: { label: 'Almost', cls: 'warn' },
  gap: { label: 'Gap', cls: 'bad' },
  untested: { label: 'Not tested yet', cls: '' },
}

export const KIND_ICON = { video: 'play', course: 'book', article: 'book', practice: 'bolt', interactive: 'lab' }
