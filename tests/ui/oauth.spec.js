import { test, expect } from '@playwright/test'
import { gotoHomeAsUser, logInThroughUi, openLogin, createVerifiedUser } from './helpers.js'

test('login page shows Google and Apple buttons with graceful unavailability at mobile and desktop widths', async ({ page }) => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    await openLogin(page)

    const google = page.getByRole('button', { name: 'Continue with Google' })
    const apple = page.getByRole('button', { name: 'Continue with Apple' })
    await expect(google).toBeVisible()
    await expect(apple).toBeVisible()
    await expect(google.locator('svg')).toBeVisible()
    await expect(apple.locator('svg')).toBeVisible()
    await expect(google).toBeDisabled()
    await expect(apple).toBeDisabled()
    await expect(page.locator('.rc-auth-unavailable')).toContainText(
      'Sign in with Google and Apple is not available right now.',
    )
    await expect(page.locator('#login-email')).toBeVisible()
    await expect(page.locator('#login-password')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Log In', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Forgot Password?' })).toBeVisible()

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(hasHorizontalOverflow).toBe(false)
  }
})

test('signup page keeps the social buttons in the existing layout when providers are unavailable', async ({ page }) => {
  await openLogin(page)
  await page.getByRole('button', { name: 'Create an account' }).click()
  await expect(page.getByRole('heading', { name: 'Create an Account' })).toBeVisible()

  const google = page.getByRole('button', { name: 'Continue with Google' })
  const apple = page.getByRole('button', { name: 'Continue with Apple' })
  await expect(google).toBeVisible()
  await expect(apple).toBeVisible()
  await expect(google).toBeDisabled()
  await expect(apple).toBeDisabled()
  await expect(page.locator('.rc-auth-unavailable')).toContainText(
    'Sign in with Google and Apple is not available right now.',
  )
})

test('OAuth failure redirect returns to login with a clear message and cleans the URL', async ({ page }) => {
  await page.goto('/?oauth_error=access_denied')
  await expect(page.getByRole('heading', { name: 'Welcome Back!' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Sign in was cancelled.')
  expect(page.url()).not.toContain('oauth_error')

  await page.goto('/?oauth_error=state_invalid')
  await expect(page.getByRole('alert')).toContainText('Your sign-in session expired or is not valid.')
})

test('account flow errors return to My Profile with the message for a signed-in user', async ({ page }) => {
  await gotoHomeAsUser(page)
  await page.goto('/?oauth_error=identity_in_use&oauth_return=account')
  await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible({ timeout: 15000 })
  await expect(page.locator('.rc-profile-notice')).toContainText('already linked to another RentCheck account')
  expect(page.url()).not.toContain('oauth_error')
  expect(page.url()).not.toContain('oauth_return')
})

test('profile shows Connected Accounts with Google and Apple status', async ({ page }) => {
  await gotoHomeAsUser(page)
  await page.getByRole('button', { name: 'Open my profile' }).click()
  await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Connected Accounts' })).toBeVisible()
  await expect(page.locator('.rc-connected-row')).toHaveCount(2)
  await expect(page.locator('.rc-connected-row').first()).toContainText('Google')
  await expect(page.locator('.rc-connected-row').first()).toContainText('Not connected')
  await expect(page.locator('.rc-connected-row').nth(1)).toContainText('Apple')
  await expect(page.getByRole('button', { name: 'Connect Google' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Connect Apple' })).toBeDisabled()

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(hasHorizontalOverflow).toBe(false)
  }
})

test('OAuth success redirect lands on Home and keeps the session after refresh', async ({ page, request }) => {
  const user = await createVerifiedUser(request, { firstName: 'Ola', lastName: 'Adeyemi' })
  await logInThroughUi(page, user.email, 'password123')
  await expect(page.getByRole('heading', { name: 'Ola Adeyemi' })).toBeVisible()

  await page.goto('/?oauth=success')
  await expect(page.getByRole('heading', { name: 'Ola Adeyemi' })).toBeVisible({ timeout: 15000 })
  expect(page.url()).not.toContain('oauth=success')

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ola Adeyemi' })).toBeVisible({ timeout: 15000 })
})
