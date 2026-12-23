export function createEmailSender(config, logger = console) {
  return async function sendEmail({ to, code, purpose = 'verify', subject, text } = {}) {
    if (subject) {
      if (config.resendApiKey) {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: config.emailFrom,
            to: [to],
            subject,
            text: text ?? '',
          }),
        })
        if (!response.ok) {
          const message = await response.text().catch(() => '')
          throw new Error(`Email sender failed with status ${response.status}: ${message}`)
        }
        return
      }
      logger.info(`[email:dev] Notification for ${to}: ${subject} - ${text ?? ''}`)
      return
    }

    const isReset = purpose === 'reset'
    const minutes = config.verificationCodeTtlMinutes

    if (config.resendApiKey) {
      const subject = isReset
        ? 'Reset your RentCheck password'
        : 'Your RentCheck verification code'
      const text = isReset
        ? `Your RentCheck password reset code is ${code}. It expires in ${minutes} minutes. If you did not ask for a password reset, ignore this email.`
        : `Your RentCheck verification code is ${code}. It expires in ${minutes} minutes.`
      const html = isReset
        ? `<p>Your RentCheck password reset code is <strong>${code}</strong>.</p><p>It expires in ${minutes} minutes. If you did not ask for a password reset, ignore this email.</p>`
        : `<p>Your RentCheck verification code is <strong>${code}</strong>.</p><p>It expires in ${minutes} minutes.</p>`

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: config.emailFrom,
          to: [to],
          subject,
          text,
          html,
        }),
      })

      if (!response.ok) {
        const message = await response.text().catch(() => '')
        throw new Error(`Email sender failed with status ${response.status}: ${message}`)
      }
      return
    }

    const label = isReset ? 'Password reset' : 'Verification'
    logger.info(`[email:dev] ${label} code for ${to}: ${code}`)
  }
}
