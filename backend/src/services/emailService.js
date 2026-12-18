/**
 * Transactional Email Notification Service
 * Luxury branded email templates for TEYA COLLECTIONS
 * Transport order: Resend API (RESEND_API_KEY) → SMTP via Nodemailer
 * (SMTP_HOST + SMTP_USER + SMTP_PASS) → dev log fallback.
 */

const { STORE_SETTINGS } = require('../data/seedData');

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** ₹ formatting shared by the order templates */
function formatCurrency(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

/** Human-readable order timestamp in IST (falls back to locale default) */
function formatDateTime(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch (err) {
    return date.toLocaleString('en-IN');
  }
}

const emailHeaderHtml = `
  <div style="background-color: #F9F5F0; padding: 40px 20px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; text-align: center;">
    <div style="max-width: 600px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E5DDD4; border-radius: 4px; overflow: hidden; text-align: left;">
      <div style="background-color: #111111; padding: 24px; text-align: center; border-bottom: 2px solid #C9A96E;">
        <span style="font-family: Georgia, serif; font-size: 26px; letter-spacing: 2px; color: #FFFFFF; font-weight: 400;">TEYA</span>
        <span style="font-size: 13px; letter-spacing: 4px; color: #C9A96E; text-transform: uppercase; display: block; margin-top: 4px;">COLLECTIONS</span>
      </div>
      <div style="padding: 32px 28px; color: #1A1A1A; line-height: 1.6;">
`;

const emailFooterHtml = `
      </div>
      <div style="background-color: #F2EDE6; padding: 20px 28px; border-top: 1px solid #E5DDD4; font-size: 12px; color: #7A6F67; text-align: center;">
        <p style="margin-bottom: 6px;">Need assistance? Reach our concierge at <a href="mailto:${STORE_SETTINGS.support_email}" style="color: #1A1A1A; font-weight: 600;">${STORE_SETTINGS.support_email}</a> or ${STORE_SETTINGS.support_phone}</p>
        <p style="margin: 0;">© ${new Date().getFullYear()} ${STORE_SETTINGS.brand_description}. All rights reserved.</p>
      </div>
    </div>
  </div>
`;

const emailService = {
  /**
   * Dispatch email via Resend or log cleanly in development mode
   */
  send: async ({ to, subject, html }) => {
    const resendApiKey = process.env.RESEND_API_KEY;

    if (resendApiKey && !resendApiKey.includes('xxxx')) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: `TEYA COLLECTIONS <${process.env.EMAIL_FROM || 'concierge@teyacollections.com'}>`,
            to: [to],
            subject,
            html,
          }),
        });
        const result = await response.json();
        return { success: true, messageId: result.id };
      } catch (err) {
        console.warn('⚠️ Resend email dispatch failed:', err.message);
      }
    }

    // SMTP transport (e.g. Gmail / Zoho / any mail provider) via Nodemailer.
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
    if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
      try {
        const nodemailer = require('nodemailer');
        const port = Number(SMTP_PORT || 465);
        const transporter = nodemailer.createTransport({
          host: SMTP_HOST,
          port,
          secure: String(process.env.SMTP_SECURE || port === 465) === 'true',
          auth: { user: SMTP_USER, pass: SMTP_PASS },
        });
        const info = await transporter.sendMail({
          from: process.env.EMAIL_FROM || SMTP_USER,
          to,
          subject,
          html,
        });
        return { success: true, messageId: info.messageId };
      } catch (err) {
        console.warn('⚠️ SMTP email dispatch failed:', err.message);
      }
    }

    // Dev / Demo mode fallback
    console.log(`\n📧 [EMAIL SERVICE - DEV MODE]`);
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Status: Simulated Delivery Success\n`);
    return { success: true, simulated: true };
  },

  /**
   * Order Confirmation Email
   */
  sendOrderConfirmation: async (order, customerEmail) => {
    const itemsHtml = (order.order_items || order.items || [])
      .map(
        (item) => `
        <tr>
          <td style="padding: 12px 0; border-bottom: 1px solid #E5DDD4;">
            <strong style="color: #1A1A1A;">${escapeHtml(item.product_name || item.name)}</strong><br/>
            <span style="font-size: 12px; color: #7A6F67;">Size: ${escapeHtml(item.size || 'Standard')} | Color: ${escapeHtml(item.color || 'Default')}</span>
          </td>
          <td style="padding: 12px 0; border-bottom: 1px solid #E5DDD4; text-align: center; color: #1A1A1A;">${Number(item.quantity || 1)}</td>
          <td style="padding: 12px 0; border-bottom: 1px solid #E5DDD4; text-align: right; color: #1A1A1A; font-weight: 500;">₹${Number(item.total || item.unit_price * item.quantity).toLocaleString('en-IN')}</td>
        </tr>
      `
      )
      .join('');

    const earlyBird = order.early_bird_coupon;
    const earlyBirdHtml = earlyBird?.code
      ? `
      <div style="background: linear-gradient(135deg, #1A1714 0%, #2F261F 100%); color: #F9F5F0; padding: 20px; border-radius: 6px; margin: 22px 0; border-left: 4px solid #C9A96E;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #C9A96E;">Early-Bird Loyalty Reward</p>
        <h3 style="margin: 6px 0 8px; font-family: Georgia, serif; font-weight: 400; color: #FFFFFF; font-size: 18px;">15% Off January New Stock Launch</h3>
        <p style="margin: 0 0 12px; font-size: 13px; color: #DDD4C8; line-height: 1.5;">
          Thank you for shopping with Teya Collections. Use your personal single-use Early-Bird Pass on our upcoming January stock (min. order ₹${Number(earlyBird.min_order_amount || 1499).toLocaleString('en-IN')}, up to ₹${Number(earlyBird.max_discount_amount || 1500).toLocaleString('en-IN')} off):
        </p>
        <div style="display: inline-block; background: #FAF7F2; color: #111111; padding: 10px 18px; border-radius: 4px; font-family: monospace; font-size: 16px; font-weight: 700; letter-spacing: 2px; border: 1px dashed #C9A96E;">
          ${escapeHtml(earlyBird.code)}
        </div>
      </div>`
      : '';

    const giftCards = Array.isArray(order.gift_cards) ? order.gift_cards : [];
    const giftCardsHtml = giftCards.length > 0
      ? `
      <div style="background-color: #FDF8F2; padding: 18px; border-radius: 6px; margin: 20px 0; border: 1px solid #E5D4BA;">
        <p style="margin: 0 0 10px; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; color: #8B2635; font-weight: 600;">Secret Santa E-Gift Cards Ready to Share</p>
        ${giftCards
          .map(
            (gc) => `
          <div style="padding: 10px 12px; background: #FFFFFF; border: 1px dashed #C9A96E; border-radius: 4px; margin-bottom: 8px;">
            <strong style="color: #111111;">${escapeHtml(gc.name || 'Secret Santa E-Gift Card')}</strong>
            <div style="margin-top: 4px; font-family: monospace; font-size: 15px; font-weight: 700; color: #8B2635; letter-spacing: 1.5px;">${escapeHtml(gc.code)}</div>
            <span style="font-size: 12px; color: #7A6F67;">Redeemable value: ₹${Number(gc.amount || 0).toLocaleString('en-IN')} at checkout</span>
          </div>`
          )
          .join('')}
      </div>`
      : '';

    const html = `
      ${emailHeaderHtml}
      <h2 style="font-family: Georgia, serif; font-size: 22px; font-weight: 400; color: #111111; margin-top: 0;">Order Confirmed</h2>
      <p>Thank you for acquiring traditional craftsmanship from TEYA COLLECTIONS. Your order has been placed successfully and is being prepared with artisanal care.</p>
      
      <div style="background-color: #F9F5F0; padding: 16px; border-radius: 4px; margin: 20px 0;">
        <p style="margin: 0; font-size: 13px; color: #7A6F67;">Order Reference: <strong style="color: #1A1A1A;">#${escapeHtml((order.id || '').substring(0, 8).toUpperCase())}</strong></p>
        <p style="margin: 4px 0 0; font-size: 13px; color: #7A6F67;">Payment Method: <strong style="color: #1A1A1A;">${escapeHtml((order.payment_method || 'Online Payment').toUpperCase())}</strong></p>
        ${order.coupon_code ? `<p style="margin: 4px 0 0; font-size: 13px; color: #27AE60;">Applied Coupon: <strong>${escapeHtml(order.coupon_code)}</strong></p>` : ''}
      </div>

      ${giftCardsHtml}
      ${earlyBirdHtml}

      <table style="width: 100%; border-collapse: collapse; margin: 24px 0;">
        <thead>
          <tr style="text-align: left; font-size: 12px; letter-spacing: 1px; text-transform: uppercase; color: #7A6F67; border-bottom: 1px solid #1A1A1A;">
            <th style="padding-bottom: 8px;">Item</th>
            <th style="padding-bottom: 8px; text-align: center;">Qty</th>
            <th style="padding-bottom: 8px; text-align: right;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
      </table>

      <div style="text-align: right; margin-top: 16px; font-size: 14px;">
        <p style="margin: 4px 0; color: #7A6F67;">Subtotal: <strong style="color: #1A1A1A;">₹${Number(order.subtotal || 0).toLocaleString('en-IN')}</strong></p>
        ${Number(order.discount || 0) > 0 ? `<p style="margin: 4px 0; color: #27AE60;">Coupon Savings${order.coupon_code ? ` (${escapeHtml(order.coupon_code)})` : ''}: <strong>-₹${Number(order.discount).toLocaleString('en-IN')}</strong></p>` : ''}
        <p style="margin: 4px 0; color: #7A6F67;">Shipping: <strong style="color: #1A1A1A;">${Number(order.shipping_fee || 0) === 0 ? 'Complimentary' : '₹' + Number(order.shipping_fee || 0).toLocaleString('en-IN')}</strong></p>
        <p style="margin: 12px 0 0; font-size: 18px; font-family: Georgia, serif; color: #111111;">Total Paid: <strong style="color: #C9A96E;">₹${Number(order.total || 0).toLocaleString('en-IN')}</strong></p>
      </div>
      ${emailFooterHtml}
    `;

    return emailService.send({
      to: customerEmail,
      subject: `Order Confirmation #${(order.id || '').substring(0, 8).toUpperCase()} — TEYA COLLECTIONS`,
      html,
    });
  },

  /**
   * Order Shipped Email
   */
  sendOrderShipped: async (order, tracking, customerEmail) => {
    const html = `
      ${emailHeaderHtml}
      <h2 style="font-family: Georgia, serif; font-size: 22px; font-weight: 400; color: #111111; margin-top: 0;">Your Order is En Route</h2>
      <p>Your order #${(order.id || '').substring(0, 8).toUpperCase()} has been carefully inspected, packed in bespoke muslin wraps, and dispatched with our courier partner.</p>
      
      <div style="background-color: #F9F5F0; padding: 20px; border-radius: 4px; margin: 24px 0; border-left: 3px solid #C9A96E;">
        <p style="margin: 0; font-size: 14px;">Courier: <strong>${tracking.courier || 'BlueDart Air'}</strong></p>
        <p style="margin: 6px 0 0; font-size: 14px;">Airway Bill / Tracking: <strong>${tracking.trackingNumber}</strong></p>
        <div style="margin-top: 16px;">
          <a href="${tracking.trackingUrl}" style="background-color: #111111; color: #FFFFFF; padding: 10px 20px; font-size: 13px; text-decoration: none; border-radius: 2px; display: inline-block;">Track Shipment</a>
        </div>
      </div>
      ${emailFooterHtml}
    `;

    return emailService.send({
      to: customerEmail,
      subject: `Your Handcrafted Order #${(order.id || '').substring(0, 8).toUpperCase()} has Shipped — TEYA COLLECTIONS`,
      html,
    });
  },

  /**
   * Contact Enquiry Alert to Store Owner
   */
  sendContactNotification: async (ownerEmail, submission) => {
    const safeName = escapeHtml(submission.name);
    const safeEmail = escapeHtml(submission.email);
    const safeSubject = escapeHtml(submission.subject || 'General Enquiry');
    const safeMessage = escapeHtml(submission.message).replace(/\n/g, '<br/>');

    const html = `
      ${emailHeaderHtml}
      <h2 style="font-family: Georgia, serif; font-size: 22px; font-weight: 400; color: #111111; margin-top: 0;">New Concierge Enquiry</h2>
      <div style="background-color: #F9F5F0; padding: 16px; border-radius: 4px; margin: 16px 0; font-size: 14px;">
        <p style="margin: 0 0 6px;"><strong>Name:</strong> ${safeName}</p>
        <p style="margin: 0 0 6px;"><strong>Email:</strong> ${safeEmail}</p>
        <p style="margin: 0;"><strong>Topic:</strong> ${safeSubject}</p>
      </div>
      <div style="padding: 16px; border: 1px solid #E5DDD4; border-radius: 4px; font-size: 14px; color: #1A1A1A;">
        ${safeMessage}
      </div>
      ${emailFooterHtml}
    `;

    return emailService.send({
      to: ownerEmail,
      subject: `[Contact Enquiry] ${submission.subject || 'General Enquiry'} — from ${submission.name}`,
      html,
    });
  },

  /**
   * Password Reset Email
   * `resetUrl` carries the single-use token; it is never logged.
   */
  sendPasswordReset: async ({ to, resetUrl, name }) => {
    const safeName = escapeHtml(name || 'there');
    // The URL is generated server-side (domain + hex token), so it is safe to inline.
    const safeUrl = String(resetUrl || '');

    const html = `
      ${emailHeaderHtml}
      <h2 style="font-family: Georgia, serif; font-size: 22px; font-weight: 400; color: #111111; margin-top: 0;">Reset Your Password</h2>
      <p>Hi ${safeName},</p>
      <p>We received a request to reset the password for your TEYA COLLECTIONS account. Click the button below to choose a new password.</p>

      <div style="text-align: center; margin: 28px 0;">
        <a href="${safeUrl}" style="background-color: #111111; color: #FFFFFF; padding: 14px 30px; font-size: 14px; letter-spacing: 1px; text-decoration: none; border-radius: 2px; display: inline-block;">Reset Password</a>
      </div>

      <p style="font-size: 13px; color: #7A6F67;">This link expires in <strong>30 minutes</strong>. If the button doesn't work, copy and paste this URL into your browser:</p>
      <p style="font-size: 12px; word-break: break-all; margin: 4px 0 0;">
        <a href="${safeUrl}" style="color: #A88B58;">${safeUrl}</a>
      </p>

      <div style="background-color: #F9F5F0; padding: 16px; border-radius: 4px; margin-top: 24px; font-size: 13px; color: #7A6F67; line-height: 1.5;">
        If you did not request a password reset, you can safely ignore this email — your password will remain unchanged.
      </div>
      ${emailFooterHtml}
    `;

    return emailService.send({
      to,
      subject: 'Reset Your Password',
      html,
    });
  },

  /**
   * Owner Order Notification
   * Sent to the store owner whenever an order is confirmed (paid or COD).
   * Recipient is STORE_SETTINGS.owner_email (OWNER_EMAIL env → EMAIL_FROM fallback).
   */
  sendOwnerOrderNotification: async (order) => {
    const ownerEmail = STORE_SETTINGS.owner_email;
    if (!ownerEmail) {
      return { success: false, skipped: true, reason: 'OWNER_EMAIL is not configured' };
    }

    const shortId = String(order?.id || '').substring(0, 8).toUpperCase();
    const addr = order?.shipping_address || {};
    const items = Array.isArray(order?.order_items)
      ? order.order_items
      : Array.isArray(order?.items)
        ? order.items
        : [];

    const paymentMethod = String(order?.payment_method || 'online').toUpperCase();
    const status = String(order?.status || 'pending');
    const paidStatuses = ['paid', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
    const paymentStatus =
      order?.payment_status ||
      (paidStatuses.includes(status)
        ? 'Paid'
        : paymentMethod === 'COD'
          ? 'Payable on Delivery'
          : 'Pending');

    const itemsHtml = items.length
      ? items
          .map((item) => {
            const img = item.product_image
              ? `<img src="${escapeHtml(item.product_image)}" alt="${escapeHtml(item.product_name || item.name)}" width="56" height="70" style="object-fit: cover; border-radius: 3px; border: 1px solid #E5DDD4;" />`
              : '';
            const variantParts = [];
            if (item.size) variantParts.push(`Size: ${escapeHtml(item.size)}`);
            if (item.color) variantParts.push(`Colour: ${escapeHtml(item.color)}`);
            const variant = variantParts.length ? variantParts.join(' · ') : 'Single variant';
            const unit = Number(item.unit_price || 0);
            const lineTotal = Number(item.total != null ? item.total : unit * Number(item.quantity || 1));
            return `
        <tr>
          <td style="padding: 12px 8px 12px 0; border-bottom: 1px solid #E5DDD4; vertical-align: top; width: 64px;">${img}</td>
          <td style="padding: 12px 0; border-bottom: 1px solid #E5DDD4; vertical-align: top;">
            <strong style="color: #1A1A1A;">${escapeHtml(item.product_name || item.name || 'Item')}</strong><br/>
            <span style="font-size: 12px; color: #7A6F67;">${variant}</span><br/>
            <span style="font-size: 12px; color: #7A6F67;">Unit: ${formatCurrency(unit)}</span>
          </td>
          <td style="padding: 12px 0; border-bottom: 1px solid #E5DDD4; text-align: center; color: #1A1A1A; vertical-align: top;">${Number(item.quantity || 1)}</td>
          <td style="padding: 12px 0; border-bottom: 1px solid #E5DDD4; text-align: right; color: #1A1A1A; font-weight: 500; vertical-align: top; white-space: nowrap;">${formatCurrency(lineTotal)}</td>
        </tr>`;
          })
          .join('')
      : `<tr><td colspan="4" style="padding: 12px 0; color: #7A6F67; font-size: 13px;">No line items recorded.</td></tr>`;

    const addressHtml = [
      escapeHtml(addr.name || order?.customer_name || '—'),
      addr.phone ? `Phone: ${escapeHtml(addr.phone)}` : null,
      escapeHtml(addr.line1 || ''),
      addr.line2 ? escapeHtml(addr.line2) : null,
      `${escapeHtml(addr.city || '')}${addr.state ? `, ${escapeHtml(addr.state)}` : ''}${addr.pincode ? ` — ${escapeHtml(addr.pincode)}` : ''}`,
    ]
      .filter(Boolean)
      .join('<br/>');

    const html = `
      ${emailHeaderHtml}
      <h2 style="font-family: Georgia, serif; font-size: 22px; font-weight: 400; color: #111111; margin-top: 0;">New Order Received</h2>
      <p>A new order has been confirmed on TEYA COLLECTIONS and is ready for fulfilment.</p>

      <div style="background-color: #F9F5F0; padding: 16px; border-radius: 4px; margin: 20px 0; font-size: 13px; color: #1A1A1A;">
        <p style="margin: 0 0 4px;">Order Reference: <strong>#${escapeHtml(shortId)}</strong></p>
        <p style="margin: 0 0 4px;">Placed: <strong>${escapeHtml(formatDateTime(order?.created_at))}</strong></p>
        <p style="margin: 0 0 4px;">Payment Method: <strong>${escapeHtml(paymentMethod)}</strong></p>
        <p style="margin: 0 0 4px;">Payment Status: <strong>${escapeHtml(paymentStatus)}</strong></p>
        <p style="margin: 0;">Order Status: <strong>${escapeHtml(status.toUpperCase())}</strong></p>
      </div>

      <h3 style="font-family: Georgia, serif; font-size: 16px; font-weight: 400; color: #111111; margin: 20px 0 8px;">Customer</h3>
      <div style="background-color: #F9F5F0; padding: 16px; border-radius: 4px; font-size: 13px; color: #1A1A1A;">
        <p style="margin: 0 0 4px;"><strong>${escapeHtml(order?.customer_name || addr.name || '—')}</strong></p>
        <p style="margin: 0 0 4px;">Email: ${escapeHtml(order?.customer_email || addr.email || '—')}</p>
        <p style="margin: 0;">Phone: ${escapeHtml(addr.phone || '—')}</p>
      </div>

      <h3 style="font-family: Georgia, serif; font-size: 16px; font-weight: 400; color: #111111; margin: 20px 0 8px;">Delivery Address</h3>
      <div style="background-color: #F9F5F0; padding: 16px; border-radius: 4px; font-size: 13px; color: #1A1A1A; line-height: 1.6;">
        ${addressHtml}
      </div>

      <table style="width: 100%; border-collapse: collapse; margin: 24px 0;">
        <thead>
          <tr style="text-align: left; font-size: 12px; letter-spacing: 1px; text-transform: uppercase; color: #7A6F67; border-bottom: 1px solid #1A1A1A;">
            <th style="padding-bottom: 8px;"></th>
            <th style="padding-bottom: 8px;">Item</th>
            <th style="padding-bottom: 8px; text-align: center;">Qty</th>
            <th style="padding-bottom: 8px; text-align: right;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
      </table>

      <div style="text-align: right; margin-top: 16px; font-size: 14px;">
        <p style="margin: 4px 0; color: #7A6F67;">Subtotal: <strong style="color: #1A1A1A;">${formatCurrency(order?.subtotal)}</strong></p>
        ${Number(order?.discount || 0) > 0 ? `<p style="margin: 4px 0; color: #27AE60;">Discount${order?.coupon_code ? ` (${escapeHtml(order.coupon_code)})` : ''}: <strong>-${formatCurrency(order.discount)}</strong></p>` : ''}
        <p style="margin: 4px 0; color: #7A6F67;">Shipping: <strong style="color: #1A1A1A;">${Number(order?.shipping_fee || 0) === 0 ? 'Complimentary' : formatCurrency(order.shipping_fee)}</strong></p>
        <p style="margin: 12px 0 0; font-size: 18px; font-family: Georgia, serif; color: #111111;">Amount Payable: <strong style="color: #C9A96E;">${formatCurrency(order?.total)}</strong></p>
      </div>
      ${emailFooterHtml}
    `;

    return emailService.send({
      to: ownerEmail,
      subject: `New Order Received – Teya Collections | #${shortId}`,
      html,
    });
  },
};

module.exports = emailService;
