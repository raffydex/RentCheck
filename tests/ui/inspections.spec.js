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

test('book a virtual inspection and see it on Home and in My Inspections', async ({ page }) => {
  await gotoHomeAsUser(page)
  await bookFirstProperty(page)

  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(page.getByText('Next inspection')).toBeVisible()
  await expect(page.locator('.rc-home-inspection-booking')).toBeVisible()

  await page.getByRole('button', { name: 'Inspection', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'My Inspections' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Ongoing' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Upcoming' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Last Meeting' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Upcoming' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(page.getByRole('heading', { name: 'Upcoming Inspections' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'View Details' })).toHaveCount(1)

})

test('cancel an upcoming inspection from My Inspections', async ({ page }) => {
  await gotoHomeAsUser(page)
  await bookFirstProperty(page)

  await page.getByRole('button', { name: 'Inspection', exact: true }).click()
  await expect(page.getByRole('button', { name: 'View Details' })).toHaveCount(1)
  await page.getByRole('button', { name: 'View Details' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Booking Details' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel Inspection' }).click()
  await expect(dialog.getByRole('heading', { name: 'Cancel inspection?' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Confirm Cancellation' }).click()
  await expect(dialog).toHaveCount(0)

  await expect(page.getByRole('heading', { name: 'No Upcoming Inspections' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Cancelled Inspections' })).toBeVisible()
  const cancelledPanel = page.getByRole('region', { name: 'Cancelled inspections' })
  await expect(cancelledPanel.getByRole('heading', { name: 'Cancelled Inspections' })).toBeVisible()
  await expect(cancelledPanel.getByRole('button', { name: 'View Details' })).toHaveCount(1)

  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(page.locator('.rc-home-inspection-booking')).toHaveCount(0)
})

test('shows a booking notification in the notification panel', async ({ page }) => {
  await gotoHomeAsUser(page)
  await bookFirstProperty(page)

  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('button', { name: /Notifications/ }).click()
  await expect(page.getByText('Inspection booked')).toBeVisible()
})
