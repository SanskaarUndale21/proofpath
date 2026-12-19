'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
export default function Moved() { const r = useRouter(); useEffect(() => { r.replace('/l/proof') }, []); return null }
