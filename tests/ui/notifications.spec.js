import { test, expect } from '@playwright/test'
import { gotoHomeAsUser } from './helpers.js'

async function bookFirstProperty(page) {
  await page.locator('.rc-home-property-open').first().click()
  await page.getByRole('button', { name: 'Book a virtual Inspection' }).click()

  const dialog = page.getByRole('dialog', { name: 'Schedule Virtual Inspection' })
  await dialog.waitFor()

  await dialog.locator('.rc-inspection-day:not([disabled])').first().click()
  await dialog.getByRole('button', { name: 'Next', exact: true }).click()

  const slot = dialog.locator('.rc-inspection-time-slot').first()
  await slot.waitFor()
  await slot.click()
  await dialog.getByRole('button', { name: 'Next', exact: true }).click()

  const area = dialog.locator('.rc-inspection-area-option input[type="checkbox"]').first()
  await area.check()
  await dialog.getByRole('button', { name: 'Next', exact: true }).click()

  await expect(dialog.getByRole('heading', { name: 'Confirm Schedule' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Book Inspection' }).click()
  await expect(dialog.getByRole('heading', { name: 'Inspection scheduled' })).toBeVisible()

  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toHaveCount(0)
}

test('clicking a notification marks it as read', async ({ page }) => {
  await gotoHomeAsUser(page)
  await bookFirstProperty(page)

  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('button', { name: /Notifications/ }).click()

  const notification = page.locator('.rc-home-notification-item').first()
  await expect(notification).toBeVisible()
  await expect(notification).not.toHaveClass(/is-read/)

  await notification.click()
  await expect(notification).toHaveClass(/is-read/)
})