import { useState } from 'react';
import { Lock, LogIn, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  registerAccount,
  resendEmailOtp,
  verifyEmailOtp,
} from '../api/auth.js';
import { Alert, Button, Card, Input } from '../components/shared/index.js';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Authentication page supporting JWT sign-in, account registration, and email OTP verification.
 */
export function Login() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = location.state?.from?.pathname || '/';

  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'verify'
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState({ type: null, message: '' });

  async function handleLoginSubmit(event) {
    event.preventDefault();
    setStatus({ type: null, message: '' });

    if (!username.trim() || !password) {
      setStatus({ type: 'error', message: 'Username and password are required.' });
      return;
    }

    setIsSubmitting(true);
    try {
      await auth.login({ username: username.trim(), password });
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setStatus({
        type: 'error',
        message: err?.message || 'Invalid username or password.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRegisterSubmit(event) {
    event.preventDefault();
    setStatus({ type: null, message: '' });

    if (!username.trim() || !email.trim() || password.length < 8) {
      setStatus({
        type: 'error',
        message: 'Provide a username, valid email, and password (8+ characters).',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await registerAccount({
        username: username.trim(),
        email: email.trim(),
        password,
      });
      setMode('verify');
      setStatus({
        type: 'success',
        message: 'Account created. Enter the 6-digit verification code sent to your email.',
      });
    } catch (err) {
      setStatus({
        type: 'error',
        message: err?.message || 'Unable to create account.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerifyOtp(event) {
    event.preventDefault();
    setStatus({ type: null, message: '' });

    if (!email.trim() || !/^\d{6}$/.test(otpCode.trim())) {
      setStatus({
        type: 'error',
        message: 'Enter your email and the 6-digit verification code.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await verifyEmailOtp({
        email: email.trim(),
        code: otpCode.trim(),
      });
      setMode('login');
      setOtpCode('');
      setStatus({
        type: 'success',
        message: res?.detail || 'Email verified. You can now sign in.',
      });
    } catch (err) {
      setStatus({
        type: 'error',
        message: err?.message || 'Invalid or expired verification code.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendOtp() {
    if (!email.trim()) {
      setStatus({ type: 'error', message: 'Enter your email to resend the code.' });
      return;
    }
    setStatus({ type: null, message: '' });
    try {
      const res = await resendEmailOtp({ email: email.trim() });
      setStatus({
        type: 'info',
        message: res?.detail || 'Verification code requested.',
      });
    } catch (err) {
      setStatus({
        type: 'error',
        message: err?.message || 'Unable to resend verification code.',
      });
    }
  }

  return (
    <div style={{ maxWidth: '30rem', margin: '1rem auto' }} className="stack-md">
      <div style={{ display: 'flex', gap: '0.5rem' }} role="tablist" aria-label="Account mode">
        <Button
          role="tab"
          aria-selected={mode === 'login'}
          variant={mode === 'login' ? 'primary' : 'secondary'}
          size="sm"
          leftIcon={<LogIn size={14} />}
          onClick={() => {
            setMode('login');
            setStatus({ type: null, message: '' });
          }}
        >
          Sign In
        </Button>
        <Button
          role="tab"
          aria-selected={mode === 'register'}
          variant={mode === 'register' ? 'primary' : 'secondary'}
          size="sm"
          leftIcon={<UserPlus size={14} />}
          onClick={() => {
            setMode('register');
            setStatus({ type: null, message: '' });
          }}
        >
          Create Account
        </Button>
        <Button
          role="tab"
          aria-selected={mode === 'verify'}
          variant={mode === 'verify' ? 'primary' : 'secondary'}
          size="sm"
          leftIcon={<ShieldCheck size={14} />}
          onClick={() => {
            setMode('verify');
            setStatus({ type: null, message: '' });
          }}
        >
          Verify OTP
        </Button>
      </div>

      <Card
        padding="lg"
        title={
          mode === 'login'
            ? 'Sign In to Ethiopian Directory'
            : mode === 'register'
              ? 'Create a Business Owner Account'
              : 'Verify Your Email'
        }
        subtitle={
          mode === 'login'
            ? 'Access business registration, listing submissions, and admin tools.'
            : mode === 'register'
              ? 'Register with your email address to receive an activation OTP.'
              : 'Confirm the 6-digit code sent to your email before signing in.'
        }
      >
        <div className="stack-md">
          <Alert variant={status.type}>{status.message}</Alert>

          {mode === 'login' && (
            <form className="form-stack" onSubmit={handleLoginSubmit} noValidate>
              <Input
                label="Username"
                name="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your username"
                required
              />
              <Input
                label="Password"
                name="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                leftIcon={<Lock size={15} />}
                required
              />
              <Button type="submit" isLoading={isSubmitting} fullWidth>
                Sign In
              </Button>
            </form>
          )}

          {mode === 'register' && (
            <form className="form-stack" onSubmit={handleRegisterSubmit} noValidate>
              <Input
                label="Username"
                name="regUsername"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Choose a username"
                required
              />
              <Input
                label="Email Address"
                name="regEmail"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="owner@business.et"
                leftIcon={<Mail size={15} />}
                required
              />
              <Input
                label="Password"
                name="regPassword"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                leftIcon={<Lock size={15} />}
                required
              />
              <Button type="submit" isLoading={isSubmitting} fullWidth>
                Create Account
              </Button>
            </form>
          )}

          {mode === 'verify' && (
            <form className="form-stack" onSubmit={handleVerifyOtp} noValidate>
              <Input
                label="Email Address"
                name="otpEmail"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="owner@business.et"
                leftIcon={<Mail size={15} />}
                required
              />
              <Input
                label="Verification Code"
                name="otpCode"
                value={otpCode}
                onChange={(event) => setOtpCode(event.target.value)}
                placeholder="6-digit OTP code"
                maxLength={6}
                required
              />
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <Button type="submit" isLoading={isSubmitting}>
                  Verify Email
                </Button>
                <Button type="button" variant="secondary" onClick={handleResendOtp}>
                  Resend Code
                </Button>
              </div>
            </form>
          )}
        </div>
      </Card>
    </div>
  );
}

export default Login;
