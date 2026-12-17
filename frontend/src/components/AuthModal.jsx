import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Mail, Lock, User, ArrowRight, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import useUIStore from '../store/uiStore';
import useAuthStore from '../store/authStore';
import './AuthModal.css';

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.86c2.26-2.09 3.56-5.17 3.56-8.87z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.7 0 3.99 2.47 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
    </svg>
  );
}

export default function AuthModal() {
  const { authOpen, authMode, closeAuth, setAuthMode } = useUIStore();
  const { signIn, signUpWithPassword, signInWithGoogle } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (authMode === 'login') {
        await signIn(email.trim(), password);
        toast.success('Welcome back to Teya Collections!');
        closeAuth();
        const redirectTo = location.state?.from?.pathname;
        if (redirectTo && redirectTo !== '/') {
          navigate(redirectTo, { replace: true });
        }
      } else {
        // Email sign-up with validation
        if (!email.trim() || !password || !fullName.trim()) {
          throw new Error('Please fill in all required fields');
        }
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match');
        }
        await signUpWithPassword(email.trim(), password, fullName.trim());
        toast.success('We\'ve sent a verification link to your email. Please verify to continue.');
        setAuthMode('login');
      }
    } catch (err) {
      console.error('Auth error:', err);

      // Map Supabase error messages to user-friendly text
      const msg = err.message || '';
      let friendlyMsg = 'Authentication failed. Please try again.';

      if (msg === 'Failed to fetch' || msg.includes('Network') || msg.includes('CORS') || (!err.response && !msg)) {
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://teyacollections.com';
        friendlyMsg =
          `Network error (CORS). In Supabase Dashboard → Authentication → URL Configuration → Redirect URLs, add: ${origin}`;
      } else if (msg.includes('Email not confirmed')) {
        friendlyMsg = 'Please check your inbox and confirm your email before signing in.';
      } else if (msg.includes('Invalid login credentials') || msg.includes('email') || msg.includes('not found')) {
        friendlyMsg = 'Incorrect email or password. Please try again.';
      } else if (msg.includes('already registered') || msg.includes('User already registered')) {
        friendlyMsg = 'An account with this email already exists. Try signing in.';
      } else if (msg.includes('Password should be') || msg.includes('password is too weak')) {
        friendlyMsg = 'Password must be at least 8 characters long, containing at least one uppercase letter, one lowercase letter, and one number';
      } else if (msg.includes('rate limit') || msg.includes('too many')) {
        friendlyMsg = 'Too many attempts. Please wait a minute and try again.';
      } else if (msg) {
        friendlyMsg = msg;
      }

      toast.error(friendlyMsg, { duration: 8000 });
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (googleLoading || loading) return;
    setGoogleLoading(true);
    try {
      // On success Supabase redirects the browser to Google, so this never resolves.
      await signInWithGoogle(location.state?.from?.pathname || '/account');
    } catch (err) {
      console.error('Google sign-in error:', err);
      toast.error(err.message || 'Could not start Google sign-in. Please try again.');
      setGoogleLoading(false);
    }
  };

  const handleForgotPassword = () => {
    closeAuth();
    navigate('/forgot-password');
  };

  return (
    <AnimatePresence>
      {authOpen && (
        <div className="auth-overlay">
          {/* Backdrop */}
          <motion.div
            className="auth-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeAuth}
          />

          {/* Modal card */}
          <motion.div
            className="auth-modal"
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
          >
            <button className="auth-modal__close" onClick={closeAuth} aria-label="Close">
              <X size={20} />
            </button>

            {/* Header */}
            <div className="auth-modal__header">
              <img
                src="/logo-mark.png"
                alt="TEYA COLLECTIONS"
                className="auth-modal__logo-mark"
              />
              <span className="auth-modal__brand">Teya Collections</span>
              <h2 className="auth-modal__title">
                {authMode === 'login' ? 'Welcome Back' : 'Create an Account'}
              </h2>
              <p className="auth-modal__sub">
                {authMode === 'login'
                  ? 'Sign in to access your orders, wishlist, and bespoke recommendations.'
                  : 'Join the world of timeless fashion and enjoy exclusive access to new arrivals.'}
              </p>
            </div>

            {/* Social sign-in */}
            <button
              type="button"
              className="auth-google"
              onClick={handleGoogleSignIn}
              disabled={googleLoading || loading}
            >
              {googleLoading ? <Loader2 size={18} className="spinner" /> : <GoogleIcon />}
              <span>Continue with Google</span>
            </button>

            <div className="auth-divider">
              <span>or continue with email</span>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="auth-modal__form" noValidate={false}>

              {/* Full Name (Registration only) */}
              {authMode === 'register' && (
                <div className="auth-field">
                  <label className="auth-field__label" htmlFor="auth-fullname">Full Name</label>
                  <div className="auth-input-wrapper">
                    <User size={16} className="auth-input-icon" aria-hidden="true" />
                    <input
                      id="auth-fullname"
                      className="auth-input"
                      type="text"
                      placeholder="Sabina Sharma"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      autoComplete="name"
                    />
                  </div>
                </div>
              )}

              {/* Email */}
              <div className="auth-field">
                <label className="auth-field__label" htmlFor="auth-email">Email Address</label>
                <div className="auth-input-wrapper">
                  <Mail size={16} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="auth-email"
                    className="auth-input"
                    type="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="auth-field">
                <label className="auth-field__label" htmlFor="auth-password">Password</label>
                <div className="auth-input-wrapper">
                  <Lock size={16} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="auth-password"
                    className="auth-input"
                    type="password"
                    placeholder="••••••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={authMode === 'register' ? 8 : undefined}
                    autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  />
                </div>
              </div>

              {/* Forgot password (login only) */}
              {authMode === 'login' && (
                <div className="auth-forgot-row">
                  <button
                    type="button"
                    className="auth-forgot-link"
                    onClick={handleForgotPassword}
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              {/* Confirm Password (Registration only) */}
              {authMode === 'register' && (
                <div className="auth-field">
                  <label className="auth-field__label" htmlFor="auth-confirm-password">Confirm Password</label>
                  <div className="auth-input-wrapper">
                    <Lock size={16} className="auth-input-icon" aria-hidden="true" />
                    <input
                      id="auth-confirm-password"
                      className="auth-input"
                      type="password"
                      placeholder="••••••••••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                    />
                  </div>
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                className="btn-primary btn-block"
                disabled={loading}
                style={{ marginTop: '0.25rem' }}
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="spinner" />
                    Please wait...
                  </>
                ) : (
                  <>
                    {authMode === 'login' ? 'Sign In' : 'Create Account'}
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            {/* Footer */}
            <div className="auth-modal__footer">
              {authMode === 'login' ? (
                <p>
                  Don&apos;t have an account?{' '}
                  <button type="button" onClick={() => setAuthMode('register')}>
                    Create one
                  </button>
                </p>
              ) : (
                <p>
                  Already have an account?{' '}
                  <button type="button" onClick={() => setAuthMode('login')}>
                    Sign in
                  </button>
                </p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}