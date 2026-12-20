// Public pages load without signing in.
import { test, expect } from '@playwright/test'

const PAGES = [
  ['/', /ProofPath/i],
  ['/how', null],
  ['/fairness', null],
  ['/verify', null],
  ['/impact', /Skills proven, people hired/i],
  ['/login', null],
]

for (const [path, text] of PAGES) {
  test(`public page ${path} loads`, async ({ page }) => {
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    const res = await page.goto(path)
    expect(res.status()).toBeLessThan(400)
    await expect(page.locator('h1, .display').first()).toBeVisible()
    if (text) await expect(page.getByText(text).first()).toBeVisible()
    expect(errors, errors.join('\n')).toEqual([])
  })
}

test('impact page shows aggregate numbers', async ({ page }) => {
  await page.goto('/impact')
  await expect(page.getByText('Learners verified')).toBeVisible()
  await expect(page.getByText('Median time to hire')).toBeVisible()
})

test('api health reports providers', async ({ request }) => {
  const r = await request.get('/api/health')
  expect(r.ok()).toBeTruthy()
  const j = await r.json()
  for (const k of ['db', 'llm', 'tts', 'stt']) expect(j.checks[k]).toBeTruthy()
})
