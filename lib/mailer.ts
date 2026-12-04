import nodemailer from "nodemailer"

export function createMailer() {
  const port = Number(process.env.SMTP_PORT || 587)
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.sendlayer.net",
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  })
}

export function mailFrom(name?: string) {
  const fromName = String(name || process.env.SMTP_FROM_NAME || "WASPI").replace(/"/g, "")
  const fromEmail = process.env.SMTP_FROM || "no-reply@waspi.ph"
  return `"${fromName}" <${fromEmail}>`
}
