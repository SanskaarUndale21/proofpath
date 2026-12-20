'use client'
// Loading placeholders shaped like the content they stand for (home, rows, credential, summary). A soft light
// sweeps across them (transform only); reduced motion: still.
import { useT } from '@/lib/i18n'
import './viz.css'

const B = ({ w = '100%', h = 12, r = 6, style, className = '' }) => <span className={'vz-sk ' + className} style={{ width: w, height: h, borderRadius: r, ...style }} />

function Wrap({ children, className = '' }) {
  const t = useT()
  return <div className={'vz-skw ' + className} aria-busy="true" aria-label={t('vz.loading')}>{children}</div>
}

export function SkelHome() {
  return (
    <Wrap className="vz-skhome">
      <div className="vz-skrow"><div style={{ flex: 1 }}><B w="38%" h={44} r={8} /><B w="52%" h={14} style={{ marginTop: 12 }} /></div><B w={112} h={112} r={999} /></div>
      <div className="vz-skcard"><B w="24%" /><div className="vz-skrow" style={{ marginTop: 14 }}>{[0, 1, 2, 3, 4].map(i => <B key={i} h={34} r={8} />)}</div></div>
      <div className="vz-skcard tall"><B w="30%" /><B w="62%" h={36} r={8} style={{ marginTop: 14 }} /><B w="40%" style={{ marginTop: 12 }} /><B w={150} h={44} r={8} style={{ marginTop: 22 }} /></div>
    </Wrap>
  )
}

export function SkelRows({ n = 4 }) {
  return (
    <Wrap>
      <div className="vz-skcard flush">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="vz-skline">
            <B w={18} h={18} r={4} />
            <div style={{ flex: 1 }}><B w="32%" h={14} /><B w="22%" h={10} style={{ marginTop: 8 }} /><B w="46%" h={8} style={{ marginTop: 8 }} /></div>
            <B w={42} h={30} r={6} /><B w={86} h={32} r={6} />
          </div>
        ))}
      </div>
    </Wrap>
  )
}

export function SkelCred() {
  return (
    <Wrap className="vz-skcred">
      <div className="vz-skcard"><div className="vz-skrow"><B w="40%" /><B w={56} h={56} r={999} /></div>
        <B w="55%" h={26} r={6} style={{ marginTop: 8 }} /><B w={220} h={220} r={12} style={{ margin: '18px auto 0', display: 'block' }} />
        <B w="70%" h={30} r={6} style={{ margin: '16px auto 0', display: 'block' }} /></div>
    </Wrap>
  )
}

export function SkelSummary() {
  return (
    <Wrap>
      <div className="vz-skcard"><div className="vz-skrow"><B w={110} h={110} r={999} /><B w={110} h={110} r={999} />
        <div style={{ flex: 1 }}><B w="70%" h={18} /><B w="30%" style={{ marginTop: 14 }} /><B w="50%" style={{ marginTop: 12 }} /><B w="44%" style={{ marginTop: 10 }} /></div></div></div>
    </Wrap>
  )
}
