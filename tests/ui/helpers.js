export function uniqueEmail(prefix) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`
}

export async function createVerifiedUser(request, overrides = {}) {
  const user = {
    firstName: 'Test',
    lastName: 'User',
    email: uniqueEmail('user'),
    password: 'password123',
    ...overrides,
  }

  const register = await request.post('/api/auth/register', {
    data: {
      first_name: user.firstName,
      last_name: user.lastName,
      email: user.email,
      password: user.password,
    },
  })
  if (register.status() !== 201) {
    throw new Error(`Register failed (${register.status()}): ${await register.text()}`)
  }

  const { dev_code: code } = await register.json()
  const verify = await request.post('/api/auth/verify', {
    data: { email: user.email, code },
  })
  if (verify.status() !== 200) {
    throw new Error(`Verify failed (${verify.status()}): ${await verify.text()}`)
  }

  return user
}

export async function waitForOnboarding(page) {
  await page.goto('/')
  await page
    .getByRole('button', { name: 'Create an Account' })
    .waitFor({ timeout: 15000 })
}

export async function openLogin(page) {
  await waitForOnboarding(page)
  await page.getByRole('button', { name: 'Log In', exact: true }).click()
  await page.getByRole('heading', { name: 'Welcome Back!' }).waitFor()
}

export async function logInThroughUi(page, email, password) {
  await openLogin(page)
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: 'Log In', exact: true }).click()
}

export async function gotoHomeAsUser(page, overrides = {}) {
  await createVerifiedUser(page.request, overrides)
  await page.goto('/')
  await page.getByRole('button', { name: 'Open my profile' }).waitFor({ timeout: 15000 })
  await page.locator('.rc-home-property-card').first().waitFor()
}