// Recruiter: demo login > create job > see applicants > open applicant > move stage.
import { test, expect } from '@playwright/test'
import { signIn } from './helpers.mjs'

test('recruiter creates a job in the builder', async ({ page }) => {
  const { auth } = await signIn(page, 'rao')
  await page.goto('/r/jobs/new')
  await page.locator('#pj-role').selectOption('J01')
  await page.locator('#pj-title').fill('E2E support trainee')
  await page.locator('#pj-loc').fill('Hubballi')
  const dl = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)
  await page.locator('#pj-dl').fill(dl)
  for (let i = 0; i < 4; i++) {
    await page.locator('.pj-nav button.btn:not(.ghost)').first().click()
    await page.waitForTimeout(500)
  }
  await page.getByRole('button', { name: /^publish/i }).first().click()
  await expect(page).toHaveURL(/\/r\/job\?id=/, { timeout: 30_000 })
  await expect(page.getByText('E2E support trainee').first()).toBeVisible()
  // clean up: cancel the test job so it never shows in the demo feed or job lists
  const jid = new URL(page.url()).searchParams.get('id')
  const r = await page.request.post(`/api/hire/jobs/${jid}/close`, { headers: auth, data: { reason: 'cancelled' } })
  expect(r.ok(), `close test job: ${r.status()}`).toBeTruthy()
})

test('recruiter sees applicants, opens one and moves a stage', async ({ page }) => {
  const { auth } = await signIn(page, 'rao')
  const jobs = await (await page.request.get('/api/hire/jobs?status=open', { headers: auth })).json()
  const job = jobs.items.find(j => (j.counts?.total || j.applicants || 0) > 0) || jobs.items[0]
  const apps = await (await page.request.get(`/api/hire/jobs/${job.id}/apps`, { headers: auth })).json()
  const app = apps.items.find(a => a.stage === 'applied') || apps.items.find(a => a.stage === 'review') || apps.items.find(a => (a.allowed || []).some(s => s !== 'not_now'))
  expect(app, 'a seeded applicant').toBeTruthy()

  await page.goto(`/r/job?id=${job.id}`)
  await expect(page.getByText(job.title).first()).toBeVisible()
  await expect(page.getByText(app.alias).first()).toBeVisible()

  await page.goto(`/r/applicant?id=${app.id}`)
  await expect(page.getByText(app.alias).first()).toBeVisible()

  // move with the same call the board uses, then check the stored stage
  // opening an applied applicant moves them to review, so read the current state again
  const cur = (await (await page.request.get(`/api/hire/jobs/${job.id}/apps`, { headers: auth })).json()).items.find(a => a.id === app.id)
  // forward moves come from the server (lite.allowed); moving back would need a reason
  const ORDER = ['applied', 'review', 'interview', 'shortlisted', 'panel', 'offer', 'hired']
  const to = (cur.allowed || []).find(s => ORDER.indexOf(s) > ORDER.indexOf(cur.stage))
  test.skip(!to, 'no forward move from this stage')
  let r = await page.request.post(`/api/hire/apps/${app.id}/stage`, { headers: auth, data: { to } })
  expect(r.ok(), await r.text()).toBeTruthy()
  const after = await (await page.request.get(`/api/hire/apps/${app.id}`, { headers: auth })).json()
  expect(after.app?.stage || after.stage).toBe(to)
  await page.reload()
  await expect(page.getByText(app.alias).first()).toBeVisible()
})
