import { test, expect } from '@playwright/test'
import {
  createVerifiedUser,
  logInThroughUi,
  openLogin,
  uniqueEmail,
  waitForOnboarding,
} from './helpers.js'

test('sign up, verify the email code, and reach Home', async ({ page }) => {
  const email = uniqueEmail('signup')

  await waitForOnboarding(page)
  await page.getByRole('button', { name: 'Create an Account' }).click()
  await page.locator('#signup-first-name').fill('Ada')
  await page.locator('#signup-last-name').fill('Lovelace')
  await page.locator('#signup-email').fill(email)
  await page.locator('#signup-password').fill('password123')
  await page.locator('#signup-confirm-password').fill('password123')
  const registerResponsePromise = page.waitForResponse((response) =>
    response.url().includes('/api/auth/register') &&
    response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Continue', exact: true }).click()

  const registerResponse = await registerResponsePromise
  const { dev_code: code } = await registerResponse.json()

  await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible()
  for (let index = 0; index < code.length; index += 1) {
    await page.getByLabel(`Digit ${index + 1} of 6`).fill(code[index])
  }
  await page.getByRole('button', { name: 'Create account', exact: true }).click()

  await expect(page.getByRole('heading', { name: /all set/ })).toBeVisible()
  await page.getByRole('button', { name: 'Continue to RentCheck' }).click()

  await expect(page.getByRole('heading', { name: 'Ada Lovelace' })).toBeVisible()
  await expect(page.locator('.rc-home-property-card').first()).toBeVisible()
})

test('log in with a verified account', async ({ page, request }) => {
  const user = await createVerifiedUser(request, {
    firstName: 'Grace',
    lastName: 'Hopper',
  })

  await logInThroughUi(page, user.email, 'wrong-password')
  await expect(page.getByRole('alert')).toContainText('Email or password is not correct.')
  await expect(page.getByRole('heading', { name: 'Welcome Back!' })).toBeVisible()

  await page.locator('#login-password').fill(user.password)
  await page.getByRole('button', { name: 'Log In', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Grace Hopper' })).toBeVisible()
  await expect(page.locator('.rc-home-property-card').first()).toBeVisible()
})

test('reset the password with an email code and log in with it', async ({ page, request }) => {
  const user = await createVerifiedUser(request, {
    firstName: 'Katherine',
    lastName: 'Johnson',
  })
  const newPassword = 'newpassword456'

  await openLogin(page)
  await page.getByRole('button', { name: 'Forgot Password?' }).click()

  await expect(page.getByRole('heading', { name: 'Forgot Password?' })).toBeVisible()
  await page.locator('#forgot-email').fill(user.email)

  const resetResponsePromise = page.waitForResponse((response) =>
    response.url().includes('/api/auth/forgot-password') &&
    response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Send code' }).click()

  const resetResponse = await resetResponsePromise
  const { dev_code: code } = await resetResponse.json()

  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
  for (let index = 0; index < code.length; index += 1) {
    await page.getByLabel(`Digit ${index + 1} of 6`).fill(code[index])
  }
  await page.locator('#reset-password').fill(newPassword)
  await page.locator('#reset-confirm-password').fill(newPassword)
  await page.getByRole('button', { name: 'Reset password', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Welcome Back!' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText(
    'Your password was reset. Log in with your new password.',
  )

  await page.locator('#login-email').fill(user.email)
  await page.locator('#login-password').fill(user.password)
  await page.getByRole('button', { name: 'Log In', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Email or password is not correct.')

  await page.locator('#login-password').fill(newPassword)
  await page.getByRole('button', { name: 'Log In', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Katherine Johnson' })).toBeVisible()
})