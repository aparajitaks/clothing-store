const { NotificationProvider } = require('./notificationProvider');

/**
 * WhatsAppProvider — WhatsApp Business Cloud API (Meta Graph API).
 *
 * Business-initiated order notifications MUST use a pre-approved message
 * template. Configure the template name/lang below via environment variables.
 *
 * Required environment variables:
 *   WHATSAPP_ACCESS_TOKEN        — permanent system-user token
 *   WHATSAPP_PHONE_NUMBER_ID     — sender phone number id (NOT the number itself)
 *   OWNER_WHATSAPP_NUMBER        — destination in E.164 (e.g. 919876543210)
 * Optional:
 *   WHATSAPP_BUSINESS_ACCOUNT_ID — WhatsApp Business Account id (for reference)
 *   WHATSAPP_TEMPLATE_NAME       — approved template name (default: new_order_alert)
 *   WHATSAPP_TEMPLATE_LANG       — template language code (default: en)
 *   WHATSAPP_API_VERSION         — Graph API version (default: v21.0)
 *
 * The template body must accept four text parameters in this order:
 *   {{1}} order ref · {{2}} customer name · {{3}} amount · {{4}} payment method
 */

const DEFAULT_TEMPLATE = 'new_order_alert';
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 8000;

/** Strip everything except digits so the number is API-safe. */
function normalisePhone(raw) {
  if (!raw) return '';
  return String(raw).replace(/[^\d]/g, '');
}

class WhatsAppProvider extends NotificationProvider {
  constructor() {
    super('whatsapp');
  }

  get accessToken() {
    return process.env.WHATSAPP_ACCESS_TOKEN || '';
  }

  get phoneNumberId() {
    return process.env.WHATSAPP_PHONE_NUMBER_ID || '';
  }

  get ownerNumber() {
    return normalisePhone(process.env.OWNER_WHATSAPP_NUMBER);
  }

  get apiVersion() {
    return process.env.WHATSAPP_API_VERSION || 'v21.0';
  }

  get templateName() {
    return process.env.WHATSAPP_TEMPLATE_NAME || DEFAULT_TEMPLATE;
  }

  get templateLang() {
    return process.env.WHATSAPP_TEMPLATE_LANG || 'en';
  }

  isConfigured() {
    return Boolean(this.accessToken && this.phoneNumberId && this.ownerNumber);
  }

  recipient() {
    return this.ownerNumber || null;
  }

  buildPayload({ orderRef, customerName, amountLabel, paymentMethod }) {
    return {
      messaging_product: 'whatsapp',
      to: this.ownerNumber,
      type: 'template',
      template: {
        name: this.templateName,
        language: { code: this.templateLang },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: String(orderRef || '—') },
              { type: 'text', text: String(customerName || 'Customer') },
              { type: 'text', text: String(amountLabel || '—') },
              { type: 'text', text: String(paymentMethod || 'Online') },
            ],
          },
        ],
      },
    };
  }

  async send(payload) {
    if (!this.isConfigured()) {
      console.log(
        '📱 [WHATSAPP - DEV MODE] Credentials not configured — skipping WhatsApp notification. ' +
          'Set WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID and OWNER_WHATSAPP_NUMBER to enable.'
      );
      return { success: false, skipped: true, reason: 'WhatsApp credentials not configured' };
    }

    const url = `https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/messages`;
    let lastError = 'Unknown WhatsApp error';

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.accessToken}`,
          },
          body: JSON.stringify(this.buildPayload(payload)),
          signal: controller.signal,
        });
        clearTimeout(timer);

        const result = await response.json().catch(() => ({}));
        if (response.ok && result?.messages?.[0]?.id) {
          return { success: true, messageId: result.messages[0].id, provider: 'whatsapp' };
        }

        lastError = result?.error?.message || `WhatsApp API responded ${response.status}`;
        // 4xx (bad token / template / recipient) will not succeed on retry.
        if (response.status >= 400 && response.status < 500) break;
      } catch (err) {
        clearTimeout(timer);
        lastError = err && err.name === 'AbortError' ? 'WhatsApp request timed out' : err.message;
      }

      if (attempt < MAX_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
      }
    }

    console.warn(`⚠️ WhatsApp notification failed: ${lastError}`);
    return { success: false, error: lastError, provider: 'whatsapp' };
  }
}

const whatsappProvider = new WhatsAppProvider();

module.exports = { whatsappProvider, WhatsAppProvider, normalisePhone };
