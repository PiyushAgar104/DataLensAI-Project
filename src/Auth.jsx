
import React, { useEffect, useState } from 'react';
import './Auth.css';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from './lib/supabase';
import { getAuthRedirectUrl, hasValidSupabaseSession } from './lib/authCallback';
import {
  Mail, Lock, User, Eye, EyeOff, ArrowRight,
  CheckCircle2, Loader2, ShieldCheck, ArrowLeft, AlertCircle,
  Sparkles, BarChart3, LayoutDashboard, LineChart, Database,
  Lightbulb, FileDown, TrendingUp, FileSpreadsheet, Table2
} from 'lucide-react';
import BrandLogo from './components/BrandLogo';

const authFeatures = [
  {
    icon: BarChart3,
    title: 'Smart Data Analysis',
    description: 'Analyze datasets and discover meaningful patterns.',
  },
  {
    icon: LayoutDashboard,
    title: 'Interactive Dashboards',
    description: 'Understand your data through visual charts and metrics.',
  },
  {
    icon: LineChart,
    title: 'Data Visualization',
    description: 'Present complex information through clear visualizations.',
  },
  {
    icon: Database,
    title: 'Dataset Management',
    description: 'Upload, organize, and access your datasets.',
  },
  {
    icon: Lightbulb,
    title: 'Insight Generation',
    description: 'Identify trends and useful information from your data.',
  },
  {
    icon: FileDown,
    title: 'Reports & Exports',
    description: 'Turn your analysis into shareable reports.',
  },
];

