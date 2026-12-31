
import React, { useState } from 'react';
import './Auth.css';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from './lib/supabase';
import {
  Mail, Lock, User, Eye, EyeOff, ArrowRight, BarChart3,
  CheckCircle2, Loader2, ShieldCheck, ArrowLeft, AlertCircle,
  Sparkles
} from 'lucide-react';

export default function Auth() {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const resetMessages = () => {
    setError('');
    setMessage('');
  };

  const switchMode = (nextMode) => {
    resetMessages();
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  // Google OAuth Login
  const handleGoogleLogin = async () => {
    resetMessages();
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (error) throw error;

    } catch (err) {
      setError(err.message || 'Unable to continue with Google.');
      setLoading(false);
    }
  };

  // Email Signup, Login and Password Reset
  const handleSubmit = async (e) => {
    e.preventDefault();
    resetMessages();

    if (!email.trim()) {
      return setError('Please enter your email address.');
    }

    if (mode === 'signup' && !name.trim()) {
      return setError('Please enter your full name.');
    }

    if (mode !== 'forgot' && password.length < 6) {
      return setError('Password must be at least 6 characters.');
    }

    if (mode === 'signup' && password !== confirmPassword) {
      return setError('Passwords do not match.');
    }

    setLoading(true);

    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/`,
            data: {
              full_name: name.trim(),
              app_name: 'DataLensAI',
            },
          },
        });

        if (error) throw error;

        if (data.session) {
          setMessage('Your DataLensAI account has been created successfully.');
          setMode('login');
          setPassword('');
        } else {
          setMode('confirmation');
          setMessage(`A confirmation link was requested for ${email.trim()}.`);
        }

      } else if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;

      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo: `${window.location.origin}/`,
          }
        );

        if (error) throw error;

        setMessage(
          'If an account exists, a password reset link will be sent.'
        );
      }

    } catch (err) {
      const msg = err?.message || '';

      if (msg.toLowerCase().includes('rate limit')) {
        setError(
          'Email sending limit reached. Please use Google sign-in or try again later. Configure custom SMTP for reliable email delivery.'
        );

      } else if (msg.toLowerCase().includes('user already registered')) {
        setError(
          'This email is already registered. Please sign in instead.'
        );

      } else if (msg.toLowerCase().includes('invalid login credentials')) {
        setError(
          'Incorrect email or password. Please try again.'
        );

      } else {
        setError(msg || 'Something went wrong. Please try again.');
      }

    } finally {
      setLoading(false);
    }
  };

  // Reusable Input Component
  const input = (
    label,
    Icon,
    value,
    setter,
    type,
    placeholder,
    autoComplete
  ) => (
    <div className="dl-field">
      <label>{label}</label>

      <div className="dl-input-wrap">
        <Icon size={18} className="dl-input-icon" />

        <input
          type={type}
          value={value}
          placeholder={placeholder}
          onChange={(e) => setter(e.target.value)}
          autoComplete={autoComplete}
          required
        />
      </div>
    </div>
  );

  return (
    <main className="dl-auth-page">

      {/* LEFT BRAND PANEL */}

      <section className="dl-brand-panel">

        <div className="dl-brand">
          <div className="dl-brand-mark">
            <BarChart3 size={23} />
          </div>
          <span>DataLensAI</span>
        </div>

        <div className="dl-brand-content">

          <div className="dl-kicker">
            <Sparkles size={13} />
            INTELLIGENCE THAT MOVES BUSINESS
          </div>

          <h1>
            Turn your data into <span>better decisions.</span>
          </h1>

          <p>
            Bring your datasets together, uncover meaningful patterns
            and transform complex information into clear business intelligence.
          </p>

          <div className="dl-preview">

            <div className="dl-preview-top">
              <span>Analytics overview</span>

              <span className="dl-live">
                <i /> LIVE WORKSPACE
              </span>
            </div>

            <div className="dl-preview-stats">

              <div className="dl-stat">
                <small>Data insights</small>
                <strong>2.4k</strong>
                <em>↗ 12.8%</em>
              </div>

              <div className="dl-stat">
                <small>Processed rows</small>
                <strong>48.6k</strong>
                <em>↗ 8.2%</em>
              </div>

              <div className="dl-stat">
                <small>Data quality</small>
                <strong>98.4%</strong>
                <em>↗ 4.6%</em>
              </div>

            </div>

            <div className="dl-chart" aria-label="Decorative analytics chart">
              {[34, 48, 41, 68, 54, 78, 62, 91, 73, 100, 82, 94].map(
                (h, i) => (
                  <span key={i} style={{ height: `${h}%` }} />
                )
              )}
            </div>

          </div>

          <div className="dl-benefits">
            <div className="dl-benefit">
              <CheckCircle2 size={15} />
              Intelligent data analysis
            </div>

            <div className="dl-benefit">
              <CheckCircle2 size={15} />
              Interactive dashboards
            </div>

            <div className="dl-benefit">
              <CheckCircle2 size={15} />
              Actionable insights
            </div>
          </div>

        </div>

        <div className="dl-brand-footer">
          © 2026 DataLensAI · Owned by Piyush Agar
        </div>

      </section>

      {/* RIGHT AUTH PANEL */}

      <section className="dl-form-panel">

        <motion.div
          className="dl-form-card"
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >

          <div className="dl-mobile-brand">
            <div className="dl-brand-mark">
              <BarChart3 size={21} />
            </div>
            DataLensAI
          </div>

          <div className="dl-form-icon">
            {mode === 'confirmation' ? (
              <Mail size={24} />
            ) : mode === 'forgot' ? (
              <Lock size={23} />
            ) : (
              <ShieldCheck size={24} />
            )}
          </div>

          <h2>
            {mode === 'login' && 'Welcome back'}
            {mode === 'signup' && 'Create your account'}
            {mode === 'forgot' && 'Reset your password'}
            {mode === 'confirmation' && 'Check your inbox'}
          </h2>

          <p className="dl-subtitle">
            {mode === 'login' &&
              'Sign in to continue to your analytics workspace.'}

            {mode === 'signup' &&
              'Create an account and make more of your data.'}

            {mode === 'forgot' &&
              'Enter your email address and we’ll send reset instructions.'}

            {mode === 'confirmation' &&
              'Your account is almost ready. Check your email for the verification link.'}
          </p>

          <AnimatePresence mode="wait">

            {error && (
              <motion.div
                key="error"
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="dl-alert dl-error"
              >
                <AlertCircle size={17} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </motion.div>
            )}

            {message && mode !== 'confirmation' && (
              <motion.div
                key="success"
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                className="dl-alert dl-success"
              >
                <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                <span>{message}</span>
              </motion.div>
            )}

          </AnimatePresence>

          {mode === 'confirmation' ? (

            <>
              <div className="dl-confirm">

                <div className="dl-confirm-icon">
                  <Mail size={28} />
                </div>

                <h3>Check your email</h3>

                <p>{email}</p>

                <p>
                  If Supabase sent a confirmation email, open it and follow
                  the link to activate your account. If delivery is delayed,
                  check your spam folder.
                </p>

              </div>

              <button
                className="dl-primary"
                onClick={() => switchMode('login')}
              >
                Back to sign in
                <ArrowRight size={16} />
              </button>
            </>

          ) : (

            <>

              <form className="dl-form" onSubmit={handleSubmit}>

                {mode === 'signup' &&
                  input(
                    'Full name',
                    User,
                    name,
                    setName,
                    'text',
                    'Your full name',
                    'name'
                  )}

                {input(
                  'Email address',
                  Mail,
                  email,
                  setEmail,
                  'email',
                  'you@example.com',
                  'email'
                )}

                {mode !== 'forgot' && (

                  <div className="dl-field">

                    <label>Password</label>

                    <div className="dl-input-wrap dl-password-wrap">

                      <Lock size={18} className="dl-input-icon" />

                      <input
                        type={showPassword ? 'text' : 'password'}
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete={
                          mode === 'login'
                            ? 'current-password'
                            : 'new-password'
                        }
                        minLength={6}
                        required
                      />

                      <button
                        type="button"
                        className="dl-eye"
                        onClick={() => setShowPassword(v => !v)}
                        aria-label={
                          showPassword ? 'Hide password' : 'Show password'
                        }
                      >
                        {showPassword ? (
                          <EyeOff size={18} />
                        ) : (
                          <Eye size={18} />
                        )}
                      </button>

                    </div>
                  </div>

                )}

                {mode === 'signup' && (

                  <div className="dl-field">

                    <label>Confirm password</label>

                    <div className="dl-input-wrap">

                      <Lock size={18} className="dl-input-icon" />

                      <input
                        type="password"
                        placeholder="Re-enter your password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        minLength={6}
                        required
                      />

                    </div>
                  </div>

                )}

                {mode === 'login' && (
                  <div className="dl-forgot">
                    <button
                      type="button"
                      className="dl-link"
                      onClick={() => switchMode('forgot')}
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <button
                  className="dl-primary"
                  type="submit"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 size={17} />
                      Please wait...
                    </>
                  ) : (
                    <>
                      {mode === 'login'
                        ? 'Sign in'
                        : mode === 'signup'
                        ? 'Create account'
                        : 'Send reset link'}

                      <ArrowRight size={17} />
                    </>
                  )}
                </button>

              </form>

              {mode !== 'forgot' && (

                <>
                  <div className="dl-divider">
                    OR CONTINUE WITH
                  </div>

                  <button
                    className="dl-google"
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={loading}
                  >

                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 48 48"
                      aria-hidden="true"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.02 13.22l7.98 6.19C11.9 13.72 17.55 9.5 24 9.5z"
                      />

                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.72 7.18l7.28 5.64c4.25-3.92 7.48-9.69 7.48-17.29z"
                      />

                      <path
                        fill="#FBBC05"
                        d="M10.01 28.59A14.4 14.4 0 0 1 9.25 24c0-1.6.28-3.14.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.58 10.78z"
                      />

                      <path
                        fill="#34A853"
                        d="M24 48c6.47 0 11.9-2.13 15.5-6.16l-7.28-5.64c-2.02 1.36-4.59 2.17-8.22 2.17-6.45 0-12.1-4.22-14-9.99l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />

                    </svg>

                    Continue with Google

                  </button>
                </>

              )}

              <div className="dl-switch">

                {mode === 'login' && (
                  <>
                    Don't have an account?{' '}
                    <button
                      className="dl-link"
                      onClick={() => switchMode('signup')}
                    >
                      Create account
                    </button>
                  </>
                )}

                {mode === 'signup' && (
                  <>
                    Already have an account?{' '}
                    <button
                      className="dl-link"
                      onClick={() => switchMode('login')}
                    >
                      Sign in
                    </button>
                  </>
                )}

                {mode === 'forgot' && (
                  <button
                    className="dl-link dl-back"
                    onClick={() => switchMode('login')}
                  >
                    <ArrowLeft size={14} />
                    Back to sign in
                  </button>
                )}

              </div>

            </>

          )}

          <div className="dl-secure">
            <ShieldCheck size={14} />
            Secure authentication powered by Supabase
          </div>

        </motion.div>

      </section>

    </main>
  );
}
