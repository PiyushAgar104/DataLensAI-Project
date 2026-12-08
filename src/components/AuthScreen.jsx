import React, { useState } from 'react';
import { Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const errorMessages = {
  'Invalid email or password.': 'The email or password is incorrect.',
};

function friendlyError(error) {
  return errorMessages[error?.code] || error?.message || 'Authentication failed. Please try again.';
}

function validPassword(password) {
  return password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
}

export default function AuthScreen({ connectionError = '' }) {
  const { login, signup, resetPassword, completePasswordReset } = useAuth();
  const passwordRecovery = new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery';
  const [mode, setMode] = useState(passwordRecovery ? 'reset' : 'login');
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const changeMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setMessage('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!isReset && !form.email.trim()) return setError('Email address is required.');
    if (isReset) {
      if (!validPassword(form.password)) return setError('Password must be at least 8 characters and include a letter and a number.');
      if (form.password !== form.confirm) return setError('Passwords do not match.');
      setBusy(true);
      try {
        await completePasswordReset(form.password);
        window.history.replaceState({}, '', window.location.pathname);
        setMode('login');
        setMessage('Password updated. You can now sign in.');
      } catch (authError) {
        setError(friendlyError(authError));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === 'forgot') {
      setBusy(true);
      try {
        await resetPassword(form.email);
        setMessage('Password reset instructions have been sent if the account exists.');
      } catch (authError) {
        setError(friendlyError(authError));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!form.password) return setError('Password is required.');
    if (mode === 'signup' && !validPassword(form.password)) {
      return setError('Password must be at least 8 characters and include a letter and a number.');
    }
    if (mode === 'signup' && !form.name.trim()) return setError('Full name is required.');
    if (mode === 'signup' && form.password !== form.confirm) return setError('Passwords do not match.');
    setBusy(true);
    try {
      if (mode === 'signup') {
        const result = await signup(form.name, form.email, form.password);
        if (result.confirmationRequired) {
          setMode('login');
          setMessage('Check your email to confirm your Supabase account before signing in.');
        }
      } else await login(form.email, form.password);
    } catch (authError) {
      setError(friendlyError(authError));
    } finally {
      setBusy(false);
    }
  };

  const isForgot = mode === 'forgot';
  const isReset = mode === 'reset';
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-label="DataLensAI authentication">
        <div className="auth-brand">
          <span className="auth-brand-dot" />
          <span>DATALENSAI</span>
        </div>
        <div className="auth-heading">
          <div className="auth-icon"><ShieldCheck size={20} /></div>
          <p className="auth-eyebrow">SECURE DATA INTELLIGENCE</p>
          <h1>{mode === 'signup' ? 'Create your workspace' : isForgot || isReset ? 'Reset your password' : 'Welcome back'}</h1>
          <p>{mode === 'signup' ? 'Start turning operational data into confident decisions.' : 'Access your analytics workspace securely.'}</p>
        </div>

        {connectionError && <div className="auth-error" role="alert">Supabase connection problem: {connectionError}</div>}
        {error && <div className="auth-error" role="alert">{error}</div>}
        {message && <div className="auth-success" role="status">{message}</div>}

        <form onSubmit={submit} className="auth-form">
          {mode === 'signup' && (
            <label>Full name
              <span className="auth-input"><UserRound size={16} /><input value={form.name} onChange={update('name')} placeholder="Your name" autoComplete="name" /></span>
            </label>
          )}
          <label>Email address
            <span className="auth-input"><Mail size={16} /><input type="email" value={form.email} onChange={update('email')} placeholder="you@company.com" autoComplete="email" /></span>
          </label>
          {!isForgot && <label>Password
            <span className="auth-input"><LockKeyhole size={16} /><input type={showPassword ? 'text' : 'password'} value={form.password} onChange={update('password')} placeholder="At least 8 characters" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label="Show or hide password">{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></span>
          </label>}
          {(mode === 'signup' || isReset) && <label>Confirm password
            <span className="auth-input"><LockKeyhole size={16} /><input type={showConfirm ? 'text' : 'password'} value={form.confirm} onChange={update('confirm')} placeholder="Repeat your password" autoComplete="new-password" /><button type="button" onClick={() => setShowConfirm((value) => !value)} aria-label="Show or hide confirmation password">{showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}</button></span>
          </label>}
          {!isForgot && !isReset && mode === 'login' && <div className="auth-options">
            <button type="button" className="auth-link-button" onClick={() => changeMode('forgot')}>Forgot password?</button>
          </div>}
          <button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create Account' : isForgot ? 'Send Reset Email' : isReset ? 'Update Password' : 'Login'}</button>
        </form>

        <p className="auth-switch">
          {isForgot || isReset ? <><button type="button" onClick={() => changeMode('login')}>Back to Login</button></> : mode === 'signup' ? <>Already have an account? <button type="button" onClick={() => changeMode('login')}>Login</button></> : <>New to DataLensAI? <button type="button" onClick={() => changeMode('signup')}>Create Account</button></>}
        </p>
      </section>
    </main>
  );
}
