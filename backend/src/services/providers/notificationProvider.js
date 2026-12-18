/**
 * NotificationProvider — abstract base for owner notification channels.
 *
 * A provider encapsulates a single out-of-band channel (email, WhatsApp, …).
 * Contract:
 *   - isConfigured(): boolean — true when the channel has everything it needs
 *     (credentials, recipient, template) to attempt delivery.
 *   - send(payload): Promise<{ success, messageId?, skipped?, error?, provider? }>
 *
 * Providers MUST NOT throw from send(). A notification failure must never
 * disrupt order fulfilment, so all errors are caught internally and surfaced
 * through the returned result object.
 */
class NotificationProvider {
  constructor(channel) {
    this.channel = channel;
  }

  /* eslint-disable-next-line class-methods-use-this */
  isConfigured() {
    return false;
  }

  /* eslint-disable-next-line no-unused-vars, class-methods-use-this */
  async send(_payload) {
    throw new Error(`${this.channel} provider does not implement send()`);
  }
}

module.exports = { NotificationProvider };
