'use client'
// The proof seal: a 3D attestation stamp. Eight skill nodes from different fields orbit it.
// On load each node links to the seal and turns proven, then the tick is pressed into the seal.
// Loaded only in the browser (next/dynamic, ssr false). Colors come from the theme CSS variables.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { FIELDS } from './fields'

const R = 2.7          // orbit radius
const TILT = -1.18     // orbit plane tilt, seen as an ellipse
const INNER = 1.72     // where the link lines meet the seal
const N = FIELDS.length

const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x)
const easeOut = x => 1 - Math.pow(1 - x, 3)
const easeInOut = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

// Intro timeline, in seconds.
const T_APPEAR = i => 0.35 + i * 0.09
const T_PROVE = i => 1.25 + i * 0.13
const T_TICK = 2.4
const T_STAMP = 2.95
export const INTRO_END = 3.4

function readColors() {
  const cs = getComputedStyle(document.documentElement)
  const g = (n, d) => cs.getPropertyValue(n).trim() || d
  // Marker: ink coin, lime face, ink tick; nodes turn lime when proven. Solid hex tokens only (three.js cannot parse rgba).
  return {
    ac: g('--tx', '#121211'), plate: g('--mk', '#D4FF3A'), onmk: g('--onmk', '#121211'),
    s1: g('--s1', '#F9F6EE'), line2: g('--line2', '#B3AC97'), ok: g('--mk', '#D4FF3A'), link: g('--tx', '#121211'),
  }
}

function useThemeColors() {
  const [c, setC] = useState(readColors)
  useEffect(() => {
    const mo = new MutationObserver(() => setC(readColors()))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])
  return c
}

function FitCamera() {
  const { camera, size } = useThree()
  useEffect(() => {
    const a = size.width / Math.max(1, size.height)
    camera.position.set(0, 0, Math.min(19, Math.max(5.0, 8.4 / a) / (2 * Math.tan((35 / 2) * Math.PI / 180))))
    camera.updateProjectionMatrix()
  }, [camera, size])
  return null
}

