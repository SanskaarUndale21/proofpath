// three.js hero: a living field of points that rolls like a wave and ripples around the cursor.
// Loaded lazily, only on capable screens (see canRender3D). Owner: P4.
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

const VERT = `
uniform float uTime; uniform vec2 uMouse; uniform float uSize;
varying float vH; varying float vD;
void main() {
  vec3 p = position;
  float w = sin(p.x * .55 + uTime * .8) * .45 + sin(p.y * .7 - uTime * .6) * .4 + sin((p.x + p.y) * .3 + uTime * .5) * .5;
  float d = distance(p.xy, uMouse);
  float ripple = exp(-d * .45) * sin(d * 2.4 - uTime * 4.) * .9;
  p.z += w + ripple;
  vH = (w + ripple) * .5 + .5; vD = d;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_PointSize = uSize * (1. + ripple * .6) * (14. / -mv.z);
  gl_Position = projectionMatrix * mv;
}`
const FRAG = `
uniform vec3 uA; uniform vec3 uB; uniform float uAlpha;
varying float vH; varying float vD;
void main() {
  vec2 c = gl_PointCoord - .5; float r = length(c); if (r > .5) discard;
  vec3 col = mix(uA, uB, clamp(vH, 0., 1.));
  float a = smoothstep(.5, .1, r) * uAlpha * (.35 + vH * .65);
  gl_FragColor = vec4(col, a);
}`

export default function HeroScene({ dark }) {
  const ref = useRef(null), uniforms = useRef(null)
  useEffect(() => {
    const el = ref.current
    const renderer = new THREE.WebGLRenderer({ canvas: el, alpha: true, antialias: false, powerPreference: 'low-power' })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(45, 1, .1, 100)
    cam.position.set(0, -9, 9); cam.lookAt(0, 0, 0)
    const N = 110, S = 0.42, pos = new Float32Array(N * N * 3)
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const k = (i * N + j) * 3; pos[k] = (i - N / 2) * S; pos[k + 1] = (j - N / 2) * S; pos[k + 2] = 0 }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const u = { uTime: { value: 0 }, uMouse: { value: new THREE.Vector2(99, 99) }, uSize: { value: 2.4 }, uAlpha: { value: 0.9 }, uA: { value: new THREE.Color('#1A5E63') }, uB: { value: new THREE.Color('#DDA15E') } }
    uniforms.current = u
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false })
    scene.add(new THREE.Points(geo, mat))

    const size = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix() }
    size(); const ro = new ResizeObserver(size); ro.observe(el)
    const target = new THREE.Vector2(99, 99), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3()
    const onMove = e => {
      const r = el.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = -((e.clientY - r.top) / r.height) * 2 + 1
      ray.setFromCamera({ x, y }, cam); if (ray.ray.intersectPlane(plane, hit)) target.set(hit.x, hit.y)
    }
    addEventListener('pointermove', onMove)

    let raf, vis = true, t0 = performance.now()
    const io = new IntersectionObserver(([e]) => { vis = e.isIntersecting }, { threshold: 0 }); io.observe(el)
    const tick = () => {
      raf = requestAnimationFrame(tick)
      if (!vis || document.hidden) return
      u.uTime.value = (performance.now() - t0) / 1000
      u.uMouse.value.lerp(target, 0.08)
      renderer.render(scene, cam)
    }
    tick()
    return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', onMove); ro.disconnect(); io.disconnect(); geo.dispose(); mat.dispose(); renderer.dispose() }
  }, [])
  useEffect(() => {
    const u = uniforms.current; if (!u) return
    u.uA.value.set(dark ? '#5FBCC1' : '#1A5E63'); u.uB.value.set(dark ? '#EBB97E' : '#DDA15E'); u.uAlpha.value = dark ? 0.85 : 0.9
  }, [dark])
  return <canvas ref={ref} className="hero-canvas" aria-hidden="true" />
}
