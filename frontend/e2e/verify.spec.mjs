// Verify a credential by its short code (public, no login).
import { test, expect } from '@playwright/test'
import { signIn } from './helpers.mjs'

test('verify a credential by code', async ({ page, request }) => {
  const { user, auth } = await signIn(page, 'asha')
  const creds = await (await request.get(`/api/learners/${user.learner_id}/credentials`, { headers: auth })).json()
  const list = Array.isArray(creds) ? creds : creds.items || []
  expect(list.length, 'asha has a seeded credential').toBeGreaterThan(0)
  const cid = list[list.length - 1].id || list[list.length - 1].credential_id
  const code = (await (await request.get(`/api/credentials/${encodeURIComponent(cid)}/code`, { headers: auth })).json()).code
  await page.evaluate(() => localStorage.clear())
  await page.goto('/verify')
  const input = page.locator('input').first()
  await input.fill(code)
  await input.press('Enter')
  await expect(page.getByText(/valid|verified|genuine/i).first()).toBeVisible({ timeout: 20_000 })
})
