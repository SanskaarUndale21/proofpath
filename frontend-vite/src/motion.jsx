// Animation toolkit on framer-motion (LazyMotion, domAnimation only). Owner: P4.
import { useEffect, useRef, useState } from 'react'
import { LazyMotion, domAnimation, m, useInView, animate, useMotionValue, useSpring, useReducedMotion, useScroll } from 'framer-motion'

export { m, useReducedMotion }
export const EASE = [0.2, 0.8, 0.2, 1]
export const MotionRoot = ({ children }) => <LazyMotion features={domAnimation}>{children}</LazyMotion>

// Fade + rise when scrolled into view.
export function Reveal({ children, delay = 0, y = 28, as = 'div', className, style, once = true }) {
  const Tag = m[as] || m.div
  return (
    <Tag className={className} style={style} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, margin: '0px 0px -80px 0px' }} transition={{ duration: 0.7, delay, ease: EASE }}>{children}</Tag>
  )
}

export const stagger = (gap = 0.08, delay = 0) => ({ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } })
export const item = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } } }

export function Stagger({ children, className, gap = 0.08, delay = 0, as = 'div' }) {
  const Tag = m[as] || m.div
  return <Tag className={className} variants={stagger(gap, delay)} initial="hidden" whileInView="show" viewport={{ once: true, margin: '0px 0px -60px 0px' }}>{children}</Tag>
}
export const Item = ({ children, className, as = 'div', ...r }) => { const Tag = m[as] || m.div; return <Tag className={className} variants={item} {...r}>{children}</Tag> }

// Animated number.
export function CountUp({ to, suffix = '', prefix = '', duration = 1.6 }) {
  const ref = useRef(null), inView = useInView(ref, { once: true }), [v, setV] = useState(0), reduce = useReducedMotion()
  useEffect(() => {
    if (!inView) return
    if (reduce) { setV(to); return }
    const c = animate(0, to, { duration, ease: EASE, onUpdate: x => setV(Math.round(x)) })
    return () => c.stop()
  }, [inView, to]) // eslint-disable-line
  return <span ref={ref}>{prefix}{v}{suffix}</span>
}

// 3D tilt that follows the pointer.
export function Tilt({ children, max = 10, className, style }) {
  const rx = useSpring(useMotionValue(0), { stiffness: 140, damping: 16 }), ry = useSpring(useMotionValue(0), { stiffness: 140, damping: 16 })
  const reduce = useReducedMotion()
  const move = e => {
    if (reduce) return
    const r = e.currentTarget.getBoundingClientRect()
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 2 * max); rx.set(-((e.clientY - r.top) / r.height - 0.5) * 2 * max)
  }
  const leave = () => { rx.set(0); ry.set(0) }
  return <m.div className={className} style={{ ...style, rotateX: rx, rotateY: ry, transformStyle: 'preserve-3d' }} onPointerMove={move} onPointerLeave={leave}>{children}</m.div>
}

// Button wrapper that is gently pulled toward the cursor.
export function Magnetic({ children, strength = 0.25 }) {
  const x = useSpring(useMotionValue(0), { stiffness: 200, damping: 15 }), y = useSpring(useMotionValue(0), { stiffness: 200, damping: 15 })
  const reduce = useReducedMotion()
  return (
    <m.div style={{ x, y, display: 'inline-block' }}
      onPointerMove={e => { if (reduce) return; const r = e.currentTarget.getBoundingClientRect(); x.set((e.clientX - r.left - r.width / 2) * strength); y.set((e.clientY - r.top - r.height / 2) * strength) }}
      onPointerLeave={() => { x.set(0); y.set(0) }}>{children}</m.div>
  )
}

// Cursor spotlight: put onPointerMove={spot} and className="spot" on a card.
export const spot = e => {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', e.clientX - r.left + 'px'); e.currentTarget.style.setProperty('--my', e.clientY - r.top + 'px')
}

// Word by word headline reveal (masked slide up).
export function Words({ text, className, delay = 0, classFor }) {
  return (
    <>{text.split(' ').map((w, i) => (
      <span className={'w ' + (classFor?.(i) || '')} key={i}><m.span initial={{ y: '110%' }} animate={{ y: 0 }} transition={{ duration: 0.8, delay: delay + i * 0.07, ease: EASE }}>{w}&nbsp;</m.span></span>
    ))}</>
  )
}

export function ScrollBar() {
  const { scrollYProgress } = useScroll()
  const x = useSpring(scrollYProgress, { stiffness: 120, damping: 24 })
  return <m.div className="scrollbar" style={{ scaleX: x }} />
}
