import React from 'react';
import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import StatusMessage from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';

// Only same-site paths are allowed as a return address, so ?next= cannot send people to another site.
function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/account';
}

export default function LoginPage() {
  const { user, login, register } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={next} replace />;

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError(''); setSubmitting(true);
    try {
      if (mode === 'login') await login({ email: form.email, password: form.password });
      else await register(form);
      navigate(next, { replace: true });
    } catch (caught) {
      setError(caught.message);
    } finally {
      setSubmitting(false);
    }
  }

  const isLogin = mode === 'login';
  return (
    <section className="auth-layout">
      <form onSubmit={submit}>
        <p className="eyebrow">{isLogin ? 'WELCOME BACK' : 'NEW CUSTOMER'}</p>
        <h1>{isLogin ? 'Sign in' : 'Create an account'}</h1>
        <p className="field-hint">Classroom demo: use a fictional name and an @example.com email. Do not reuse a real password.</p>
        <StatusMessage type="error">{error}</StatusMessage>
        {!isLogin && <label>Full name<input name="name" value={form.name} onChange={updateField} minLength="2" maxLength="80" autoComplete="name" required /></label>}
        <label>Email address<input name="email" type="email" value={form.email} onChange={updateField} autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" value={form.password} onChange={updateField} minLength={isLogin ? 1 : 8} maxLength="72" autoComplete={isLogin ? 'current-password' : 'new-password'} required /></label>
        <button disabled={submitting}>{submitting ? 'Please wait…' : (isLogin ? 'Sign in' : 'Create account')}</button>
        <button type="button" className="link-button" onClick={() => { setMode(isLogin ? 'register' : 'login'); setError(''); }}>
          {isLogin ? 'New to ShopSmart? Create an account' : 'Already have an account? Sign in'}
        </button>
      </form>
    </section>
  );
}
