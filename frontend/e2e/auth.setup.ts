import { expect, test } from '@playwright/test'

test('sign in', async ({ page }) => {
  await page.goto('/contacts')
  await expect(page).toHaveURL(/\/login/)
  await page.getByLabel('Email').fill('maya@example.com')
  await page.getByLabel('Password', { exact: true }).fill('wrong-password-1')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert').first()).toBeVisible()
  await page.getByLabel('Password', { exact: true }).fill('relay-demo-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page).not.toHaveURL(/\/login/)
  await page.context().storageState({ path: 'e2e/.auth/state.json' })
})
