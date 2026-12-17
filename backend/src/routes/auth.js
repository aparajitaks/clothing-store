const express = require('express');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const supabase = require('../config/db');
const emailService = require('../services/emailService');
const { success, badRequest, error } = require('../utils/apiResponse');

const router = express.Router();

const TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Matches the policy enforced at registration (see authStore.signUpWithPassword)
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const GENERIC_MESSAGE =
  'If an account exists with this email address, you will receive a password reset link shortly.';

/** SHA-256 the raw token; only the hash is ever stored or queried. */
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Public site origin used to build the reset link. */
function siteBaseUrl() {
  const configured = process.env.APP_URL || process.env.CLIENT_URL || '';
  const first = configured.split(',')[0].trim().replace(/\/+$/, '');
  return first || 'https://teyacollections.com';
}

// Rate limiters: throttle by IP to prevent reset-email flooding and token brute-force.
const forgotLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many reset requests, please try again later.' },
});

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts, please try again later.' },
});

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 * Always returns the same generic message (no account enumeration).
 */
router.post('/forgot-password', forgotLimiter, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();

    if (!EMAIL_RE.test(email)) {
      return badRequest(res, 'Please provide a valid email address.');
    }

    // Do the work but never let it change the outward response.
    if (supabase) {
      try {
        const token = crypto.randomBytes(32).toString('hex'); // 32 bytes of entropy
        const tokenHash = hashToken(token);
        const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();

        const { data: userId, error: rpcError } = await supabase.rpc('create_password_reset', {
          p_email: email,
          p_token_hash: tokenHash,
          p_expires_at: expiresAt,
        });

        if (!rpcError && userId) {
          const resetUrl = `${siteBaseUrl()}/reset-password?token=${token}`;
          await emailService.sendPasswordReset({ to: email, resetUrl });
        } else if (rpcError) {
          console.warn('forgot-password rpc error:', rpcError.message);
        }
      } catch (innerErr) {
        // Swallow — the client must not learn whether the account exists.
        console.warn('forgot-password internal error:', innerErr.message);
      }
    }

    return success(res, null, GENERIC_MESSAGE);
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/reset-password
 * Body: { token, newPassword }
 * Verifies the hashed token, then writes the new password via the Supabase
 * admin API (the credential source of truth) and consumes the token.
 */
router.post('/reset-password', resetLimiter, async (req, res, next) => {
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!token) {
      return badRequest(res, 'This reset link is invalid. Please request a new one.');
    }
    if (!PASSWORD_RE.test(newPassword)) {
      return badRequest(
        res,
        'Password must be at least 8 characters long, containing at least one uppercase letter, one lowercase letter, and one number'
      );
    }
    if (!supabase) {
      return error(res, 'Password reset is temporarily unavailable. Please try again later.', 503);
    }

    const tokenHash = hashToken(token);
    const nowIso = new Date().toISOString();

    // Atomic single-use claim: delete the row only if it is unused & unexpired.
    // Anything invalid (used, expired, unknown) deletes nothing and returns no row.
    const { data: claimed, error: claimError } = await supabase
      .from('password_resets')
      .delete()
      .eq('token_hash', tokenHash)
      .is('used_at', null)
      .gt('expires_at', nowIso)
      .select('user_id')
      .maybeSingle();

    if (claimError) throw claimError;

    if (!claimed?.user_id) {
      return badRequest(res, 'This reset link is invalid or has expired. Please request a new one.');
    }

    // Credentials live in Supabase Auth — update via the admin API.
    const { error: updateError } = await supabase.auth.admin.updateUserById(claimed.user_id, {
      password: newPassword,
    });

    if (updateError) {
      console.warn('reset-password update failed:', updateError.message);
      // Token already consumed (fail-closed): user must request a new link.
      return badRequest(res, 'Could not reset the password. Please request a new link.');
    }

    // Invalidate any sibling tokens for this user.
    await supabase.from('password_resets').delete().eq('user_id', claimed.user_id);

    return success(res, null, 'Your password has been reset successfully.');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
