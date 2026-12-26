import { test, expect } from '@playwright/test'
import { gotoHomeAsUser } from './helpers.js'

async function selectDateWithAvailableTime(dialog) {
  const nextMonthButton = dialog.getByRole('button', { name: 'Next month' })
  const noTimesMessage = dialog.getByText('No times are available for this date.')

  for (let monthAttempt = 0; monthAttempt < 3; monthAttempt++) {
    const days = dialog.locator('.rc-inspection-day:not([disabled])')
    const dayCount = await days.count()

    for (let dayIndex = 0; dayIndex < dayCount; dayIndex++) {
      await days.nth(dayIndex).click()
      await dialog.getByRole('button', { name: 'Next', exact: true }).click()

      const slot = dialog.locator('.rc-inspection-time-slot').first()
      await Promise.race([
        slot.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {}),
        noTimesMessage.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {}),
      ])

      if (await slot.isVisible()) {
        await slot.click()
        await dialog.getByRole('button', { name: 'Next', exact: true }).click()
        return
      }

      await dialog.getByRole('button', { name: 'Go Back' }).click()
    }

    await nextMonthButton.click()
  }

  throw new Error('No inspection time slot is available in the next three months')
}

async function bookFirstProperty(page) {
  await page.locator('.rc-home-property-open').first().click()
  await page.getByRole('button', { name: 'Book a virtual Inspection' }).click()

  const dialog = page.getByRole('dialog', { name: 'Schedule Virtual Inspection' })
  await dialog.waitFor()

  await selectDateWithAvailableTime(dialog)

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