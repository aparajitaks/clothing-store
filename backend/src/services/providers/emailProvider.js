const { NotificationProvider } = require('./notificationProvider');
const emailService = require('../emailService');
const { STORE_SETTINGS } = require('../../data/seedData');

/**
 * EmailProvider — thin NotificationProvider wrapper around the existing
 * transactional email service. Reuses the shared transport and the branded
 * owner order template; no new email plumbing is introduced.
 */
class EmailProvider extends NotificationProvider {
  constructor() {
    super('email');
  }

  isConfigured() {
    return Boolean(STORE_SETTINGS.owner_email);
  }

  recipient() {
    return STORE_SETTINGS.owner_email || null;
  }

  async send({ order }) {
    if (!this.isConfigured() || !order) {
      return { success: false, skipped: true, reason: 'OWNER_EMAIL is not configured' };
    }

    try {
      const result = await emailService.sendOwnerOrderNotification(order);
      if (result && result.success === false) {
        return {
          success: false,
          skipped: Boolean(result.skipped),
          error: result.reason || result.error || 'Email dispatch failed',
          provider: 'email',
        };
      }
      return {
        success: true,
        messageId: result?.messageId || null,
        simulated: Boolean(result?.simulated),
        provider: 'email',
      };
    } catch (err) {
      return { success: false, error: err.message, provider: 'email' };
    }
  }
}

module.exports = new EmailProvider();
