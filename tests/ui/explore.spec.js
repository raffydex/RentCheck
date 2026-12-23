import { test, expect } from '@playwright/test'
import { gotoHomeAsUser } from './helpers.js'

test('search filters homes by state and property type', async ({ page }) => {
  await gotoHomeAsUser(page)

  await expect(page.getByRole('heading', { name: 'Self Contain', level: 2 })).toBeVisible()
  const searchPanel = page.getByRole('region', { name: 'Property search' })
  await searchPanel.locator('select').nth(0).selectOption('Lagos')
  await searchPanel.locator('select').nth(2).selectOption('Apartment')
  await searchPanel.getByRole('button', { name: 'Search', exact: true }).click()

  await expect(page.getByText('Showing 1 rent homes')).toBeVisible()
  await expect(page.locator('.rc-home-property-card')).toHaveCount(1)
  await expect(page.locator('.rc-home-property-card').first()).toContainText('Apartment')
  await expect(page.locator('.rc-home-property-card').first()).toContainText('Ikoyi, Lagos')

  await searchPanel.locator('select').nth(0).selectOption('Rivers')
  await searchPanel.locator('select').nth(2).selectOption('Duplex')
  await searchPanel.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByText('No homes match these filters yet.')).toBeVisible()
  await expect(page.locator('.rc-home-property-card')).toHaveCount(0)
})

test('save a property and keep it in Saved after reload', async ({ page }) => {
  await gotoHomeAsUser(page)

  const firstCard = page.locator('.rc-home-property-card').first()
  const propertyId = await firstCard.getAttribute('data-property-id')
  await firstCard.getByRole('button', { name: /^Save .* to saved properties$/ }).click()
  await expect(firstCard.locator('.rc-home-save')).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: 'Saved', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Saved homes' })).toBeVisible()
  await expect(
    page.locator(`.rc-home-property-card[data-property-id="${propertyId}"]`),
  ).toHaveCount(1)

  await page.reload()
  await page.getByRole('button', { name: 'Open my profile' }).waitFor({ timeout: 15000 })
  await page.getByRole('button', { name: 'Saved', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Saved homes' })).toBeVisible()
  await expect(
    page.locator(`.rc-home-property-card[data-property-id="${propertyId}"]`),
  ).toHaveCount(1)
})
