'use strict';
const nodemailer = require('nodemailer');

const configured = !!process.env.SMTP_HOST;
const transport = configured ? nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT || '587', 10),
  secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
}) : null;

/**
 * Envoie un e-mail. Sans SMTP configuré, le message est écrit dans les journaux
 * du serveur (mode développement) et la fonction renvoie { sent:false, dev:true }.
 */
async function sendMail({ to, subject, text, html }) {
  if (!configured) {
    console.log(`\n[e-mail non envoyé — SMTP non configuré]\nÀ : ${to}\nObjet : ${subject}\n${text}\n`);
    return { sent: false, dev: true };
  }
  await transport.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html });
  return { sent: true, dev: false };
}
module.exports = { sendMail, mailConfigured: configured };
