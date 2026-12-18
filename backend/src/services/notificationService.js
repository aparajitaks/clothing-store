const emailProvider = require('./providers/emailProvider');
const { whatsappProvider } = require('./providers/whatsappProvider');

/**
 * notificationService — owner notification orchestration.
 *
 * Sends owner notifications across channels (email, WhatsApp) through the
 * NotificationProvider abstraction, with per-(order, channel) idempotency so
 * that webhook retries / duplicate verifications never notify twice for an
 * order that was already delivered successfully.
 *
 * Idempotency is tracked in public.order_notifications (service-role only)
 * when Supabase is available, and mirrored in-process so offline/fallback mode
 * still de-duplicates. Notification failures are swallowed — they must never
 * affect order fulfilment.
 */

const CHANNELS = ['email', 'whatsapp'];
const PROVIDERS = { email: emailProvider, whatsapp: whatsappProvider };
const MAX_ERROR_LEN = 240;

// In-process cache: `${orderId}::${channel}` → record
const memoryStore = new Map();

const cacheKey = (orderId, channel) => `${orderId}::${channel}`;

/** Redact anything token-like and clamp length before persisting an error. */
function sanitiseError(message) {
  return String(message || 'Unknown error')
    .replace(/(bearer\s+)[\w.-]+/gi, '$1[redacted]')
    .replace(/[\w-]{32,}/g, '[redacted]')
    .slice(0, MAX_ERROR_LEN);
}

/** Build the unified payload passed to every provider. */
function buildPayload(order) {
  const addr = order?.shipping_address || {};
  const shortId = String(order?.id || '').substring(0, 8).toUpperCase();
  return {
    order,
    orderRef: shortId,
    customerName: order?.customer_name || addr.name || 'Customer',
    amountLabel: `₹${Number(order?.total || 0).toLocaleString('en-IN')}`,
    paymentMethod: String(order?.payment_method || 'online').toUpperCase(),
  };
}

/** Load a persisted notification record (memory first, then Supabase). */
async function loadRecord(supabase, orderId, channel) {
  const cached = memoryStore.get(cacheKey(orderId, channel));
  if (cached) return cached;

  if (supabase) {
    try {
      const builder = supabase.from('order_notifications').select('*').eq('order_id', orderId).eq('channel', channel);
      const { data, error } =
        typeof builder.maybeSingle === 'function'
          ? await builder.maybeSingle()
          : await builder;
      const row = Array.isArray(data) ? data[0] : data;
      if (!error && row) {
        memoryStore.set(cacheKey(orderId, channel), row);
        return row;
      }
    } catch (e) {
      // Table may not exist yet (migration pending) — fall back to memory only.
    }
  }
  return null;
}

/** Persist a notification record: in-memory always, Supabase best-effort. */
async function saveRecord(supabase, record) {
  memoryStore.set(cacheKey(record.order_id, record.channel), record);

  if (supabase) {
    try {
      const { error } = await supabase
        .from('order_notifications')
        .upsert(record, { onConflict: 'order_id,channel' });
      if (error) {
        console.warn('Order notification persist warning:', error.message);
      }
    } catch (e) {
      // Non-fatal: idempotency still enforced in-process.
    }
  }
}

async function deliverChannel(supabase, order, channel) {
  const provider = PROVIDERS[channel];
  const orderId = String(order.id);

  const existing = await loadRecord(supabase, orderId, channel);
  if (existing && existing.status === 'sent') {
    return { status: 'sent', skipped: true, idempotent: true };
  }

  const record = {
    order_id: orderId,
    channel,
    recipient: typeof provider.recipient === 'function' ? provider.recipient() : null,
    status: 'pending',
    attempts: Number(existing?.attempts || 0),
    provider_message_id: existing?.provider_message_id || null,
    last_error: null,
    sent_at: existing?.sent_at || null,
    updated_at: new Date().toISOString(),
  };

  let outcome;
  try {
    outcome = await provider.send(buildPayload(order));
  } catch (err) {
    outcome = { success: false, error: err.message };
  }

  record.attempts += 1;

  if (outcome && outcome.success) {
    record.status = 'sent';
    record.provider_message_id = outcome.messageId || null;
    record.sent_at = new Date().toISOString();
  } else if (outcome && outcome.skipped) {
    record.status = 'skipped';
    record.last_error = sanitiseError(outcome.reason || 'Channel not configured');
  } else {
    record.status = 'failed';
    record.last_error = sanitiseError(outcome?.error);
  }

  await saveRecord(supabase, record);

  return {
    status: record.status,
    error: record.last_error,
    skipped: record.status === 'skipped',
    attempts: record.attempts,
  };
}

/**
 * Notify the owner about a confirmed order. Safe to call repeatedly:
 * channels already marked 'sent' are skipped (idempotent). Never throws.
 */
async function notifyOwnerOfOrder(order, { supabase = null } = {}) {
  if (!order || !order.id) {
    return { skipped: true, reason: 'Order has no id' };
  }

  const results = {};
  for (const channel of CHANNELS) {
    try {
      results[channel] = await deliverChannel(supabase, order, channel);
    } catch (err) {
      results[channel] = { status: 'failed', error: sanitiseError(err.message) };
    }
  }
  return results;
}

/**
 * Retry owner notifications for an order, re-attempting only channels that
 * have not yet been delivered successfully. Does not create an order or a
 * payment — it only re-runs the notification side of fulfilment.
 */
async function retryOrderNotifications(order, { supabase = null } = {}) {
  return notifyOwnerOfOrder(order, { supabase });
}

/**
 * Return notification status for many orders at once.
 * → { [orderId]: { email: record|null, whatsapp: record|null } }
 */
async function getNotificationsForOrders(orderIds, { supabase = null } = {}) {
  const ids = Array.from(new Set((orderIds || []).map((id) => String(id)).filter(Boolean)));
  const map = {};
  ids.forEach((id) => {
    map[id] = { email: null, whatsapp: null };
  });

  if (supabase && ids.length) {
    try {
      const { data, error } = await supabase
        .from('order_notifications')
        .select('*')
        .in('order_id', ids);
      if (!error && Array.isArray(data)) {
        data.forEach((row) => {
          if (map[row.order_id] && row.channel in map[row.order_id]) {
            map[row.order_id][row.channel] = row;
            memoryStore.set(cacheKey(row.order_id, row.channel), row);
          }
        });
      }
    } catch (e) {
      // Table may not exist yet — rely on in-process cache below.
    }
  }

  // In-process cache wins (authoritative for offline / just-delivered records).
  ids.forEach((id) => {
    CHANNELS.forEach((channel) => {
      const cached = memoryStore.get(cacheKey(id, channel));
      if (cached) map[id][channel] = cached;
    });
  });

  return map;
}

/** Convenience: notification status for a single order. */
async function getNotificationStatus(orderId, { supabase = null } = {}) {
  const map = await getNotificationsForOrders([orderId], { supabase });
  return map[String(orderId)] || { email: null, whatsapp: null };
}

module.exports = {
  notifyOwnerOfOrder,
  retryOrderNotifications,
  getNotificationsForOrders,
  getNotificationStatus,
  CHANNELS,
};
