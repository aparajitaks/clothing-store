import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Lock, Eye, EyeOff, Loader2, ArrowRight, CheckCircle2, AlertCircle, XCircle } from 'lucide-react';
import api from '../lib/axios';
import useUIStore from '../store/uiStore';
import './AuthPages.css';

const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const PASSWORD_MSG =
  'Password must be at least 8 characters long, containing at least one uppercase letter, one lowercase letter, and one number';

function PasswordField({ id, label, value, onChange, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="auth-field">
      <label className="auth-field__label" htmlFor={id}>
        {label}
      </label>
      <div className="auth-input-wrapper">
        <Lock size={16} className="auth-input-icon" aria-hidden="true" />
        <input
          id={id}
          className="auth-input auth-input--password"
          type={show ? 'text' : 'password'}
          placeholder="••••••••••••••••"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          required
        />
        <button
          type="button"
          className="auth-input-toggle"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          tabIndex={-1}
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const openAuth = useUIStore((s) => s.openAuth);
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');

  const goToLogin = () => {
    navigate('/');
    openAuth('login');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    const errors = {};
    if (!newPassword) {
      errors.newPassword = 'Please enter a new password.';
    } else if (!PASSWORD_RE.test(newPassword)) {
      errors.newPassword = PASSWORD_MSG;
    }
    if (confirmPassword !== newPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword });
      setDone(true);
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.message;
      setError(
        status === 429
          ? 'Too many attempts. Please wait a few minutes and try again.'
          : msg || 'Could not reset your password. Please request a new link.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Missing token — nothing to verify.
  if (!token) {
    return (
      <div className="auth-page">
        <div className="auth-page__card">
          <img src="/logo-mark.png" alt="TEYA COLLECTIONS" className="auth-page__logo" />
          <span className="auth-page__brand">Teya Collections</span>
          <div className="auth-page__state">
            <XCircle size={44} className="auth-page__state-icon auth-page__state-icon--err" />
            <h1 className="auth-page__title">Link Invalid or Expired</h1>
            <p className="auth-page__desc">
              This password reset link is missing or has expired. Please request a new one.
            </p>
            <Link to="/forgot-password" className="btn-primary auth-page__submit">
              Request a New Link
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <motion.div
        className="auth-page__card"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
      >
        <img src="/logo-mark.png" alt="TEYA COLLECTIONS" className="auth-page__logo" />
        <span className="auth-page__brand">Teya Collections</span>

        {done ? (
          <div className="auth-page__state">
            <CheckCircle2 size={44} className="auth-page__state-icon auth-page__state-icon--ok" />
            <h1 className="auth-page__title">Password Reset Successful</h1>
            <p className="auth-page__desc">
              Your password has been reset successfully. You can now sign in with your new password.
            </p>
            <button type="button" className="btn-primary auth-page__submit" onClick={goToLogin}>
              Sign In
            </button>
          </div>
        ) : (
          <>
            <h1 className="auth-page__title">Set a New Password</h1>
            <p className="auth-page__desc">
              Choose a strong password for your TEYA COLLECTIONS account.
            </p>

            <form className="auth-page__form" onSubmit={handleSubmit} noValidate>
              <PasswordField
                id="reset-new-password"
                label="New Password"
                value={newPassword}
                onChange={(v) => {
                  setNewPassword(v);
                  if (fieldErrors.newPassword) setFieldErrors((f) => ({ ...f, newPassword: '' }));
                }}
                autoComplete="new-password"
              />
              {fieldErrors.newPassword && (
                <span className="auth-field__error">{fieldErrors.newPassword}</span>
              )}

              <PasswordField
                id="reset-confirm-password"
                label="Confirm New Password"
                value={confirmPassword}
                onChange={(v) => {
                  setConfirmPassword(v);
                  if (fieldErrors.confirmPassword)
                    setFieldErrors((f) => ({ ...f, confirmPassword: '' }));
                }}
                autoComplete="new-password"
              />
              {fieldErrors.confirmPassword && (
                <span className="auth-field__error">{fieldErrors.confirmPassword}</span>
              )}

              {error && (
                <div className="auth-page__alert" role="alert">
                  <AlertCircle size={16} />
                  <span>{error}</span>
                </div>
              )}

              <button type="submit" className="btn-primary auth-page__submit" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 size={18} className="spinner" />
                    Resetting...
                  </>
                ) : (
                  <>
                    Reset Password
                    <ArrowRight size={18} />
                  </>
                )}
              </button>

              {error && (
                <Link to="/forgot-password" className="auth-page__linkbtn">
                  Request a new reset link
                </Link>
              )}
            </form>
          </>
        )}
      </motion.div>
    </div>
  );
}