// One face of the seal: pale plate, raised dashed ring and the tick, as on the logo mark.
function SealFace({ c, tickRef, capRefs, flip }) {
  const tick = useMemo(() => {
    const p = [[-0.75, -0.35], [-0.35, 0], [-0.05, -0.25], [0.65, 0.55]].map(([x, y]) => new THREE.Vector3(x * 1.05, y * 1.05, 0))
    const path = new THREE.CurvePath()
    for (let i = 0; i < 3; i++) path.add(new THREE.LineCurve3(p[i], p[i + 1]))
    return { geo: new THREE.TubeGeometry(path, 48, 0.12, 8, false), pts: p, fr: [0, 0.268, 0.465, 1] }
  }, [])
  const dashes = useMemo(() => {
    const arr = []
    for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; arr.push([Math.cos(a) * 1.13, Math.sin(a) * 1.13, a]) }
    return arr
  }, [])
  return (
    <group rotation={[0, flip ? Math.PI : 0, 0]}>
      <mesh position={[0, 0, 0.135]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[1.36, 1.36, 0.02, 48]} />
        <meshBasicMaterial color={c.plate} />
      </mesh>
      <mesh position={[0, 0, 0.15]}>
        <torusGeometry args={[1.48, 0.1, 10, 72]} />
        <meshToonMaterial color={c.ac} />
      </mesh>
      {dashes.map(([x, y, a], i) => (
        <mesh key={i} position={[x, y, 0.16]} rotation={[0, 0, a + Math.PI / 2]}>
          <boxGeometry args={[0.1, 0.045, 0.05]} />
          <meshBasicMaterial color={c.onmk} />
        </mesh>
      ))}
      <group position={[0, 0, 0.2]}>
        <mesh ref={tickRef} geometry={tick.geo}>
          <meshBasicMaterial color={c.onmk} />
        </mesh>
        {tick.pts.map((p, i) => (
          <mesh key={i} position={p} ref={el => { capRefs.current[i] = el; if (el) el.userData.fr = tick.fr[i] }}>
            <sphereGeometry args={[0.12, 12, 8]} />
            <meshBasicMaterial color={c.onmk} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

function Scene({ ctl, reduced, onReady, labelRefs }) {
  const c = useThemeColors()
  const { invalidate } = useThree()
  const root = useRef(), seal = useRef(), orbit = useRef(), lines = useRef()
  const nodeRefs = useRef([])
  const { camera, size } = useThree()
  const tickA = useRef(), tickB = useRef(), capsA = useRef([]), capsB = useRef([])
  const t = useRef(reduced ? 99 : 0)
  const ready = useRef(false)
  const tmp = useMemo(() => new THREE.Vector3(), [])

  const col = useMemo(() => ({ un: new THREE.Color(c.line2), ok: new THREE.Color(c.ok), link: new THREE.Color(c.link), node: new THREE.Color(c.s1) }), [c])

  const nodes = useMemo(() => FIELDS.map((f, i) => {
    const a = (i / N) * Math.PI * 2 + 0.3
    return { ...f, pos: new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0), inner: new THREE.Vector3(Math.cos(a) * INNER, Math.sin(a) * INNER, 0) }
  }), [])

  const nodeMats = useMemo(() => nodes.map(() => new THREE.MeshToonMaterial()), [nodes])

  const lineObj = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3))
    const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 })
    return new THREE.LineSegments(g, m)
  }, [])

  const ringObj = useMemo(() => {
    const pts = []
    for (let i = 0; i < 128; i++) { const a = (i / 128) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0)) }
    const g = new THREE.BufferGeometry().setFromPoints(pts)
    return new THREE.LineLoop(g, new THREE.LineDashedMaterial({ dashSize: 0.08, gapSize: 0.1, transparent: true, opacity: 0.7 }))
  }, [])
  useEffect(() => { ringObj.computeLineDistances() }, [ringObj])
  useEffect(() => { ringObj.material.color.set(c.line2) }, [c, ringObj])

  useEffect(() => () => { lineObj.geometry.dispose(); lineObj.material.dispose(); ringObj.geometry.dispose(); ringObj.material.dispose(); nodeMats.forEach(m => m.dispose()) }, [lineObj, ringObj, nodeMats])

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 20)
    if (reduced && t.current < 99) t.current = 99
    t.current += dt
    const T = t.current

    // Seal entrance, then the stamp press.
    const u0 = easeOut(clamp01(T / 0.9))
    const us = clamp01((T - T_STAMP) / 0.4)
    const press = Math.sin(Math.PI * us)
    if (seal.current) {
      const sway = reduced ? 0 : Math.sin(state.clock.elapsedTime * 0.45) * 0.1
      seal.current.scale.setScalar((0.72 + 0.28 * u0) * (1 + 0.05 * press))
      seal.current.position.z = -0.25 * press
      seal.current.rotation.y = (1 - u0) * -1.5 + sway
    }

    // Tick drawn into both faces.
    const tp = easeInOut(clamp01((T - T_TICK) / 0.5))
    for (const tk of [tickA.current, tickB.current]) if (tk) tk.geometry.setDrawRange(0, Math.floor(tp * 48) * 48)
    for (const caps of [capsA.current, capsB.current]) caps.forEach(m => { if (m) m.visible = tp > 0 && tp >= m.userData.fr - 0.001 })

    // Orbit: nodes appear, link to the seal, then turn proven one after another.
    if (orbit.current && !reduced) orbit.current.rotation.z += dt * 0.06
    const pos = lineObj.geometry.attributes.position, colr = lineObj.geometry.attributes.color
    nodes.forEach((n, i) => {
      const a = easeOut(clamp01((T - T_APPEAR(i)) / 0.45))
      const k = clamp01((T - T_PROVE(i)) / 0.3)
      const m = nodeRefs.current[i]
      if (m) {
        m.scale.setScalar(Math.max(0.0001, a * (1 + 0.35 * Math.sin(Math.PI * k))))
        m.rotation.x += dt * 0.6; m.rotation.y += dt * 0.4
        nodeMats[i].color.copy(col.node).lerp(col.ok, k)
        m.getWorldPosition(tmp)
      }
      tmp2.copy(n.pos).lerp(n.inner, a)
      pos.setXYZ(i * 2, n.pos.x, n.pos.y, 0)
      pos.setXYZ(i * 2 + 1, tmp2.x, tmp2.y, 0)
      tmpC.copy(col.un).lerp(col.link, k)
      colr.setXYZ(i * 2, tmpC.r, tmpC.g, tmpC.b)
      colr.setXYZ(i * 2 + 1, tmpC.r, tmpC.g, tmpC.b)
      const el = labelRefs.current[i]
      if (el) {
        const behind = tmp.z < -0.4
        el.style.opacity = String(a * (behind ? 0.18 : 1))
        tmp.project(camera)
        el.style.transform = `translate(${((tmp.x + 1) / 2) * size.width}px, ${((1 - tmp.y) / 2) * size.height}px) translate(-50%, 12px)`
        el.style.zIndex = behind ? '0' : '2'
        if (k > 0.5 && !el.dataset.p) el.dataset.p = '1'
      }
    })
    pos.needsUpdate = true; colr.needsUpdate = true

    // Drag with inertia, pointer parallax, keyboard nudges.
    if (!ctl.dragging) {
      ctl.ry += ctl.vy; ctl.rx += ctl.vx
      ctl.vy *= 0.93; ctl.vx *= 0.9
      ctl.rx *= 0.965
    }
    ctl.rx = Math.max(-0.7, Math.min(0.7, ctl.rx))
    if (!reduced) { ctl.spx += (ctl.px - ctl.spx) * 0.05; ctl.spy += (ctl.py - ctl.spy) * 0.05 }
    if (root.current) {
      root.current.rotation.x = 0.08 + ctl.rx + ctl.spy * 0.12
      root.current.rotation.y = -0.32 + ctl.ry + ctl.spx * 0.18
    }

    if (!ready.current) { ready.current = true; requestAnimationFrame(() => onReady?.()) }
    const moving = Math.abs(ctl.vy) > 1e-4 || Math.abs(ctl.vx) > 1e-4 || Math.abs(ctl.rx) > 1e-3 || ctl.dragging
    if (reduced && moving) invalidate()
  })

  return (
    <>
      <FitCamera />
      <ambientLight intensity={1.1} />
      <directionalLight position={[-4, 5, 6]} intensity={2.2} />
      <directionalLight position={[5, -2, 3]} intensity={0.6} />
      <group ref={root}>
        <group ref={seal}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[1.62, 1.62, 0.26, 64]} />
            <meshToonMaterial color={c.ac} />
          </mesh>
          <SealFace c={c} tickRef={tickA} capRefs={capsA} />
          <SealFace c={c} tickRef={tickB} capRefs={capsB} flip />
        </group>
        <group rotation={[TILT, 0, 0]}>
          <group ref={orbit}>
            <primitive object={ringObj} />
            <primitive object={lineObj} />
            {nodes.map((n, i) => (
              <group key={n.id} position={n.pos}>
                <mesh ref={el => (nodeRefs.current[i] = el)} material={nodeMats[i]}>
                  <boxGeometry args={[0.27, 0.27, 0.27]} />
                  <lineSegments geometry={EDGES}><lineBasicMaterial color={c.ac} /></lineSegments>
                </mesh>
              </group>
            ))}
          </group>
        </group>
      </group>
    </>
  )
}
const EDGES = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.27, 0.27, 0.27))
const tmp2 = new THREE.Vector3()
const tmpC = new THREE.Color()

