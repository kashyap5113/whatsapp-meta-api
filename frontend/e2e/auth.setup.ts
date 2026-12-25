import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Uses your own local sign-in when backend/.env sets one.
if (existsSync('../backend/.env')) process.loadEnvFile('../backend/.env')

test('sign in', async ({ page }) => {
  await page.goto('/contacts')
  await expect(page).toHaveURL(/\/login/)
  await page.getByLabel('Email or username').fill(process.env.DEMO_USERNAME || 'maya@example.com')
  await page.getByLabel('Password', { exact: true }).fill('wrong-password-1')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert').first()).toBeVisible()
  await page.getByLabel('Password', { exact: true }).fill(process.env.DEMO_PASSWORD || 'relay-demo-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page).not.toHaveURL(/\/login/)
  await page.context().storageState({ path: 'e2e/.auth/state.json' })
})
