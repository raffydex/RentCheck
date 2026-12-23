import { test, expect } from '@playwright/test'
import { gotoHomeAsUser } from './helpers.js'

test('rapid property clicks show the last opened property', async ({ page }) => {
  await gotoHomeAsUser(page)

  // Slow property fetches so two clicks can race before navigation.
  await page.route('**/api/properties/*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    await route.continue()
  })

  const openButtons = page.locator('.rc-home-property-open')
  await expect(openButtons.nth(1)).toBeVisible()

  const secondCard = page.locator('.rc-home-property-card').nth(1)
  const secondCategory = (await secondCard.locator('h3').textContent()).trim()
  const secondLocation = (await secondCard
    .locator('.rc-home-property-location')
    .textContent()
    .then((text) => text.trim()))

  // Click two properties in quick succession without waiting for navigation.
  await openButtons.nth(0).click()
  await openButtons.nth(1).click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(secondCategory)
  await expect(page.locator('.rc-details-address')).toContainText(secondLocation)
})