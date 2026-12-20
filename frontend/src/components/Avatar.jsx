'use client'
// Interviewer avatars: original SVG characters in an office scene.
// Idle life (breathing, head sway, gaze, blinks, nods) is pure CSS so it stays cheap on low-end phones.
// Mouth is driven by live audio level `open` (0..1) and `wide` (0..1, brighter sounds = wider).
// role and blurb below are English fallbacks; the UI shows avatar.role.<id> / avatar.blurb.<id> from lib/i18n/interview.js.
import { useT } from '@/lib/i18n'

export const PERSONAS = {
  meera: { id: 'meera', name: 'Anna Brooks', first: 'Anna', role: 'HR lead', photo: '/avatars/anna.jpg', blurb: 'Warm and patient. Starts with your story, then your resume.',
    skin: '#c98b63', skin2: '#a96c48', hair: '#1b1210', top: '#7a1f2b', top2: '#4d121b', trim: '#e8b04a', wall: '#2a201a', hairStyle: 'bun', bindi: true, ear: 'drop' },
  kavya: { id: 'kavya', name: 'Sarah Mitchell', first: 'Sarah', role: 'Technical lead', photo: '/avatars/sarah.jpg', blurb: 'Practical. Digs into your project: the stack, the files, the trade-offs.',
    skin: '#b9784f', skin2: '#97603c', hair: '#24160f', top: '#c58a1c', top2: '#8f6210', trim: '#f4e3c0', wall: '#1d2228', hairStyle: 'bob', glasses: true, ear: 'stud' },
  arjun: { id: 'arjun', name: 'Lucas Reed', first: 'Lucas', role: 'Hiring manager', photo: '/avatars/lucas.jpg', blurb: 'Direct. Tests the job scenarios and challenges your claims.',
    skin: '#a86a45', skin2: '#8a5436', hair: '#16100c', top: '#2d4f86', top2: '#1f375e', trim: '#dfe7f5', wall: '#1c1c22', hairStyle: 'short', beard: true },
}

