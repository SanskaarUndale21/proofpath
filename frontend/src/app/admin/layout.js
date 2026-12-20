'use client'
// Admin console (role admin only): overview and analytics, content, flagged questions, org verification, users, audit log.
import { Guard } from '@/lib/auth'
import AdminFrame from '@/components/ops/admin/Frame'

export default function AdminLayout({ children }) {
  return <Guard role="admin"><AdminFrame>{children}</AdminFrame></Guard>
}
