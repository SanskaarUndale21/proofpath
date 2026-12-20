'use client'
// Gentle page transition: on every route change the page fades up 6px (220 ms, transform and opacity, Web Animations
// API, no remount). Full page loads also cross fade where the browser supports cross document View Transitions
// (see @view-transition in viz.css). Reduced motion: nothing. Props: { selector } of the element to animate.
import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { reducedMotion } from './motion'
import './viz.css'

export default function PageEnter({ selector = '.app-body' }) {
  const path = usePathname()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (reducedMotion()) return
    const el = document.querySelector(selector)
    el?.animate?.([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' })
  }, [path, selector])
  return null
}
