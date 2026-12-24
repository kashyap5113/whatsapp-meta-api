import { expect, test } from '@playwright/test'
import { ROUTES, visit } from './pages'

for (const route of ROUTES) test(`mobile ${route}`, ({ page }) => visit(page, route))

test('inbox opens on the list, then a chat, then back', async ({ page }) => {
  await page.goto('/inbox')
  await page.getByRole('link', { name: /Omar Haddad/ }).first().click()
  await expect(page.getByRole('log')).toBeVisible()
  await page.getByRole('link', { name: 'Back to conversations' }).click()
  await expect(page.getByPlaceholder('Search conversations')).toBeVisible()
})
