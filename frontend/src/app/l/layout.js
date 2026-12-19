'use client'
import { Guard } from '@/lib/auth'
export default function LearnerLayout({ children }) { return <Guard role="learner">{children}</Guard> }
