/*
 * Phause — Organisation self-registration (POST /api/auth/register).
 *
 * Creates a pending registration, verifies its emailed OTP, then starts the
 * organization-admin session returned by the API.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AuthStandalone, OffappTools, BrandInline, EYE, EYE_OFF,
} from './authShared';
import { useAuthStore } from '../../stores/auth.store';
import { apiClient, ApiError } from '../../api/client';
import { useToastFeedback } from '../../hooks/useToastFeedback';
import { createTenantHandoffUrl, tenantUrlPreview } from '../../lib/tenant-domain';


// ── Password strength helpers ─────────────────────────────────────────────────
const STRENGTH_LABELS = ['Weak', 'Weak', 'Fair', 'Good', 'Strong'];

function scorePassword(p: string): number {
  let s = 0;
  if (p.length >= 8) s++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^A-Za-z0-9]/.test(p)) s++;
  return p.length < 8 ? Math.min(s, 1) : s;
}

function barClass(barIndex: number, score: number): string {
  if (barIndex >= score) return '';
  if (score <= 2) return 'is-weak';
  if (score === 3) return 'is-medium';
  return 'is-strong';
}

// ── Decode JWT without verifying — used to extract org claims from the response ─
function decodeJwt(token: string): Record<string, unknown> {
  try {
    const payload = token.split('.')[1];
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
  } catch { return {}; }
}

// ── Region options (matches common AWS-style regions) ────────────────────────
const REGIONS = [
  { value: 'India', label: 'India' },
  { value: 'us-east-1',   label: 'US East (N. Virginia)' },
  { value: 'us-west-2',   label: 'US West (Oregon)' },
  { value: 'eu-west-1',   label: 'Europe (Ireland)' },
  { value: 'eu-central-1', label: 'Europe (Frankfurt)' },
  { value: 'ap-south-1',  label: 'Asia Pacific (Mumbai)' },
  { value: 'ap-southeast-1', label: 'Asia Pacific (Singapore)' },
  { value: 'ap-northeast-1', label: 'Asia Pacific (Tokyo)' },
  { value: 'ca-central-1', label: 'Canada (Central)' },
  { value: 'sa-east-1',   label: 'South America (São Paulo)' },
];

function subdomainFromOrganizationName(name: string): string {
  const subdomain = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/g, '');

  if (!subdomain) return '';
  return ['admin', 'api', 'app', 'auth', 'docs', 'mail', 'platform', 'status', 'support', 'www'].includes(subdomain)
    ? `${subdomain}-org`
    : subdomain;
}

// ── Component ─────────────────────────────────────────────────────────────────
export function SignUpOrg() {
  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName]   = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [subdomainTouched, setSubdomainTouched] = useState(false);
  const [tenantUrl, setTenantUrl] = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [region, setRegion]     = useState('India');
  const [reveal, setReveal]     = useState(false);
  const [terms, setTerms]       = useState(false);
  const [termsTouched, setTermsTouched] = useState(false);
  const [score, setScore]       = useState(0);
  const [loading, setLoading]   = useState(false);
  const [error, setError] = useToastFeedback('', 'error');
  const [otp, setOtp]           = useState('');
  const [verifyStep, setVerifyStep] = useState(false);

  // Per-field error messages
  const [fullNameErr, setFullNameErr] = useToastFeedback('', 'error');
  const [orgNameErr, setOrgNameErr] = useToastFeedback('', 'error');
  const [subdomainErr, setSubdomainErr] = useToastFeedback('', 'error');
  const [emailErr, setEmailErr] = useToastFeedback('', 'error');
  const [passErr, setPassErr] = useToastFeedback('', 'error');

  const navigate = useNavigate();
  const setAppToken = useAuthStore((s) => s.setAppToken);
  const setRefreshToken = useAuthStore((s) => s.setRefreshToken);

  // ── Validation ──────────────────────────────────────────────────────────────
  function validate(): boolean {
    const fn = fullName.trim();
    const fnErr = !fn ? 'Enter your full name.' : fn.length > 120 ? 'Name must be 120 characters or fewer.' : '';
    const on = orgName.trim();
    const onErr = !on
      ? 'Enter your organization name.'
      : on.length < 2
        ? 'Name must be at least 2 characters.'
        : on.length > 100
          ? 'Name must be 100 characters or fewer.'
          : '';
    const normalizedSubdomain = subdomain.trim().toLowerCase();
    const sdErr = !normalizedSubdomain
      ? 'Enter a workspace subdomain.'
      : !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(normalizedSubdomain)
        ? 'Use 1–63 lowercase letters, numbers, or hyphens; do not start or end with a hyphen.'
        : ['admin', 'api', 'app', 'auth', 'docs', 'mail', 'platform', 'status', 'support', 'www'].includes(normalizedSubdomain)
          ? 'That subdomain is reserved. Please choose another.'
          : '';

    const em = email.trim();
    const emErr = !em
      ? 'Enter your email address.'
      : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)
        ? 'Enter a valid email address.'
        : '';

    const pwErr = password.length < 8
      ? 'Use at least 8 characters.'
      : '';

    setFullNameErr(fnErr);
    setOrgNameErr(onErr);
    setSubdomainErr(sdErr);
    setEmailErr(emErr);
    setPassErr(pwErr);
    setTermsTouched(true);

    return !fnErr && !onErr && !sdErr && !emErr && !pwErr && terms;
  }

  // ── Submit ──────────────────────────────────────────────────────────────────
  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setError('');
    if (!validate()) return;

    setLoading(true);
    try {
      const body = {
        fullName: fullName.trim(),
        organizationName: orgName.trim(),
        subdomain: subdomain.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        password,
        region,
        termsAccepted: terms,
      };

      const res = await apiClient.post<{
        email: string;
        subdomain?: string;
        tenantUrl?: string;
      }>('/api/auth/register', null, body);
      setEmail(res.email ?? body.email);
      if (res.subdomain) setSubdomain(res.subdomain);
      if (res.tenantUrl) setTenantUrl(res.tenantUrl);
      setVerifyStep(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setError(
            err.message.toLowerCase().includes('subdomain')
              ? 'That workspace subdomain is already taken. Choose another one.'
              : 'An account with this email already exists. Try signing in instead.',
          );
        } else if (err.status === 400) {
          setError('Please check your details and try again.');
        } else {
          setError('Registration failed. Please check your connection and try again.');
        }
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function submitOtp(ev: React.FormEvent) {
    ev.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the six-digit code sent to your email.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.post<{
        accessToken: string;
        refreshToken?: string;
        user?: { orgId?: string; organizationId?: string; permissions?: string[] };
        organization?: { id?: string; subdomain?: string; tenantUrl?: string };
        nextStep?: string;
      }>('/api/auth/verify-email', null, { email: email.trim().toLowerCase(), otp });
      const token = res.accessToken ?? '';
      if (!token) throw new Error('No token returned after email verification.');

      const verifiedTenantUrl = res.organization?.tenantUrl ?? tenantUrl;
      if (verifiedTenantUrl && new URL(verifiedTenantUrl).origin !== window.location.origin) {
        window.location.assign(
          createTenantHandoffUrl(verifiedTenantUrl, token, res.refreshToken),
        );
        return;
      }

      // Save the refresh token if the backend returned one
      if (res.refreshToken) {
        setRefreshToken(res.refreshToken);
      }

      const userObj   = res.user ?? {};
      const orgId     = userObj.orgId ?? userObj.organizationId ?? res.organization?.id;
      let permissions = userObj.permissions ?? [];

      // If permissions were not in the body, check the JWT payload
      if (permissions.length === 0) {
        const payload = decodeJwt(token);
        const jwtPerms = payload.permissions ?? payload.scopes ?? payload.roles;
        if (Array.isArray(jwtPerms) && jwtPerms.length > 0) {
          permissions = typeof jwtPerms[0] === 'string'
            ? (jwtPerms as string[])
            : (jwtPerms as Record<string, unknown>[]).flatMap((r) =>
                Array.isArray(r.permissions) ? (r.permissions as string[]) : [],
              );
        }
      }

      setAppToken(token, orgId, permissions);

      const next = res.nextStep ?? '/dashboard';
      navigate(next, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setError('An account with this email already exists. Try signing in instead.');
        } else if (err.status === 401) {
          setError('That code is invalid or expired. Check it and try again.');
        } else if (err.status === 400) {
          setError('Please enter the verification code from your email.');
        } else {
          setError('Verification failed. Please check your connection and try again.');
        }
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <AuthStandalone>
      <OffappTools
        style={{ position: 'fixed', insetBlockStart: 'var(--ax-space-5)', insetInlineEnd: 'var(--ax-space-5)', zIndex: 5 }}
      />

      <main
        className="ax-center"
        id="ax-main"
        style={{ inlineSize: '100%', maxInlineSize: 440, position: 'relative', zIndex: 1 }}
      >
        <div style={{ inlineSize: '100%', display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-5)' }}>
          <BrandInline />

          <section
            className="ax-card"
            role="region"
            aria-label="Create organisation account"
            style={{ borderRadius: 'var(--ax-radius-xl)' }}
          >
            <div
              className="ax-card__body"
              style={{ padding: 'var(--ax-space-8)', display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-5)' }}
            >
              {/* Header */}
              <header style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-1)' }}>
                <h1
                  style={{
                    margin: 0,
                    fontFamily: 'var(--ax-font-display)',
                    fontSize: 'var(--ax-text-2xl)',
                    fontWeight: 'var(--ax-weight-semibold)',
                    color: 'var(--ax-text-strong)',
                    letterSpacing: '-.015em',
                  }}
                >
                  {verifyStep ? 'Verify your email' : 'Create your account'}
                </h1>
                <p style={{ margin: 0, fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>
                  {verifyStep ? `Enter the six-digit code sent to ${email}.` : 'Set up your organisation on Phause.'}
                </p>
                {verifyStep && tenantUrl && (
                  <p style={{ margin: 0, fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>
                    Your workspace: <strong>{tenantUrl}</strong>
                  </p>
                )}
              </header>

              {/* Error alert */}
              {error && (
                <div
                  role="alert"
                  className="ax-alert ax-alert--danger"
                  style={{ padding: 'var(--ax-space-3) var(--ax-space-4)' }}
                >
                  <svg
                    className="ax-alert__icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
                    <path d="M12 8v4" />
                    <path d="M12 16h.01" />
                  </svg>
                  <div className="ax-alert__content">
                    <p className="ax-alert__message" style={{ color: 'var(--ax-danger-500)' }}>{error}</p>
                  </div>
                </div>
              )}

              {verifyStep ? (
                <form onSubmit={submitOtp} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)' }} noValidate>
                  <div className="ax-field">
                    <label className="ax-label" htmlFor="su-otp">Email verification code</label>
                    <input
                      id="su-otp"
                      className="ax-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="123456"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      aria-label="Six-digit email verification code"
                      required
                    />
                    <p className="ax-field__hint">The code is valid for 10 minutes.</p>
                  </div>
                  <button type="submit" className={`ax-btn ax-btn--primary ax-btn--lg ax-btn--block${loading ? ' is-loading' : ''}`} disabled={loading} aria-busy={loading}>
                    <span className="ax-btn__spinner" aria-hidden="true" />
                    <span className="ax-btn__label">Verify email</span>
                  </button>
                  <button type="button" className="ax-btn ax-btn--ghost ax-btn--block" onClick={() => { setVerifyStep(false); setOtp(''); setError(''); }}>
                    <span className="ax-btn__label">Back to account details</span>
                  </button>
                </form>
              ) : <form
                onSubmit={submit}
                style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)' }}
                noValidate
              >
                {/* Full name */}
                <div className="ax-field">
                  <label className="ax-label" htmlFor="su-full-name">Full name</label>
                  <input
                    id="su-full-name"
                    type="text"
                    className={`ax-input${fullNameErr ? ' is-invalid' : ''}`}
                    autoComplete="name"
                    placeholder="John Doe"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    aria-invalid={fullNameErr ? 'true' : 'false'}
                    aria-describedby="su-full-name-msg"
                    required
                  />
                  {fullNameErr && <p id="su-full-name-msg" className="ax-field__message ax-field__message--error">{fullNameErr}</p>}
                </div>

                {/* Company name */}
                <div className="ax-field">
                  <label className="ax-label" htmlFor="su-org-name">Company name</label>
                  <input
                    id="su-org-name"
                    type="text"
                    className={`ax-input${orgNameErr ? ' is-invalid' : ''}`}
                    autoComplete="organization"
                    placeholder="Contoso Corp"
                    value={orgName}
                    onChange={(e) => {
                      const value = e.target.value;
                      setOrgName(value);
                      if (!subdomainTouched) {
                        setSubdomain(subdomainFromOrganizationName(value));
                      }
                    }}
                    aria-invalid={orgNameErr ? 'true' : 'false'}
                    aria-describedby="su-org-name-msg"
                    required
                  />
                  {orgNameErr && (
                    <p id="su-org-name-msg" className="ax-field__message ax-field__message--error">
                      {orgNameErr}
                    </p>
                  )}
                </div>

                {/* Organization workspace subdomain */}
                <div className="ax-field">
                  <label className="ax-label" htmlFor="su-subdomain">Workspace subdomain</label>
                  <input
                    id="su-subdomain"
                    type="text"
                    className={`ax-input${subdomainErr ? ' is-invalid' : ''}`}
                    autoComplete="off"
                    placeholder="technokraft"
                    maxLength={63}
                    value={subdomain}
                    onChange={(e) => {
                      setSubdomainTouched(true);
                      setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                    }}
                    aria-invalid={subdomainErr ? 'true' : 'false'}
                    aria-describedby="su-subdomain-msg su-subdomain-preview"
                    required
                  />
                  <p id="su-subdomain-preview" className="ax-field__hint">
                    Your workspace URL: {tenantUrlPreview(subdomain || 'your-org')}
                  </p>
                  {subdomainErr && (
                    <p id="su-subdomain-msg" className="ax-field__message ax-field__message--error">
                      {subdomainErr}
                    </p>
                  )}
                  {!subdomainTouched && (
                    <p className="ax-field__hint">
                      Suggested from your organization name. You can change it.
                    </p>
                  )}
                </div>

                {/* Email */}
                <div className="ax-field">
                  <label className="ax-label" htmlFor="su-email">Work email</label>
                  <input
                    id="su-email"
                    type="email"
                    className={`ax-input${emailErr ? ' is-invalid' : ''}`}
                    autoComplete="email"
                    placeholder="you@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={emailErr ? 'true' : 'false'}
                    aria-describedby="su-email-msg"
                    required
                  />
                  {emailErr && (
                    <p id="su-email-msg" className="ax-field__message ax-field__message--error">
                      {emailErr}
                    </p>
                  )}
                </div>

                {/* Password */}
                <div className="ax-field">
                  <label className="ax-label" htmlFor="su-pass">Password</label>
                  <div className="ax-field__control">
                    <input
                      id="su-pass"
                      className={`ax-input ax-input--with-trailing${passErr ? ' is-invalid' : ''}`}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      type={reveal ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setScore(scorePassword(e.target.value));
                      }}
                      aria-invalid={passErr ? 'true' : 'false'}
                      aria-describedby="su-pass-msg su-strength"
                      required
                    />
                    <button
                      type="button"
                      className="ax-field__affix ax-field__affix--trailing ax-field__affix--button"
                      onClick={() => setReveal((v) => !v)}
                      aria-pressed={reveal}
                      aria-label={reveal ? 'Hide password' : 'Show password'}
                    >
                      {reveal ? EYE_OFF : EYE}
                    </button>
                  </div>

                  {/* Strength meter */}
                  {password.length > 0 && (
                    <div id="su-strength" className="ax-strength" aria-live="polite">
                      <div className="ax-strength__bars">
                        {[0, 1, 2, 3].map((i) => (
                          <span key={i} className={`ax-strength__bar ${barClass(i, score)}`} />
                        ))}
                      </div>
                      <span className="ax-strength__label">
                        {`Password strength: ${STRENGTH_LABELS[score] ?? 'Weak'}`}
                      </span>
                    </div>
                  )}

                  {passErr && (
                    <p id="su-pass-msg" className="ax-field__message ax-field__message--error">
                      {passErr}
                    </p>
                  )}
                </div>

                {/* Region (optional) */}
                <div className="ax-field">
                  <label className="ax-label" htmlFor="su-region">
                    Storage region
                  </label>
                  <select
                    id="su-region"
                    className="ax-input"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    aria-label="Select data region"
                  >
                    {REGIONS.map(({ value, label }) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>

                {/* Terms */}
                <div className="ax-field" style={{ gap: 'var(--ax-space-1)' }}>
                  <label
                    className="ax-check"
                    style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text)', alignItems: 'center', lineHeight: 1.45 }}
                  >
                    <input
                      type="checkbox"
                      className="ax-checkbox"
                      checked={terms}
                      onChange={(e) => setTerms(e.target.checked)}
                    />
                    <span>
                      I agree to the{' '}
                      <Link className="ax-link" to="/pages/terms">Terms of Service</Link>
                      {' '}and{' '}
                      <Link className="ax-link" to="/pages/privacy">Privacy Policy</Link>.
                    </span>
                  </label>
                  {!terms && termsTouched && (
                    <p className="ax-field__hint" style={{ color: 'var(--ax-danger-500)' }}>
                      You must accept the terms to continue.
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className={`ax-btn ax-btn--primary ax-btn--lg ax-btn--block${loading ? ' is-loading' : ''}`}
                  disabled={loading}
                  aria-busy={loading}
                >
                  <span className="ax-btn__spinner" aria-hidden="true" />
                  <span className="ax-btn__label">Create account</span>
                </button>
              </form>}

              <p style={{ textAlign: 'center', margin: 0, fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>
                {verifyStep ? 'Already verified?' : 'Already have an account?'}{' '}
                <Link className="ax-link" to="/auth/sign-in-org" style={{ fontWeight: 'var(--ax-weight-medium)' }}>
                  Sign in
                </Link>
              </p>
            </div>
          </section>

          <p style={{ textAlign: 'center', margin: 0, fontSize: 'var(--ax-text-2xs)', color: 'var(--ax-text-subtle)' }}>
            By continuing you agree to the{' '}
            <Link className="ax-link" to="/pages/terms">Terms</Link>
            {' '}and{' '}
            <Link className="ax-link" to="/pages/privacy">Privacy Policy</Link>.
          </p>
        </div>
      </main>
    </AuthStandalone>
  );
}

export default SignUpOrg;
