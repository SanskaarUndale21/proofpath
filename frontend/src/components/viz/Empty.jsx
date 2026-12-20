'use client'
// Empty states with a small line drawing in the theme colours (no stock art). kind: jobs | applicants | posts |
// credential. Same props as ui Empty plus kind: { kind, title, body, action }
import './viz.css'

const ART = {
  jobs: (
    <>
      <rect x="22" y="22" width="76" height="52" rx="6" className="ln2 dash" />
      <rect x="30" y="30" width="76" height="52" rx="6" className="fill ln" />
      <path d="M56 30v-6a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v6" className="ln" />
      <path d="M30 50h76" className="ln2" />
      <rect x="62" y="45" width="12" height="9" rx="2" className="ac" />
    </>
  ),
  applicants: (
    <>
      <rect x="18" y="26" width="52" height="58" rx="6" className="ln2 dash" />
      <rect x="34" y="18" width="52" height="58" rx="6" className="ln2" />
      <rect x="50" y="10" width="52" height="58" rx="6" className="fill ln" />
      <circle cx="76" cy="30" r="8" className="ln" />
      <path d="M62 56c2-8 8-12 14-12s12 4 14 12" className="ln" />
      <path d="M44 84h28" className="ac" />
    </>
  ),
  posts: (
    <>
      <rect x="16" y="14" width="88" height="56" rx="7" className="fill ln" />
      <path d="M28 30h44M28 40h60M28 50h36" className="ln2" />
      <path d="M36 70l-6 12 16-12" className="ln" />
      <circle cx="90" cy="54" r="9" className="ac" />
      <path d="M86 54l3 3 5-6" className="ac" />
    </>
  ),
  credential: (
    <>
      <rect x="14" y="12" width="92" height="64" rx="7" className="fill ln" />
      <path d="M24 26h34M24 36h22" className="ln2" />
      <rect x="68" y="24" width="28" height="28" rx="3" className="ln2 dash" />
      <path d="M24 62h30" className="ln" />
      <circle cx="84" cy="66" r="10" className="ac" />
      <path d="M80 66l3 3 5-6" className="ac" />
    </>
  ),
}

export default function EmptyArt({ kind = 'posts', title, body, action }) {
  return (
    <div className="empty vz-empty">
      <svg className="vz-empty-art" viewBox="0 0 120 92" width="132" height="100" aria-hidden="true">{ART[kind] || ART.posts}</svg>
      <b>{title}</b>{body && <p className="muted">{body}</p>}{action}
    </div>
  )
}
