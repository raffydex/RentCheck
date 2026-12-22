export function createEmailSender(config, logger = console) {
  return async function sendVerificationEmail({ to, code }) {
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
          subject: 'Your RentCheck verification code',
          text: `Your RentCheck verification code is ${code}. It expires in ${config.verificationCodeTtlMinutes} minutes.`,
          html: `<p>Your RentCheck verification code is <strong>${code}</strong>.</p><p>It expires in ${config.verificationCodeTtlMinutes} minutes.</p>`,
        }),
      })

      if (!response.ok) {
        const message = await response.text().catch(() => '')
        throw new Error(`Email sender failed with status ${response.status}: ${message}`)
      }
      return
    }

    logger.info(`[email:dev] Verification code for ${to}: ${code}`)
  }
}
