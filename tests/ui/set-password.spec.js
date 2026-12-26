import fs from 'node:fs'
import { test, expect } from '@playwright/test'
import { gotoHomeAsUser } from './helpers.js'

fs.mkdirSync('test-results/screens', { recursive: true })

const viewports = [
  { name: 'mobile', viewport: { width: 390, height: 844 } },
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
]

function oauthOnlyAccounts({ reauthenticated = false } = {}) {
  return {
    has_password: false,
    reauthenticated,
    providers: [
      {
        provider: 'google',
        available: true,
        connected: true,
        email: 'social.only@example.com',
        can_disconnect: false,
      },
      {
        provider: 'apple',
        available: true,
        connected: false,
        email: null,
        can_disconnect: false,
      },
    ],
  }
}

async function mockAccountApi(page, state) {
  let postCount = 0
  const postBodies = []

  await page.route('**/api/account/identities', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(state),
    })
  })

  await page.route('**/api/account/password', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    postCount += 1
    postBodies.push(route.request().postDataJSON())
    state.has_password = true
    state.providers[0].can_disconnect = true
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ has_password: true }),
    })
  })

  return {
    postCount: () => postCount,
    postBodies: () => postBodies,
  }
}

async function expectDialogFits(page, viewport, dialog) {
  const hasDocumentOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  )
  expect(hasDocumentOverflow).toBe(false)

  const hasDialogOverflow = await dialog.evaluate(
    (element) => element.scrollWidth > element.clientWidth + 1,
  )
  expect(hasDialogOverflow).toBe(false)

  const box = await dialog.boundingBox()
  expect(box).not.toBeNull()
  expect(box.x).toBeGreaterThanOrEqual(-1)
  expect(box.y).toBeGreaterThanOrEqual(-1)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1)
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1)
}

test('Set password shows the reauthentication prompt and fits mobile and desktop', async ({ page }) => {
  await gotoHomeAsUser(page)
  await mockAccountApi(page, oauthOnlyAccounts({ reauthenticated: false }))

  await page.getByRole('button', { name: 'Open my profile' }).click()
  await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible()
  const passwordRow = page.locator('.rc-connected-row', {
    has: page.locator('.rc-connected-copy strong', { hasText: 'Password' }),
  })
  await expect(passwordRow).toContainText('Not set')

  await page.getByRole('button', { name: 'Set password' }).click()
  const dialog = page.locator('dialog.rc-connected-dialog[open]')
  await expect(dialog.getByRole('heading', { name: 'Set a password' })).toBeVisible()
  await expect(dialog).toContainText(
    'For your security, confirm your identity with a connected provider before you set a password. After you confirm, select Set password again.',
  )
  await expect(dialog.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Continue with Apple' })).toHaveCount(0)
  await expect(dialog.locator('#account-new-password')).toHaveCount(0)

  for (const { name, viewport } of viewports) {
    await page.setViewportSize(viewport)
    await expect(dialog).toBeInViewport()
    await expectDialogFits(page, viewport, dialog)
    await page.screenshot({ path: `test-results/screens/set-password-reauth-${name}.png` })
  }

  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Set password' }).click()
  await expect(dialog.getByRole('heading', { name: 'Set a password' })).toBeVisible()

  await page.route('**/api/auth/oauth/google/start**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>OAuth start</title>',
    })
  })
  const [request] = await Promise.all([
    page.waitForRequest((req) => req.url().includes('/api/auth/oauth/google/start')),
    dialog.getByRole('button', { name: 'Continue with Google' }).click(),
  ])
  const startUrl = new URL(request.url())
  expect(startUrl.searchParams.get('purpose')).toBe('reauth')
  expect(startUrl.searchParams.get('return')).toBe('account')
})

test('Set password validates input, saves, and fits mobile and desktop', async ({ page }) => {
  await gotoHomeAsUser(page)
  const routes = await mockAccountApi(page, oauthOnlyAccounts({ reauthenticated: true }))

  await page.getByRole('button', { name: 'Open my profile' }).click()
  await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible()

  await page.getByRole('button', { name: 'Set password' }).click()
  const dialog = page.locator('dialog.rc-connected-dialog[open]')
  await expect(dialog.getByRole('heading', { name: 'Set a password' })).toBeVisible()
  await expect(dialog).toContainText(
    'Add a password so you can log in with your email and disconnect a provider.',
  )

  const newPassword = dialog.locator('#account-new-password')
  const confirmPassword = dialog.locator('#account-confirm-password')
  const saveButton = dialog.getByRole('button', { name: 'Save password' })

  await saveButton.click()
  await expect(dialog.locator('#account-new-password-error')).toHaveText(
    'Use at least 8 characters.',
  )
  await expect(dialog.locator('#account-confirm-password-error')).toHaveText(
    'Enter your password again.',
  )
  await expect(newPassword).toHaveAttribute('aria-invalid', 'true')
  expect(routes.postCount()).toBe(0)

  await newPassword.fill('password123')
  await confirmPassword.fill('password124')
  await saveButton.click()
  await expect(dialog.locator('#account-confirm-password-error')).toHaveText(
    'The passwords do not match.',
  )
  expect(routes.postCount()).toBe(0)

  for (const { name, viewport } of viewports) {
    await page.setViewportSize(viewport)
    await expect(dialog).toBeInViewport()
    await expectDialogFits(page, viewport, dialog)
    await page.screenshot({ path: `test-results/screens/set-password-form-${name}.png` })
  }

  await confirmPassword.fill('password123')
  await saveButton.click()
  await expect(dialog).toBeHidden()
  expect(routes.postBodies()).toEqual([{ password: 'password123' }])
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.rc-profile-notice')).toContainText(
    'Password set. You can now log in with your email and password.',
  )
  await expect(page.getByRole('button', { name: 'Set password' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Disconnect Google' })).toBeEnabled()
})
