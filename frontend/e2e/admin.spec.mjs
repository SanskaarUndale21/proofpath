// Admin console: demo admin sees the overview, the content list and the plan page of a recruiter stays in test mode.
import { test, expect } from '@playwright/test'
import { signIn } from './helpers.mjs'

test('admin console loads overview and content', async ({ page }) => {
  await signIn(page, 'admin')
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await expect(page.getByText('Learner funnel')).toBeVisible()
  await page.goto('/admin/content')
  await expect(page.getByText('I001').first()).toBeVisible()
})

test('a learner cannot open the admin API', async ({ page }) => {
  const { auth } = await signIn(page, 'asha')
  const r = await page.request.get('/api/admin/overview', { headers: auth })
  expect(r.status()).toBe(403)
})

test('billing page shows test mode', async ({ page }) => {
  await signIn(page, 'rao')
  await page.goto('/r/me/billing')
  await expect(page.getByText('Test mode, no real payment').first()).toBeVisible()
})
