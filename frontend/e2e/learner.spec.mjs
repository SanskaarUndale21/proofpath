// Learner: demo login > Home > a short check > proof page.
import { test, expect } from '@playwright/test'
import { signIn, answerOne } from './helpers.mjs'

test('learner takes a short check and sees the proof page', async ({ page }) => {
  await signIn(page, 'asha')
  await page.goto('/l')
  await expect(page).toHaveURL(/\/l$/)
  await expect(page.locator('.app-body h1, .app-body h2').first()).toBeVisible()

  await page.goto('/l/challenge?mode=quiz')
  await page.locator('.ic-mode').nth(1).click()
  await page.locator('button.btn.block').last().click()
  const done = page.getByText(/what changed/i).first()
  for (let i = 0; i < 40; i++) {
    if (await done.isVisible().catch(() => false)) break
    await page.locator('.card').first().waitFor({ state: 'visible' })
    await page.waitForTimeout(400)
    if (await done.isVisible().catch(() => false)) break
    await answerOne(page)
    await page.waitForTimeout(300)
  }
  await expect(done).toBeVisible({ timeout: 30_000 })

  await page.goto('/l/proof')
  await expect(page).toHaveURL(/\/l\/proof/)
  await expect(page.locator('.app-body h1, .app-body h2').first()).toBeVisible()
})

test('learner can report a question', async ({ page }) => {
  await signIn(page, 'imran')
  await page.goto('/l/challenge?mode=quiz')
  await page.locator('.ic-mode').nth(1).click()
  await page.locator('button.btn.block').last().click()
  await page.getByRole('button', { name: 'Report this question' }).click()
  await page.getByLabel('The question is unclear').check()
  await page.getByRole('button', { name: 'Send report' }).click()
  await expect(page.getByText('Our team will check this question')).toBeVisible()
})
