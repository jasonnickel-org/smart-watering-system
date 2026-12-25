// Notification dispatch
// Sends alerts via n8n webhook (preferred) or logs for systemd journal pickup.
// SMTP via nodemailer can be added later if needed.

import './env.js';
import { log } from './log.js';

const WEBHOOK_URL = process.env.N8N_WEBHOOK_URL;
// Callers wait for the answer, and systemd ends a whole run after 5 minutes.
const NOTIFY_TIMEOUT_MS = 10000;

/**
 * Send a notification. Resolves to true only when the webhook itself accepted it.
 *
 * @param {string} type - Notification category (watchdog, weather, summary, alert)
 * @param {string} severity - info, warning, critical
 * @param {string} subject - Short subject line
 * @param {string} message - Full message body (plain text)
 * @param {object} data - Optional structured data payload
 */
export async function notify(type, severity, subject, message, data = {}) {
  log(severity === 'critical' ? 0 : 1, `[${type}] ${subject}: ${message}`);

  if (!WEBHOOK_URL) {
    log(2, 'No N8N_WEBHOOK_URL configured, notification logged only');
    return false;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), NOTIFY_TIMEOUT_MS);
  try {
    const response = await fetch(`${WEBHOOK_URL}/notify`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type,
        severity,
        subject,
        message,
        data,
        timestamp: new Date().toISOString(),
      }),
    });

    // A redirect can end on a sign-in page that answers 200, so it proves nothing.
    // It is still followed, because some redirects do deliver the alert.
    if (response.ok && !response.redirected) return true;
    log(0, response.redirected
      ? 'Notification webhook redirected, delivery not confirmed. Set N8N_WEBHOOK_URL to the final address'
      : `Notification webhook returned ${response.status}`);
  } catch (err) {
    log(0, `Notification webhook failed: ${err.message}`);
  } finally {
    clearTimeout(timeout);
  }
  return false;
}

/**
 * Send a daily summary email via n8n webhook.
 *
 * @param {string} htmlBody - Full HTML email content
 * @param {string} subject - Email subject
 */
export async function sendSummaryEmail(subject, htmlBody) {
  log(1, `Sending summary: ${subject}`);

  if (!WEBHOOK_URL) {
    log(1, 'No N8N_WEBHOOK_URL configured, summary not sent');
    return;
  }

  try {
    await fetch(`${WEBHOOK_URL}/summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject, html: htmlBody, timestamp: new Date().toISOString() }),
    });
  } catch (err) {
    log(0, `Summary webhook failed: ${err.message}`);
  }
}
