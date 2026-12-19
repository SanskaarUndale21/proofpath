'use client'
import { Guard } from '@/lib/auth'
export default function RecruiterLayout({ children }) { return <Guard role="recruiter">{children}</Guard> }
