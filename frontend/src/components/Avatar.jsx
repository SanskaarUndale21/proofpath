'use client'
// "Meera", the interviewer. Original SVG character; mouth driven by live audio level (0..1).
export default function Avatar({ open = 0, state = 'idle', size = 220 }) {
  const m = Math.max(0, Math.min(1, open))
  const mouthRy = 1.2 + m * 9
  const mouthRx = 11 - m * 2
  const browLift = state === 'listening' ? -2 : 0
  return (
    <div className={'stage ' + state}>
      <div className="ring" />
      <svg width={size} height={size} viewBox="0 0 200 200" role="img" aria-label="Interviewer avatar">
        <defs>
          <radialGradient id="skin" cx="45%" cy="38%" r="70%">
            <stop offset="0" stopColor="#d9a17a" /><stop offset="1" stopColor="#b47652" />
          </radialGradient>
          <linearGradient id="kurta" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#14625F" /><stop offset="1" stopColor="#0E4442" />
          </linearGradient>
          <clipPath id="circle"><circle cx="100" cy="100" r="98" /></clipPath>
        </defs>
        <g clipPath="url(#circle)">
          <circle cx="100" cy="100" r="98" fill="var(--s3)" />
          {/* hair back + bun */}
          <circle cx="100" cy="40" r="17" fill="#1b1210" />
          <ellipse cx="100" cy="88" rx="50" ry="56" fill="#1b1210" />
          {/* shoulders */}
          <path d="M28 200 C34 160 64 146 100 146 C136 146 166 160 172 200 Z" fill="url(#kurta)" />
          <path d="M86 147 L100 168 L114 147" fill="none" stroke="#e8b04a" strokeWidth="2.5" />
          {/* neck */}
          <path d="M86 128 h28 v22 c-8 6 -20 6 -28 0 z" fill="#b47652" />
          {/* face */}
          <ellipse cx="100" cy="94" rx="38" ry="45" fill="url(#skin)" />
          {/* hair fringe */}
          <path d="M62 86 C62 54 84 44 100 44 C120 44 140 56 139 86 C130 70 116 62 100 62 C86 64 72 70 62 86 Z" fill="#1b1210" />
          {/* ears + earrings */}
          <ellipse cx="62" cy="98" rx="5" ry="8" fill="#b47652" />
          <ellipse cx="138" cy="98" rx="5" ry="8" fill="#b47652" />
          <circle cx="62" cy="110" r="2.6" fill="#e8b04a" /><circle cx="138" cy="110" r="2.6" fill="#e8b04a" />
          {/* brows */}
          <path d={`M78 ${80 + browLift} q8 -5 16 0`} stroke="#2a1a14" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <path d={`M106 ${80 + browLift} q8 -5 16 0`} stroke="#2a1a14" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          {/* eyes */}
          <g className="blink">
            <ellipse cx="86" cy="92" rx="6" ry="4.2" fill="#fbf4ee" />
            <ellipse cx="114" cy="92" rx="6" ry="4.2" fill="#fbf4ee" />
            <circle cx="86.5" cy="92" r="2.8" fill="#2b1a12" /><circle cx="114.5" cy="92" r="2.8" fill="#2b1a12" />
            <circle cx="87.4" cy="91" r=".9" fill="#fff" /><circle cx="115.4" cy="91" r=".9" fill="#fff" />
          </g>
          {/* bindi + nose */}
          <circle cx="100" cy="76" r="2.4" fill="#C0392B" />
          <path d="M100 96 q-3 10 -1 13 q2 1 5 0" stroke="#9b5f3f" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          {/* cheeks */}
          <ellipse cx="78" cy="108" rx="6" ry="3.5" fill="#e0866a" opacity=".35" />
          <ellipse cx="122" cy="108" rx="6" ry="3.5" fill="#e0866a" opacity=".35" />
          {/* mouth */}
          <ellipse cx="100" cy="120" rx={mouthRx} ry={mouthRy} fill="#5a1f1a" />
          {m > .15 && <ellipse cx="100" cy={120 - mouthRy * .55} rx={mouthRx * .7} ry={Math.min(2.4, mouthRy * .3)} fill="#f4ece4" />}
          <path d={`M${100 - mouthRx - 1} 120 q${mouthRx + 1} ${m > .1 ? -2 : 5} ${(mouthRx + 1) * 2} 0`} stroke="#8a3b2e" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  )
}
