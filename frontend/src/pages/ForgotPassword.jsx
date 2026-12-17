import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, ArrowRight, Loader2, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import api from '../lib/axios';
import useUIStore from '../store/uiStore';
import './AuthPages.css';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const openAuth = useUIStore((s) => s.openAuth);

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');

  const goToLogin = () => {
    navigate('/');
    openAuth('login');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setFieldError('');

    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setFieldError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email: value });
      setSubmitted(true);
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.message;
      setError(
        status === 429
          ? 'Too many reset requests. Please wait a few minutes and try again.'
          : msg || 'Something went wrong. Please try again in a moment.'
      );
    } finally {
      setLoading(false);
    }
  };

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

        {submitted ? (
          <div className="auth-page__state">
            <CheckCircle2 size={44} className="auth-page__state-icon auth-page__state-icon--ok" />
            <h1 className="auth-page__title">Check Your Inbox</h1>
            <p className="auth-page__desc">
              If an account exists with this email address, you will receive a password reset link
              shortly. The link expires in 30 minutes.
            </p>
            <p className="auth-page__desc auth-page__desc--muted">
              Didn&apos;t receive it? Check your spam folder, or try again with a different address.
            </p>
            <button type="button" className="btn-primary auth-page__submit" onClick={goToLogin}>
              Back to Sign In
            </button>
            <button
              type="button"
              className="auth-page__linkbtn"
              onClick={() => setSubmitted(false)}
            >
              Resend to a different email
            </button>
          </div>
        ) : (
          <>
            <h1 className="auth-page__title">Forgot Your Password?</h1>
            <p className="auth-page__desc">
              Enter your registered email address and we&apos;ll send you a link to reset your
              password.
            </p>

            <form className="auth-page__form" onSubmit={handleSubmit} noValidate>
              <div className="auth-field">
                <label className="auth-field__label" htmlFor="forgot-email">
                  Email Address
                </label>
                <div className="auth-input-wrapper">
                  <Mail size={16} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="forgot-email"
                    className="auth-input"
                    type="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldError) setFieldError('');
                    }}
                    autoComplete="email"
                    required
                  />
                </div>
                {fieldError && <span className="auth-field__error">{fieldError}</span>}
              </div>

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
                    Sending...
                  </>
                ) : (
                  <>
                    Send Reset Link
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            <Link to="/" onClick={() => openAuth('login')} className="auth-page__back">
              <ArrowLeft size={15} />
              Back to Login
            </Link>
          </>
        )}
      </motion.div>
    </div>
  );
}