export default function Avatar({ persona = 'meera', open = 0, wide = .5, state = 'idle', scene = true, size, fit = 'slice' }) {
  const t = useT()
  const P = PERSONAS[persona] || PERSONAS.meera
  const m = Math.max(0, Math.min(1, open))
  const w = Math.max(0, Math.min(1, wide))
  const ry = 1.4 + m * 11, rx = 13 + (w - .5) * 6 - m * 2
  const id = 'av_' + P.id
  return (
    <svg viewBox="0 0 400 400" width={size} height={size} className={'avatar ' + state} role="img" aria-label={t('avatar.alt', { name: P.name })}
      style={{ width: size ? undefined : '100%', height: size ? undefined : '100%', display: 'block' }} preserveAspectRatio={`xMidYMax ${fit}`}>
      <defs>
        <radialGradient id={id + 'sk'} cx="45%" cy="38%" r="70%"><stop offset="0" stopColor={P.skin} /><stop offset="1" stopColor={P.skin2} /></radialGradient>
        <linearGradient id={id + 'top'} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={P.top} /><stop offset="1" stopColor={P.top2} /></linearGradient>
        <linearGradient id={id + 'wall'} x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor={P.wall} /><stop offset="1" stopColor="#0c0b0a" /></linearGradient>
        <radialGradient id={id + 'light'} cx="80%" cy="10%" r="80%"><stop offset="0" stopColor="#ffb48c" stopOpacity=".28" /><stop offset="1" stopColor="#ffb48c" stopOpacity="0" /></radialGradient>
      </defs>

      {scene && <g className="av-scene">
        <rect width="400" height="400" fill={`url(#${id}wall)`} />
        {/* window with blinds */}
        <g opacity=".55"><rect x="262" y="28" width="112" height="150" rx="4" fill="#3b3028" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <rect key={i} x="268" y={36 + i * 17.5} width="100" height="9" rx="2" fill="#f0c9a6" opacity={.35 + (i % 2) * .1} />)}</g>
        {/* shelf + books */}
        <g opacity=".5"><rect x="20" y="118" width="120" height="6" fill="#4a3a2e" />
          {[[26, 28, '#7a3b2e'], [40, 36, '#2f5d62'], [52, 30, '#8a6b2e'], [64, 40, '#3b3f6b'], [80, 26, '#6b2f4a']].map(([x, h, c]) => <rect key={x} x={x} y={118 - h} width="11" height={h} fill={c} />)}
          <circle cx="118" cy="104" r="12" fill="#2e4a2c" /><rect x="112" y="108" width="12" height="10" fill="#5a3f2c" /></g>
        {/* plant */}
        <g opacity=".6"><path d="M352 400 l6 -70 h28 l6 70z" fill="#3a2a20" />
          {[-30, -12, 8, 26].map((a, i) => <ellipse key={i} cx={372 + a * .5} cy={300 - i * 8} rx="9" ry="30" fill="#2f5a34" transform={`rotate(${a} 372 330)`} />)}</g>
        <rect width="400" height="400" fill={`url(#${id}light)`} />
      </g>}

      <g className="av-body">
        {/* shoulders */}
        <path d="M70 400 C78 322 130 300 200 300 C270 300 322 322 330 400 Z" fill={`url(#${id}top)`} />
        {P.id === 'arjun'
          ? <path d="M176 302 L200 336 L224 302 L214 300 L200 318 L186 300 Z" fill={P.trim} />
          : <path d="M178 302 L200 334 L222 302" fill="none" stroke={P.trim} strokeWidth="4" />}
        <path d="M180 262 h40 v40 c-12 10 -28 10 -40 0 z" fill={P.skin2} />
      </g>

      <g className="av-head">
        {/* hair back */}
        {P.hairStyle === 'bun' && <><circle cx="200" cy="84" r="26" fill={P.hair} /><ellipse cx="200" cy="176" rx="76" ry="84" fill={P.hair} /></>}
        {P.hairStyle === 'bob' && <path d="M122 180 C118 112 152 92 200 92 C250 92 284 114 278 180 C282 230 262 250 256 250 L144 250 C136 248 118 228 122 180 Z" fill={P.hair} />}
        {/* ears */}
        <ellipse cx="139" cy="196" rx="9" ry="14" fill={P.skin2} /><ellipse cx="261" cy="196" rx="9" ry="14" fill={P.skin2} />
        {P.ear === 'drop' && <><circle cx="139" cy="216" r="4" fill={P.trim} /><circle cx="261" cy="216" r="4" fill={P.trim} /></>}
        {P.ear === 'stud' && <><circle cx="139" cy="208" r="2.6" fill="#f4eee7" /><circle cx="261" cy="208" r="2.6" fill="#f4eee7" /></>}
        {/* face */}
        <ellipse cx="200" cy="190" rx="60" ry="72" fill={`url(#${id}sk)`} />
        {P.beard && <path d="M144 196 C146 262 176 266 200 266 C224 266 254 262 256 196 C250 230 236 240 200 242 C164 240 150 230 144 196 Z" fill={P.hair} opacity=".55" />}
        {/* hair front */}
        {P.hairStyle === 'bun' && <path d="M140 178 C140 128 172 112 200 112 C232 112 262 130 260 178 C246 152 226 140 200 140 C176 142 154 152 140 178 Z" fill={P.hair} />}
        {P.hairStyle === 'bob' && <path d="M138 184 C136 132 168 110 206 112 C244 114 266 140 262 180 C250 150 218 132 186 140 C164 148 148 162 138 184 Z" fill={P.hair} />}
        {P.hairStyle === 'short' && <path d="M140 176 C136 124 168 106 202 108 C238 110 266 128 260 176 C256 152 246 140 228 136 C206 132 178 134 160 146 C150 154 144 164 140 176 Z" fill={P.hair} />}
        {/* brows */}
        <g className="av-brows">
          <path d="M162 164 q14 -8 28 0" stroke="#2a1a14" strokeWidth={P.beard ? 5 : 4} fill="none" strokeLinecap="round" />
          <path d="M210 164 q14 -8 28 0" stroke="#2a1a14" strokeWidth={P.beard ? 5 : 4} fill="none" strokeLinecap="round" />
        </g>
        {/* eyes */}
        <g className="av-eyes">
          <ellipse cx="176" cy="184" rx="11" ry="7.5" fill="#fbf4ee" /><ellipse cx="224" cy="184" rx="11" ry="7.5" fill="#fbf4ee" />
          <g className="av-pupils"><circle cx="177" cy="184" r="5" fill="#2b1a12" /><circle cx="225" cy="184" r="5" fill="#2b1a12" />
            <circle cx="178.6" cy="182.4" r="1.6" fill="#fff" /><circle cx="226.6" cy="182.4" r="1.6" fill="#fff" /></g>
          <g className="av-lids"><rect x="163" y="172" width="26" height="12" fill={P.skin} /><rect x="211" y="172" width="26" height="12" fill={P.skin} /></g>
        </g>
        {P.glasses && <g fill="none" stroke="#1a1310" strokeWidth="3"><rect x="158" y="170" width="38" height="28" rx="9" /><rect x="204" y="170" width="38" height="28" rx="9" /><path d="M196 182 h8" /></g>}
        {P.bindi && <circle cx="200" cy="150" r="3.6" fill="#ff6a2b" />}
        {/* nose + cheeks */}
        <path d="M200 192 q-5 18 -2 24 q4 2 9 0" stroke={P.skin2} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <ellipse cx="164" cy="216" rx="11" ry="6" fill="#e0866a" opacity=".25" /><ellipse cx="236" cy="216" rx="11" ry="6" fill="#e0866a" opacity=".25" />
        {/* mouth */}
        <g transform="translate(200 238)">
          <ellipse rx={rx} ry={ry} fill="#5a1f1a" />
          {m > .12 && <ellipse cy={-ry * .55} rx={rx * .72} ry={Math.min(3.2, ry * .3)} fill="#f4ece4" />}
          {m > .35 && <ellipse cy={ry * .45} rx={rx * .5} ry={ry * .3} fill="#a8443a" />}
          <path d={`M${-rx - 2} 0 q${rx + 2} ${m > .1 ? -3 : 7} ${(rx + 2) * 2} 0`} stroke="#8a3b2e" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  )
}
