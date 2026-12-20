// Shared e2e helpers: sign in a seeded demo account (PIN 1234) through the API and hand the token to the web app,
// the same way the login page does (localStorage pp_token / pp_user).
import { expect } from '@playwright/test'

export async function signIn(page, handle, pin = '1234') {
  const r = await page.request.post('/api/auth/login', { data: { handle, pin } })
  expect(r.ok(), `login ${handle}: ${r.status()}`).toBeTruthy()
  const { token, user } = await r.json()
  const home = user.role === 'recruiter' ? '/r' : user.role === 'admin' ? '/admin' : '/l'
  // the first page a cold dev server compiles can be slow enough for the session check to give up; set the token and retry
  for (let k = 0; k < 3; k++) {
    await page.goto('/')
    await page.evaluate(([tk, u]) => {
      localStorage.setItem('pp_token', JSON.stringify(tk))
      localStorage.setItem('pp_user', JSON.stringify(u))
      localStorage.setItem('pp_lang', 'en')
      for (const r of ['learner', 'recruiter', 'admin']) localStorage.setItem('pp_guide_' + r, '1')   // skip the first-run tour
    }, [token, user])
    await page.goto(home)
    await page.waitForTimeout(2500)
    if (!/\/login/.test(page.url())) break
  }
  await expect(page).not.toHaveURL(/\/login/)
  return { token, user, auth: { Authorization: 'Bearer ' + token } }
}

// Answer whatever challenge item is on screen with a plausible input. Returns false when no item is showing.
export async function answerOne(page) {
  const card = page.locator('.card').first()
  const opt = page.locator('button.opt:enabled')
  if (await opt.count()) { await opt.first().click(); return true }
  const pline = page.locator('button.pline:not(.placed)')
  if (await pline.count()) {
    while (await pline.count()) await pline.first().click()
    await page.getByRole('button', { name: /^check$/i }).click(); return true
  }
  const tap = page.locator('tr.tap, .codeline.tap')
  if (await tap.count()) { await tap.first().click(); await card.getByRole('button', { name: /^check$/i }).click(); return true }
  const input = card.locator('input[inputmode="text"]')
  if (await input.count()) { await input.fill('0'); await input.press('Enter'); return true }
  const ta = card.locator('textarea')
  if (await ta.count()) {
    await ta.fill('I would first ask what the user needs, check the data, try a small fix and test it before sharing.')
    await card.getByRole('button', { name: /submit/i }).click(); return true
  }
  const any = card.locator('button.btn:enabled').last()
  if (await any.count()) { await any.click(); return true }
  return false
}
