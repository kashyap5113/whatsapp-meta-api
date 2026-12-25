import { expect, type Page } from '@playwright/test'

export const ROUTES = ['/', '/inbox', '/contacts', '/groups', '/campaigns', '/campaigns/new', '/templates', '/templates/new', '/automations', '/automations/new', '/scheduled', '/analytics', '/media', '/team', '/accounts', '/developers', '/settings', '/settings/messages', '/settings/billing', '/help']

/** Opens a page and fails on console errors, failed requests or sideways scrolling. */
export async function visit(page: Page, route: string) {
  const problems: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`) })
  await page.goto(route)
  await expect(page.getByRole('heading').first()).toBeAttached()
  await expect(page.locator('[aria-busy=true]')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  expect(problems).toEqual([])
}
export const unique = (name: string) => `${name} ${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