export default function Hero3D({ onReady }) {
  const wrap = useRef()
  const ctl = useRef({ rx: 0, ry: 0, vx: 0, vy: 0, px: 0, py: 0, spx: 0, spy: 0, dragging: false, lx: 0, ly: 0 }).current
  const [reduced, setReduced] = useState(false)
  const [active, setActive] = useState(true)
  const inv = useRef(null)
  const labels = useRef([])

  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const r = () => setReduced(mq.matches); r()
    mq.addEventListener('change', r)
    let onScreen = true
    const upd = () => setActive(onScreen && document.visibilityState === 'visible')
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; upd() }, { threshold: 0.01 })
    if (wrap.current) io.observe(wrap.current)
    document.addEventListener('visibilitychange', upd)
    const move = e => { ctl.px = (e.clientX / innerWidth) * 2 - 1; ctl.py = (e.clientY / innerHeight) * 2 - 1 }
    addEventListener('pointermove', move, { passive: true })
    return () => { mq.removeEventListener('change', r); io.disconnect(); document.removeEventListener('visibilitychange', upd); removeEventListener('pointermove', move) }
  }, [ctl])

  const kick = () => inv.current?.()
  const down = e => { ctl.dragging = true; ctl.lx = e.clientX; ctl.ly = e.clientY; ctl.vx = ctl.vy = 0; e.currentTarget.setPointerCapture?.(e.pointerId); kick() }
  const drag = e => {
    if (!ctl.dragging) return
    const dx = e.clientX - ctl.lx, dy = e.clientY - ctl.ly
    ctl.lx = e.clientX; ctl.ly = e.clientY
    ctl.ry += dx * 0.01; ctl.rx += dy * 0.006
    ctl.vy = dx * 0.01; ctl.vx = dy * 0.004
    kick()
  }
  const up = () => { ctl.dragging = false; kick() }
  const key = e => {
    const m = { ArrowLeft: [0, -0.06], ArrowRight: [0, 0.06], ArrowUp: [-0.04, 0], ArrowDown: [0.04, 0] }[e.key]
    if (!m) return
    e.preventDefault(); ctl.vx += m[0]; ctl.vy += m[1]; kick()
  }

  return (
    <div ref={wrap} className="lp-gl" tabIndex={0} role="img"
      aria-label="A 3D proof seal. Eight skills from different fields link to it and turn proven. Drag or use arrow keys to turn it."
      onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      <Canvas dpr={[1, 1.5]} flat frameloop={active ? (reduced ? 'demand' : 'always') : 'never'}
        camera={{ fov: 35, position: [0, 0, 11.2], near: 0.1, far: 60 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        onCreated={({ invalidate }) => { inv.current = invalidate }}>
        <Scene ctl={ctl} reduced={reduced} onReady={onReady} labelRefs={labels} />
      </Canvas>
      {FIELDS.map((f, i) => (
        <div key={f.id} className="lp-node" ref={el => (labels.current[i] = el)} style={{ opacity: 0 }} aria-hidden="true">
          <f.Icon size={14} strokeWidth={2} aria-hidden="true" /><span>{f.short}</span>
        </div>
      ))}
    </div>
  )
}
