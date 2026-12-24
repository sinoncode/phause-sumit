import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageHead } from '../../components/shell/PageHead';
import { useApiErrorHandler } from '../../hooks/useApiErrorHandler';
import {
  organizationSmtpApi,
  type OrganizationSmtpConfiguration,
  type DomainVerificationChallenge,
  type UpdateOrganizationSmtpInput,
} from '../../api/organisations/smtp.api';
import { useAuthStore } from '../../stores/auth.store';

interface SmtpForm {
  host: string;
  port: string;
  username: string;
  password: string;
  fromEmail: string;
  fromName: string;
}

const EMPTY_FORM: SmtpForm = {
  host: '',
  port: '587',
  username: '',
  password: '',
  fromEmail: '',
  fromName: '',
};

function formFromConfiguration(
  configuration: OrganizationSmtpConfiguration,
): SmtpForm {
  return {
    host: configuration.host ?? '',
    port: String(configuration.port ?? 587),
    username: configuration.username ?? '',
    password: '',
    fromEmail: configuration.fromEmail ?? '',
    fromName: configuration.fromName ?? '',
  };
}

export function SmtpConfiguration() {
  const location = useLocation();
  const navigate = useNavigate();
  const organizationId = useAuthStore((state) => state.orgId);
  const handleApiError = useApiErrorHandler();
  const [form, setForm] = useState<SmtpForm>(EMPTY_FORM);
  const [configuration, setConfiguration] =
    useState<OrganizationSmtpConfiguration | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [verifiedDomains, setVerifiedDomains] = useState<string[]>([]);
  const [domainsLoading, setDomainsLoading] = useState(true);
  const [domain, setDomain] = useState('');
  const [challenge, setChallenge] =
    useState<DomainVerificationChallenge | null>(null);
  const [domainAction, setDomainAction] = useState<'start' | 'verify' | null>(
    null,
  );
  const [domainError, setDomainError] = useState('');
  const [domainNotice, setDomainNotice] = useState('');
  const [redirectNotice, setRedirectNotice] = useState('');

  useEffect(() => {
    const state = location.state as { smtpNotice?: unknown } | null;
    if (typeof state?.smtpNotice !== 'string' || !state.smtpNotice) return;

    setRedirectNotice(state.smtpNotice);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);

  useEffect(() => {
    let active = true;

    if (!organizationId) {
      setError('Your organization could not be identified. Please sign in again.');
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    organizationSmtpApi.get(organizationId)
      .then((result) => {
        if (!active) return;
        setConfiguration(result);
        setForm(formFromConfiguration(result));
      })
      .catch((cause: unknown) => {
        if (active) setError(handleApiError(cause, 'Unable to load SMTP settings.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [handleApiError, organizationId]);

  useEffect(() => {
    let active = true;

    if (!organizationId) {
      setDomainError('Your organization could not be identified. Please sign in again.');
      setDomainsLoading(false);
      return () => {
        active = false;
      };
    }

    setDomainsLoading(true);
    organizationSmtpApi.listVerifiedDomains(organizationId)
      .then(({ verifiedDomains: domains }) => {
        if (active) setVerifiedDomains(domains);
      })
      .catch((cause: unknown) => {
        if (active) {
          setDomainError(
            handleApiError(cause, 'Unable to load verified email domains.'),
          );
        }
      })
      .finally(() => {
        if (active) setDomainsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [handleApiError, organizationId]);

  function updateField(field: keyof SmtpForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setError('');
    setNotice('');
    setRedirectNotice('');
  }

  async function saveConfiguration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId) return;

    setSaving(true);
    setError('');
    setNotice('');
    const payload: UpdateOrganizationSmtpInput = {
      host: form.host.trim(),
      port: Number(form.port),
      username: form.username.trim(),
      fromEmail: form.fromEmail.trim(),
      fromName: form.fromName.trim(),
      ...(form.password ? { password: form.password } : {}),
    };

    try {
      const saved = await organizationSmtpApi.update(organizationId, payload);
      setConfiguration(saved);
      setForm(formFromConfiguration(saved));
      setNotice('SMTP configuration saved. Your password is stored securely.');
    } catch (cause) {
      setError(handleApiError(cause, 'Unable to save SMTP settings.'));
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    if (!organizationId) return;

    setTesting(true);
    setError('');
    setNotice('');
    try {
      const result = await organizationSmtpApi.test(organizationId);
      setNotice(`SMTP is working. A test email was sent to ${result.testEmailTo}.`);
    } catch (cause) {
      setError(handleApiError(cause, 'SMTP test failed. Check your settings.'));
    } finally {
      setTesting(false);
    }
  }

  async function startDomainVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId) return;

    const requestedDomain = domain.trim();
    if (!requestedDomain) return;

    setDomainAction('start');
    setDomainError('');
    setDomainNotice('');
    try {
      const result = await organizationSmtpApi.startDomainVerification(
        organizationId,
        requestedDomain,
      );
      setChallenge(result);
      setDomain(result.domain);
      setDomainNotice(
        'Add the TXT record below at your DNS provider, then check it here.',
      );
    } catch (cause) {
      setDomainError(
        handleApiError(cause, 'Unable to create a DNS verification record.'),
      );
    } finally {
      setDomainAction(null);
    }
  }

  async function verifyDomain() {
    if (!organizationId || !challenge) return;

    setDomainAction('verify');
    setDomainError('');
    setDomainNotice('');
    try {
      const result = await organizationSmtpApi.verifyDomain(
        organizationId,
        challenge.domain,
      );
      setVerifiedDomains(result.verifiedDomains);
      setChallenge(null);
      setDomainNotice(`${result.domain} is verified for this organization.`);
    } catch (cause) {
      setDomainError(
        handleApiError(cause, 'DNS verification failed. Check the TXT record and try again.'),
      );
    } finally {
      setDomainAction(null);
    }
  }

  return (
    <>
      <PageHead
        title="SMTP Configuration"
        subtitle="Send your organization’s campaign emails through its own mail server."
      />

      <section className="ax-card ax-col--12" aria-labelledby="smtp-config-title">
        <div className="ax-card__header">
          <div className="ax-card__titles">
            <span className="ax-card__eyebrow">Email delivery</span>
            <h2 className="ax-card__title" id="smtp-config-title">
              Organization SMTP server
            </h2>
            <p className="ax-card__subtitle">
              Configure the sender identity used for phishing simulation campaign
              emails.
            </p>
          </div>
          {configuration?.configured && (
            <span className="ax-badge ax-badge--success">Configured</span>
          )}
        </div>

        <div className="ax-card__body" style={{ display: 'grid', gap: 'var(--ax-space-5)' }}>
          {error && (
            <div className="ax-alert ax-alert--danger" role="alert">
              <div className="ax-alert__content">
                <p className="ax-alert__message">{error}</p>
              </div>
            </div>
          )}
          {notice && (
            <div className="ax-alert ax-alert--success" role="status" aria-live="polite">
              <div className="ax-alert__content">
                <p className="ax-alert__message">{notice}</p>
              </div>
            </div>
          )}
          {redirectNotice && (
            <div className="ax-alert ax-alert--warning" role="status" aria-live="polite">
              <div className="ax-alert__content">
                <p className="ax-alert__message">{redirectNotice}</p>
              </div>
            </div>
          )}

          <div className="ax-alert ax-alert--info">
            <div className="ax-alert__content">
              <p className="ax-alert__message">
                Your SMTP password is encrypted and never shown after saving.
                Campaign and test emails use the SMTP server configured below.
                Test email is sent only to your signed-in admin email.
              </p>
            </div>
          </div>

          <form onSubmit={saveConfiguration}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                gap: 'var(--ax-space-4)',
              }}
            >
              <label className="ax-field">
                <span className="ax-field__label">SMTP host</span>
                <input
                  className="ax-input"
                  type="text"
                  autoComplete="url"
                  placeholder="smtp.example.com"
                  value={form.host}
                  onChange={(event) => updateField('host', event.target.value)}
                  required
                  disabled={loading || saving}
                />
              </label>

              <label className="ax-field">
                <span className="ax-field__label">SMTP port</span>
                <input
                  className="ax-input"
                  type="number"
                  min="1"
                  max="65535"
                  value={form.port}
                  onChange={(event) => updateField('port', event.target.value)}
                  required
                  disabled={loading || saving}
                />
                <span className="ax-field__hint">
                  Port 465 uses secure TLS; other ports use STARTTLS.
                </span>
              </label>

              <label className="ax-field">
                <span className="ax-field__label">SMTP username</span>
                <input
                  className="ax-input"
                  type="text"
                  autoComplete="username"
                  value={form.username}
                  onChange={(event) => updateField('username', event.target.value)}
                  required
                  disabled={loading || saving}
                />
              </label>

              <label className="ax-field">
                <span className="ax-field__label">SMTP password</span>
                <input
                  className="ax-input"
                  type="password"
                  autoComplete="new-password"
                  placeholder={
                    configuration?.passwordConfigured
                      ? 'Leave blank to keep the current password'
                      : 'Enter SMTP password'
                  }
                  value={form.password}
                  onChange={(event) => updateField('password', event.target.value)}
                  required={!configuration?.passwordConfigured}
                  disabled={loading || saving}
                />
              </label>

              <label className="ax-field">
                <span className="ax-field__label">Sender email</span>
                <input
                  className="ax-input"
                  type="email"
                  autoComplete="email"
                  placeholder="security@example.com"
                  value={form.fromEmail}
                  onChange={(event) => updateField('fromEmail', event.target.value)}
                  required
                  disabled={loading || saving}
                />
              </label>

              <label className="ax-field">
                <span className="ax-field__label">Sender name</span>
                <input
                  className="ax-input"
                  type="text"
                  autoComplete="organization"
                  placeholder="Security Team"
                  value={form.fromName}
                  onChange={(event) => updateField('fromName', event.target.value)}
                  maxLength={100}
                  disabled={loading || saving}
                />
              </label>
            </div>

            <div
              className="ax-cluster"
              style={{
                justifyContent: 'flex-end',
                gap: 'var(--ax-space-3)',
                marginTop: 'var(--ax-space-5)',
              }}
            >
              <button
                type="button"
                className="ax-btn"
                onClick={testConnection}
                disabled={loading || saving || testing || !configuration?.configured}
              >
                <span className="ax-btn__label">
                  {testing ? 'Testing…' : 'Send test email'}
                </span>
              </button>
              <button
                type="submit"
                className="ax-btn ax-btn--primary"
                disabled={loading || saving || testing}
              >
                <span className="ax-btn__label">
                  {saving ? 'Saving…' : 'Save SMTP settings'}
                </span>
              </button>
            </div>
          </form>

          {loading && (
            <p className="ax-card__subtitle" role="status">
              Loading SMTP settings…
            </p>
          )}
        </div>
      </section>

      {/* <section
        className="ax-card ax-col--12"
        aria-labelledby="domain-verification-title"
      >
        <div className="ax-card__header">
          <div className="ax-card__titles">
            <span className="ax-card__eyebrow">Recipient eligibility</span>
            <h2 className="ax-card__title" id="domain-verification-title">
              Verify email domains
            </h2>
            <p className="ax-card__subtitle">
              Verify ownership of an organization domain before adding employees
              with addresses from it.
            </p>
          </div>
          {verifiedDomains.length > 0 && (
            <span className="ax-badge ax-badge--success">
              {verifiedDomains.length} verified
            </span>
          )}
        </div>

        <div className="ax-card__body" style={{ display: 'grid', gap: 'var(--ax-space-4)' }}>
          {domainError && (
            <div className="ax-alert ax-alert--danger" role="alert">
              <div className="ax-alert__content">
                <p className="ax-alert__message">{domainError}</p>
              </div>
            </div>
          )}
          {domainNotice && (
            <div className="ax-alert ax-alert--info" role="status" aria-live="polite">
              <div className="ax-alert__content">
                <p className="ax-alert__message">{domainNotice}</p>
              </div>
            </div>
          )}

          <p className="ax-card__subtitle">
            Enter a domain your organization controls. Add the generated TXT
            record to its DNS, wait for it to propagate, then select “Check DNS
            and verify.”
          </p>

          <form
            onSubmit={startDomainVerification}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
              alignItems: 'end',
              gap: 'var(--ax-space-4)',
            }}
          >
            <label className="ax-field">
              <span className="ax-field__label">Organization domain</span>
              <input
                className="ax-input"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="networsys.com"
                value={domain}
                onChange={(event) => {
                  setDomain(event.target.value);
                  setDomainError('');
                  setDomainNotice('');
                  setChallenge(null);
                }}
                required
                disabled={domainsLoading || domainAction !== null}
              />
            </label>
            <button
              type="submit"
              className="ax-btn ax-btn--primary"
              disabled={
                domainsLoading ||
                domainAction !== null ||
                !organizationId ||
                !domain.trim()
              }
            >
              <span className="ax-btn__label">
                {domainAction === 'start'
                  ? 'Generating TXT record…'
                  : 'Generate DNS TXT record'}
              </span>
            </button>
          </form>

          {challenge && (
            <div className="ax-alert ax-alert--info">
              <div className="ax-alert__content" style={{ width: '100%' }}>
                <p className="ax-alert__message">
                  Add this TXT record at your DNS provider. Use the full record
                  name shown below; some providers append the domain
                  automatically.
                </p>
                <dl
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                    gap: 'var(--ax-space-3)',
                    margin: 'var(--ax-space-4) 0',
                  }}
                >
                  <div>
                    <dt className="ax-field__label">Record type</dt>
                    <dd style={{ margin: 0 }}>{challenge.recordType}</dd>
                  </div>
                  <div>
                    <dt className="ax-field__label">Record name</dt>
                    <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
                      <code>{challenge.recordName}</code>
                    </dd>
                  </div>
                  <div>
                    <dt className="ax-field__label">Record value</dt>
                    <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
                      <code>{challenge.recordValue}</code>
                    </dd>
                  </div>
                  <div>
                    <dt className="ax-field__label">Expires</dt>
                    <dd style={{ margin: 0 }}>
                      {new Date(challenge.expiresAt).toLocaleString()}
                    </dd>
                  </div>
                </dl>
                <button
                  type="button"
                  className="ax-btn ax-btn--secondary"
                  onClick={() => void verifyDomain()}
                  disabled={domainAction !== null}
                >
                  <span className="ax-btn__label">
                    {domainAction === 'verify'
                      ? 'Checking DNS…'
                      : 'Check DNS and verify'}
                  </span>
                </button>
              </div>
            </div>
          )}

          <div aria-live="polite">
            <h3 className="ax-card__title" style={{ fontSize: 'var(--ax-text-md)' }}>
              Verified domains
            </h3>
            {domainsLoading ? (
              <p className="ax-card__subtitle" role="status">
                Loading verified domains…
              </p>
            ) : verifiedDomains.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
                {verifiedDomains.map((verifiedDomain) => (
                  <li key={verifiedDomain}>{verifiedDomain}</li>
                ))}
              </ul>
            ) : (
              <p className="ax-card__subtitle">
                No email domains have been verified for this organization yet.
              </p>
            )}
          </div>
        </div>
      </section> */}
    </>
  );
}

export default SmtpConfiguration;