export default function Auth({
  initialMode = 'login',
  initialEmail = '',
  onResetComplete,
  onSignOut,
  onBackToLanding,
  recoveryLinkError,
  recoverySessionValid = false,
  verificationRequired = false,
}) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = window.setTimeout(
      () => setResendCooldown((remaining) => Math.max(0, remaining - 1)),
      1000
    );
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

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
          redirectTo: getAuthRedirectUrl(window.location.href),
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

    if ((mode === 'signup' || mode === 'reset') && password !== confirmPassword) {
      return setError('Passwords do not match.');
    }

    setLoading(true);

    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: getAuthRedirectUrl(window.location.href),
            data: {
              full_name: name.trim(),
              app_name: 'DataLensAI',
            },
          },
        });

        if (error) throw error;

        if (data.session) {
          if (data.user?.email_confirmed_at || data.user?.confirmed_at) {
            setMessage('Your DataLensAI account has been created successfully.');
            setMode('login');
            setPassword('');
          } else {
            setMode('confirmation');
            setMessage('Verify your email address before accessing your workspace.');
          }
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
            redirectTo: getAuthRedirectUrl(window.location.href, true),
          }
        );

        if (error) throw error;

        setMessage(
          'If an account exists, a password reset link will be sent.'
        );

      } else if (mode === 'reset') {
        if (!recoverySessionValid) {
          setError('This password reset link is invalid or expired. Request a new reset link.');
          setMode('reset-error');
          return;
        }
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !hasValidSupabaseSession(sessionData?.session)) {
          setError('This password reset link is invalid or expired. Request a new reset link.');
          setMode('reset-error');
          return;
        }
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setMessage('Your password has been updated.');
        setPassword('');
        setConfirmPassword('');
        onResetComplete?.();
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

      } else if (
        msg.toLowerCase().includes('email not confirmed')
        || msg.toLowerCase().includes('email not verified')
      ) {
        setMode('confirmation');
        setMessage('Verify your email address before accessing your workspace.');

      } else if (
        mode === 'reset'
        && /expired|invalid|refresh token|session not found/i.test(msg)
      ) {
        setMode('reset-error');
        setError('This password reset link is invalid or expired. Request a new reset link.');

      } else {
        setError(msg || 'Something went wrong. Please try again.');
      }

    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    resetMessages();
    if (!email.trim()) {
      setError('Enter your email address to request a verification link.');
      return;
    }
    if (resendCooldown > 0) return;

    setLoading(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: getAuthRedirectUrl(window.location.href) },
      });
      if (error) throw error;
      setMessage('If the account can be verified, a new link will be sent.');
      setResendCooldown(60);
    } catch (err) {
      const msg = err?.message || '';
      setError(msg.toLowerCase().includes('rate limit')
        ? 'Email sending limit reached. Please wait before requesting another link.'
        : msg || 'Unable to request a verification email. Please try again later.');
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
  ) => {
    const inputId = `dl-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    return (
      <div className="dl-field">
        <label htmlFor={inputId}>{label}</label>

        <div className="dl-input-wrap">
          <Icon size={18} className="dl-input-icon" aria-hidden="true" />

          <input
            id={inputId}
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
  };

  return (
    <main className="dl-auth-page">

      {/* LEFT BRAND PANEL */}

      <section className="dl-brand-panel" aria-label="DataLensAI product preview">
        <div className="dl-brand-header">
          <BrandLogo className="dl-brand" markSize={43} />
          <span className="dl-brand-header-label">DATA WORKSPACE</span>
        </div>

        <div className="dl-brand-content">
          <div className="dl-kicker">
            <Sparkles size={14} aria-hidden="true" />
            A CLEARER VIEW OF YOUR DATA
          </div>

          <h1 aria-label="Turning Ideas into Better Decisions.">
            <span className="dl-headline-graphite">Turning Ideas</span>{' '}
            <span className="dl-headline-emerald">into Better</span>{' '}
            <span className="dl-headline-graphite">Decisions.</span>
          </h1>

          <p className="dl-brand-description">
            Transform your data into meaningful insights and make smarter business decisions.
          </p>

          <section className="dl-preview" aria-label="Illustrative analytics workspace preview">
            <div className="dl-preview-top">
              <div>
                <span className="dl-preview-eyebrow">WORKSPACE OVERVIEW</span>
                <h2>Analytics snapshot</h2>
              </div>
              <span className="dl-sample-badge">ILLUSTRATIVE SAMPLE</span>
            </div>

            <div className="dl-preview-stats">
              <article className="dl-stat">
                <span className="dl-stat-icon"><TrendingUp size={15} aria-hidden="true" /></span>
                <small>Revenue</small>
                <strong>₹1.28L</strong>
                <em>Sample total</em>
              </article>
              <article className="dl-stat">
                <span className="dl-stat-icon"><Table2 size={15} aria-hidden="true" /></span>
                <small>Orders</small>
                <strong>2,486</strong>
                <em>Sample rows</em>
              </article>
              <article className="dl-stat">
                <span className="dl-stat-icon"><Database size={15} aria-hidden="true" /></span>
                <small>Columns</small>
                <strong>8</strong>
                <em>Example dataset</em>
              </article>
            </div>

            <div className="dl-preview-workspace">
              <article className="dl-preview-card dl-preview-chart-card">
                <div className="dl-preview-card-heading">
                  <div>
                    <span className="dl-preview-eyebrow">TREND</span>
                    <h3>Weekly revenue</h3>
                  </div>
                  <BarChart3 size={17} aria-hidden="true" />
                </div>
                <div
                  className="dl-chart"
                  role="img"
                  aria-label="Illustrative weekly revenue trend, Monday through Sunday"
                >
                  {[38, 56, 46, 72, 59, 84, 68].map((height, index) => (
                    <span key={index} style={{ height: `${height}%` }} />
                  ))}
                </div>
                <div className="dl-chart-labels" aria-hidden="true">
                  <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span>
                  <span>Fri</span><span>Sat</span><span>Sun</span>
                </div>
              </article>

              <article className="dl-preview-card dl-preview-insight-card">
                <span className="dl-preview-eyebrow">SAMPLE INSIGHT</span>
                <div className="dl-insight-title">
                  <span><Lightbulb size={16} aria-hidden="true" /></span>
                  <strong>Regional performance</strong>
                </div>
                <p>West leads sales in this illustrative dataset.</p>
                <div className="dl-insight-meter" aria-hidden="true"><span /></div>
                <small>Example finding · not live account data</small>
              </article>
            </div>

            <article className="dl-preview-card dl-preview-dataset-card">
              <div className="dl-preview-card-heading">
                <div>
                  <span className="dl-preview-eyebrow">DATASET PREVIEW</span>
                  <h3>sample_sales.csv</h3>
                </div>
                <FileSpreadsheet size={17} aria-hidden="true" />
              </div>
              <div className="dl-preview-table-wrap">
                <table>
                  <caption className="dl-visually-hidden">Illustrative sales dataset preview</caption>
                  <thead><tr><th>Product</th><th>Region</th><th>Sales</th></tr></thead>
                  <tbody>
                    <tr><td>Desk lamp</td><td>West</td><td>₹12,400</td></tr>
                    <tr><td>Notebook set</td><td>South</td><td>₹8,750</td></tr>
                  </tbody>
                </table>
              </div>
            </article>

            <div className="dl-preview-report">
              <span className="dl-report-icon"><FileDown size={16} aria-hidden="true" /></span>
              <div><strong>Monthly sales summary</strong><small>Example report preview · ready to share</small></div>
              <ArrowRight size={15} aria-hidden="true" />
            </div>

            <p className="dl-preview-disclaimer">
              Illustrative sample only. Your workspace shows analysis from your own data.
            </p>
          </section>

          <section className="dl-feature-section" aria-labelledby="dl-feature-heading">
            <div className="dl-feature-heading">
              <div>
                <span className="dl-preview-eyebrow">MADE FOR YOUR WORKFLOW</span>
                <h2 id="dl-feature-heading">From dataset to decision</h2>
              </div>
              <LayoutDashboard size={20} aria-hidden="true" />
            </div>
            <ul className="dl-feature-grid">
              {authFeatures.map(({ icon: Icon, title, description }) => (
                <li className="dl-feature-card" key={title}>
                  <span className="dl-feature-icon"><Icon size={19} aria-hidden="true" /></span>
                  <div><h3>{title}</h3><p>{description}</p></div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <footer className="dl-brand-footer">
          <strong>DataLensAI</strong>
          <span>Turning Ideas into Better Decisions.</span>
          <small>By Piyush Agar</small>
        </footer>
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
            <BrandLogo markSize={36} />
          </div>

          {onBackToLanding && (
            <button
              type="button"
              className="dl-link dl-back-to-site"
              onClick={onBackToLanding}
            >
              <ArrowLeft size={14} /> Back to DataLensAI
            </button>
          )}

          <div className="dl-form-icon">
            {mode === 'confirmation' ? (
              <Mail size={24} />
            ) : mode === 'forgot' ? (
              <Lock size={23} />
            ) : mode === 'reset' ? (
              <Lock size={23} />
            ) : mode === 'reset-error' ? (
              <AlertCircle size={23} />
            ) : (
              <ShieldCheck size={24} />
            )}
          </div>

          <h2>
            {mode === 'login' && 'Welcome back'}
            {mode === 'signup' && 'Create your account'}
            {mode === 'forgot' && 'Reset your password'}
            {mode === 'reset' && 'Choose a new password'}
            {mode === 'reset-error' && 'Reset link unavailable'}
            {mode === 'confirmation' && 'Check your inbox'}
          </h2>

          <p className="dl-subtitle">
            {mode === 'login' &&
              'Sign in to continue to your analytics workspace.'}

            {mode === 'signup' &&
              'Create an account and make more of your data.'}

            {mode === 'forgot' &&
              'Enter your email address and we’ll send reset instructions.'}

            {mode === 'reset' &&
              'Choose a new password for your DataLensAI account.'}

            {mode === 'reset-error' &&
              'This link cannot authorize a password change. Request a fresh reset link.'}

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
                role="alert"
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
                role="status"
              >
                <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                <span>{message}</span>
              </motion.div>
            )}

          </AnimatePresence>

          {mode === 'confirmation' || mode === 'reset-error' ? (

            <>
              <div className="dl-confirm">

                <div className="dl-confirm-icon">
                  {mode === 'confirmation' ? <Mail size={28} /> : <AlertCircle size={26} />}
                </div>

                <h3>{mode === 'confirmation' ? 'Check your email' : 'Reset link unavailable'}</h3>

                {email && <p>{email}</p>}

                {message && <div className="dl-confirm-message" role="status">{message}</div>}

                <p>
                  {mode === 'confirmation'
                    ? 'Open the confirmation link to verify this address before accessing protected workspace features. If delivery is delayed, check your spam folder.'
                    : recoveryLinkError || error || 'This password reset link is invalid or expired. Request a new reset link.'}
                </p>

              </div>

              {mode === 'confirmation' ? (
                <button
                  className="dl-google dl-resend"
                  type="button"
                  onClick={handleResendVerification}
                  disabled={loading || resendCooldown > 0}
                >
                  {loading ? 'Requesting link…' : resendCooldown > 0 ? `Try again in ${resendCooldown}s` : 'Resend verification email'}
                </button>
              ) : (
                <button
                  className="dl-google dl-resend"
                  type="button"
                  onClick={() => switchMode('forgot')}
                >
                  Request a new reset link
                </button>
              )}

              {mode === 'confirmation' && verificationRequired ? (
                <button className="dl-link dl-signout" type="button" onClick={onSignOut}>
                  Sign out and use another account
                </button>
              ) : (
                <button
                  className="dl-primary dl-confirm-back"
                  type="button"
                  onClick={() => switchMode('login')}
                >
                  Back to sign in
                  <ArrowRight size={16} />
                </button>
              )}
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

                    <label htmlFor="dl-password">Password</label>

                    <div className="dl-input-wrap dl-password-wrap">

                      <Lock size={18} className="dl-input-icon" />

                      <input
                        id="dl-password"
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

                {(mode === 'signup' || mode === 'reset') && (

                  <div className="dl-field">

                    <label htmlFor="dl-confirm-password">Confirm password</label>

                    <div className="dl-input-wrap">

                      <Lock size={18} className="dl-input-icon" />

                      <input
                        id="dl-confirm-password"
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
                        : mode === 'reset'
                          ? 'Update password'
                          : 'Send reset link'}

                      <ArrowRight size={17} />
                    </>
                  )}
                </button>

              </form>

              {(mode === 'login' || mode === 'signup') && (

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
