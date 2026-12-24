/*
 * Phause — Billing & Plans
 *
 * Existing subscription flow is preserved.
 * Current subscription is loaded from GET /api/subscriptions/current.
 * Plan editing uses PATCH /api/admin/plans/:id with the super-admin token.
 */

import { useEffect, useState } from 'react';
import { PageHead } from '../../components/shell/PageHead';
import {
  listBillingPlans,
  listAdminBillingPlans,
  createBillingPlan,
  deleteBillingPlan,
  listPaymentGateways,
  createCheckoutSession,
  type BillingPlan,
  type PaymentProvider,
} from '../../api/billing/billing.api';
import { PaymentGatewayChooser } from './PaymentGatewayChooser';
import { apiClient, ApiError } from '../../api/client';
import { useApiErrorHandler } from '../../hooks/useApiErrorHandler';
import { useAuthStore, getAppToken, getAdminToken } from '../../stores/auth.store';
import { ShieldCheck, Trash2 } from 'lucide-react';
import { useToastFeedback } from '../../hooks/useToastFeedback';


type FeatureValue = boolean | number | string;
type PlanFeatures = Record<string, FeatureValue>;

type AdminPlan = {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  billingCycle: string;
  maxCampaigns: number | null;
  maxCampaignsPerDay: number | null;
  maxUsers: number | null;
  features: PlanFeatures | string[] | null;
  trialDays: number;
  isActive: boolean;
  // Backwards-compatible fields returned by the previous billing API.
  priceMonthly?: number;
  priceCurrency?: string;
  maxEmployees?: number | null;
};

type PlanForm = {
  name: string;
  description: string;
  price: number;
  currency: string;
  billingCycle: string;
  maxCampaigns: number | null;
  maxCampaignsPerDay: number | null;
  maxUsers: number | null;
  features: PlanFeatures;
  trialDays: number;
  isActive: boolean;
};

type SubscriptionUsage = {
  maxCampaigns: number;
  maxCampaignsPerDay: number;
  maxUsers: number;
  usedCampaigns: number;
  usedCampaignsToday: number;
  usedUsers: number;
  monthlyApiQuota: number;
  usedApiRequests: number;
  remainingCampaigns: number;
  remainingCampaignsToday: number;
  remainingUsers: number;
  remainingApiRequests: number;
};

type CurrentPlanDetails = {
  id: string;
  name: string;
  description: string;
  price: string | number;
  currency: string;
  billingCycle: string;
  maxCampaigns: number | null;
  maxCampaignsPerDay: number | null;
  maxUsers: number | null;
  features: PlanFeatures;
  isActive: boolean;
  trialDays: number;
};

type CurrentSubscriptionApiResponse = {
  subscription: {
    id: string;
    tenantId: string;
    planId: string;
    plan: CurrentPlanDetails;
    status: string;
    startDate: string;
    endDate: string;
    autoRenew: boolean;
    gatewayProvider: string | null;
    gatewaySubscriptionId: string | null;
    cancelAtPeriodEnd?: boolean;
  } | null;
  payments: unknown[];
  usage: SubscriptionUsage | null;
};

type CurrentSubscriptionView = {
  id: string;
  planId: string;
  plan: CurrentPlanDetails;
  status: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  autoRenew: boolean;
  cancelAtPeriodEnd: boolean;
  gatewayProvider: string | null;
  gatewaySubscriptionId: string | null;
  usage: SubscriptionUsage | null;
};

function normalizeCurrentSubscription(
  response: CurrentSubscriptionApiResponse,
): CurrentSubscriptionView | null {
  const subscription = response.subscription;
  if (!subscription) return null;

  return {
    id: subscription.id,
    planId: subscription.planId,
    plan: subscription.plan,
    status: String(subscription.status ?? 'none').toLowerCase(),
    currentPeriodStart: subscription.startDate,
    currentPeriodEnd: subscription.endDate,
    autoRenew: Boolean(subscription.autoRenew),
    cancelAtPeriodEnd: Boolean(subscription.cancelAtPeriodEnd),
    gatewayProvider: subscription.gatewayProvider,
    gatewaySubscriptionId: subscription.gatewaySubscriptionId,
    usage: response.usage ?? null,
  };
}

const CHECKOUT_URL = 'https://phause.webandappdevelopmenttech.com/subscription/checkout';

function getPlanCheckoutUrl(planId: string) {
  const url = new URL(CHECKOUT_URL);
  url.searchParams.set('plan', planId);
  url.searchParams.set('cycle', 'monthly');
  return url.toString();
}

const IC_PLUS = <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>;
const IC_CLOSE = <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>;
const IC_EDIT = <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>;
const IC_CHECK = <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>;
const IC_CROSS = <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>;
const IC_STRIPE = <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.5 9.5c0-1.1.9-2 2-2H13a2 2 0 0 1 0 4h-1a2 2 0 0 0 0 4H14"/></svg>;

const SUB_STATUS: Record<string, { bg: string; fg: string; label: string }> = {
  active: { bg: 'color-mix(in oklch,var(--ax-viz-emerald) 15%,transparent)', fg: 'var(--ax-viz-emerald)', label: 'Active' },
  trialing: { bg: 'color-mix(in oklch,var(--ax-viz-cyan) 15%,transparent)', fg: 'var(--ax-viz-cyan)', label: 'Trial' },
  past_due: { bg: 'color-mix(in oklch,var(--ax-warning-500) 15%,transparent)', fg: 'var(--ax-warning-500)', label: 'Past Due' },
  cancelled: { bg: 'color-mix(in oklch,var(--ax-danger-500) 12%,transparent)', fg: 'var(--ax-danger-500)', label: 'Cancelled' },
  none: { bg: 'var(--ax-surface-subtle)', fg: 'var(--ax-text-muted)', label: 'No subscription' },
};



const FEATURE_LABELS: Record<string, string> = {
  apiQuota: 'API quota',
  api_quota: 'API quota',
  premiumTemplates: 'Premium templates',
  premium_templates: 'Premium templates',
  riskScoring: 'Risk scoring',
  risk_scoring: 'Risk scoring',
  advancedReports: 'Advanced reports',
  advanced_reports: 'Advanced reports',
  emailAllowlisting: 'Email allowlisting',
  directEmailInjection: 'Direct email injection',
  customDomains: 'Custom domains',
  prioritySupport: 'Priority support',
};

function titleCaseKey(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function featureLabel(key: string) {
  return FEATURE_LABELS[key] ?? titleCaseKey(key);
}

function toFeatureObject(features: AdminPlan['features']): PlanFeatures {
  if (Array.isArray(features)) {
    return Object.fromEntries(features.map((feature) => [feature, true]));
  }
  if (features && typeof features === 'object') return { ...features };
  return {};
}

function normalizePlan(plan: BillingPlan | AdminPlan): AdminPlan {
  const p = plan as unknown as Record<string, unknown>;
  return {
    id: String(p.id ?? ''),
    name: String(p.name ?? 'Untitled plan'),
    description: String(p.description ?? ''),
    price: Number(p.price ?? p.priceMonthly ?? 0),
    currency: String(p.currency ?? p.priceCurrency ?? 'USD'),
    billingCycle: String(p.billingCycle ?? 'monthly'),
    maxCampaigns: p.maxCampaigns == null ? null : Number(p.maxCampaigns),
    maxCampaignsPerDay: p.maxCampaignsPerDay == null ? null : Number(p.maxCampaignsPerDay),
    maxUsers: p.maxUsers == null ? (p.maxEmployees == null ? null : Number(p.maxEmployees)) : Number(p.maxUsers),
    features: toFeatureObject((p.featureValues ?? p.features ?? null) as AdminPlan['features']),
    trialDays: Number(p.trialDays ?? 0),
    isActive: p.isActive === undefined ? true : Boolean(p.isActive),
  };
}

function toForm(plan: AdminPlan): PlanForm {
  return {
    name: plan.name,
    description: plan.description,
    price: plan.price,
    currency: plan.currency,
    billingCycle: plan.billingCycle,
    maxCampaigns: plan.maxCampaigns,
    maxCampaignsPerDay: plan.maxCampaignsPerDay,
    maxUsers: plan.maxUsers,
    features: toFeatureObject(plan.features),
    trialDays: plan.trialDays,
    isActive: plan.isActive,
  };
}

function SubStatusBadge({ status }: { status: string }) {
  const s = SUB_STATUS[status] ?? SUB_STATUS.none;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 99, background: s.bg, color: s.fg, fontSize: 'var(--ax-text-sm)', fontWeight: 650 }}>
      <i style={{ width: 7, height: 7, borderRadius: '50%', background: s.fg }} />{s.label}
    </span>
  );
}

function ModalShell({ title, onClose, children, footer }: {
  title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode;
}) {
  return (
    <div role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(15,18,25,.58)', backdropFilter: 'blur(7px)' }}>
      <section className="ax-card" role="dialog" aria-modal="true" aria-label={title}
        style={{ width: '100%', maxWidth: 650, maxHeight: '92vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: 'var(--ax-shadow-lg)' }}>
        <header className="ax-card__header">
          <div className="ax-card__titles"><h2 className="ax-card__title">{title}</h2></div>
          <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" aria-label="Close modal" onClick={onClose}>{IC_CLOSE}</button>
        </header>
        <div className="ax-card__body" style={{ overflowY: 'auto' }}>{children}</div>
        <footer className="ax-card__footer ax-cluster" style={{ justifyContent: 'flex-end', gap: 10 }}>{footer}</footer>
      </section>
    </div>
  );
}

function PlanEditorModal({ plan, onClose, onSaved }: {
  plan: AdminPlan; onClose: () => void; onSaved: (plan: AdminPlan) => void;
}) {
  const [form, setForm] = useState<PlanForm>(() => toForm(plan));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useToastFeedback('', 'error');
  const [newFeatureKey, setNewFeatureKey] = useState('');

  const setField = <K extends keyof PlanForm>(key: K, value: PlanForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  function updateFeature(key: string, value: FeatureValue) {
    setForm((current) => ({ ...current, features: { ...current.features, [key]: value } }));
  }

  function addFeature() {
    const key = newFeatureKey.trim().replace(/\s+/g, '_');
    if (!key || key in form.features) return;
    updateFeature(key, true);
    setNewFeatureKey('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const payload: PlanForm = {
      ...form,
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      trialDays: Number(form.trialDays),
    };
    try {
      const updated = await apiClient.patch<Partial<AdminPlan> | undefined>(`/api/admin/plans/${encodeURIComponent(plan.id)}`, getAdminToken, payload);
      onSaved(normalizePlan({ ...plan, ...payload, ...(updated ?? {}) }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Unable to update this plan.');
    } finally {
      setSaving(false);
    }
  }

  const inputGrid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 };

  return (
    <ModalShell title={`Edit ${plan.name}`} onClose={onClose}
      footer={<><button type="button" className="ax-btn ax-btn--secondary" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" form="edit-plan-form" className={`ax-btn ax-btn--primary${saving ? ' is-loading' : ''}`} disabled={saving}><span className="ax-btn__spinner" aria-hidden="true" /><span className="ax-btn__label">{saving ? 'Saving…' : 'Save changes'}</span></button></>}>
      <form id="edit-plan-form" onSubmit={submit} style={{ display: 'grid', gap: 18 }}>
        {error && <div role="alert" className="ax-alert ax-alert--danger"><p className="ax-alert__message">{error}</p></div>}
        <div style={inputGrid}>
          <div className="ax-field"><label className="ax-label" htmlFor="edit-plan-name">Plan name</label><input id="edit-plan-name" className="ax-input" value={form.name} onChange={(e) => setField('name', e.target.value)} required /></div>
          <div className="ax-field"><label className="ax-label" htmlFor="edit-plan-price">Price</label><input id="edit-plan-price" className="ax-input" type="number" min="0" step="0.01" value={form.price} onChange={(e) => setField('price', Number(e.target.value))} required /></div>
          <div className="ax-field"><label className="ax-label" htmlFor="edit-plan-currency">Currency</label><select id="edit-plan-currency" className="ax-select" value={form.currency} onChange={(e) => setField('currency', e.target.value)}>{['USD', 'EUR', 'GBP', 'INR', 'CHF'].map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div className="ax-field"><label className="ax-label" htmlFor="edit-plan-cycle">Billing cycle</label><select id="edit-plan-cycle" className="ax-select" value={form.billingCycle} onChange={(e) => setField('billingCycle', e.target.value)}>{['monthly', 'yearly', 'weekly', 'one_time'].map((v) => <option key={v} value={v}>{v.replace('_', ' ')}</option>)}</select></div>
        </div>
        <div className="ax-field"><label className="ax-label" htmlFor="edit-plan-description">Description</label><textarea id="edit-plan-description" className="ax-input" rows={3} value={form.description} onChange={(e) => setField('description', e.target.value)} style={{ resize: 'vertical' }} /></div>
        <div style={inputGrid}>
          <div className="ax-field"><label className="ax-label" htmlFor="edit-max-campaigns">Max campaigns</label><input id="edit-max-campaigns" className="ax-input" type="number" min="0" placeholder="Unlimited" value={form.maxCampaigns ?? ''} onChange={(e) => setField('maxCampaigns', e.target.value === '' ? null : Number(e.target.value))} /></div>
          <div className="ax-field"><label className="ax-label" htmlFor="edit-max-daily">Max campaigns per day</label><input id="edit-max-daily" className="ax-input" type="number" min="0" placeholder="Unlimited" value={form.maxCampaignsPerDay ?? ''} onChange={(e) => setField('maxCampaignsPerDay', e.target.value === '' ? null : Number(e.target.value))} /></div>
          <div className="ax-field"><label className="ax-label" htmlFor="edit-max-users">Max users</label><input id="edit-max-users" className="ax-input" type="number" min="0" placeholder="Unlimited" value={form.maxUsers ?? ''} onChange={(e) => setField('maxUsers', e.target.value === '' ? null : Number(e.target.value))} /></div>
          <div className="ax-field"><label className="ax-label" htmlFor="edit-trial-days">Trial days</label><input id="edit-trial-days" className="ax-input" type="number" min="0" value={form.trialDays} onChange={(e) => setField('trialDays', Number(e.target.value))} /></div>
        </div>
        <section style={{ border: '1px solid var(--ax-border)', borderRadius: 'var(--ax-radius-lg)', padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 10 }}>
            <div><h3 style={{ margin: 0, fontSize: 'var(--ax-text-md)' }}>Plan features</h3><p style={{ margin: '3px 0 0', color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-xs)' }}>Toggle boolean features or change numeric quotas.</p></div>
          </div>
          {Object.entries(form.features).length === 0 && <p style={{ color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)' }}>No feature flags configured yet.</p>}
          <div style={{ display: 'grid', gap: 9 }}>
            {Object.entries(form.features).map(([key, value]) => (
              <div key={key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(110px,180px) auto', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--ax-border)' }}>
                <label htmlFor={`feature-${key}`} style={{ fontSize: 'var(--ax-text-sm)', fontWeight: 600 }}>{featureLabel(key)}</label>
                {typeof value === 'boolean' ? (
                  <select id={`feature-${key}`} className="ax-select" value={String(value)} onChange={(e) => updateFeature(key, e.target.value === 'true')}><option value="true">Enabled</option><option value="false">Disabled</option></select>
                ) : typeof value === 'number' ? (
                  <input id={`feature-${key}`} className="ax-input" type="number" value={value} onChange={(e) => updateFeature(key, Number(e.target.value))} />
                ) : (
                  <input id={`feature-${key}`} className="ax-input" value={String(value)} onChange={(e) => updateFeature(key, e.target.value)} />
                )}
                <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" title={`Remove ${featureLabel(key)}`} aria-label={`Remove ${featureLabel(key)}`} onClick={() => setForm((current) => { const next = { ...current.features }; delete next[key]; return { ...current, features: next }; })}>{IC_CLOSE}</button>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <input className="ax-input" aria-label="New feature key" placeholder="New feature key (e.g. apiQuota)" value={newFeatureKey} onChange={(e) => setNewFeatureKey(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addFeature())} />
            <button type="button" className="ax-btn ax-btn--secondary" onClick={addFeature}>Add feature</button>
          </div>
        </section>
        <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 'var(--ax-text-sm)', fontWeight: 600 }}>
          <input type="checkbox" checked={form.isActive} onChange={(e) => setField('isActive', e.target.checked)} /> Plan is active and available for subscription
        </label>
      </form>
    </ModalShell>
  );
}

function CreatePlanModal({ onClose, onSave }: { onClose: () => void; onSave: (p: BillingPlan) => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState(0);
  const [currency, setCurrency] = useState('USD');
  const [features, setFeatures] = useState<string[]>([]);
  const [featureInput, setFeatureInput] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      // Keep the existing create endpoint's legacy payload shape intact.
      const created = await createBillingPlan({
        name, description, priceMonthly: price, priceCurrency: currency,
        features, maxEmployees: null, maxCampaigns: null,
        maxCampaignsPerDay: null, apiQuotaMonthly: null,
      });
      onSave(created);
    } finally { setSaving(false); }
  }

  return (
    <ModalShell title="Create billing plan" onClose={onClose}
      footer={<><button type="button" className="ax-btn ax-btn--secondary" onClick={onClose}>Cancel</button><button type="submit" form="create-plan-form" className={`ax-btn ax-btn--primary${saving ? ' is-loading' : ''}`} disabled={saving}><span className="ax-btn__spinner" aria-hidden="true" /><span className="ax-btn__label">Create plan</span></button></>}>
      <form id="create-plan-form" onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
        <div className="ax-field"><label className="ax-label">Plan name</label><input className="ax-input" value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div className="ax-field"><label className="ax-label">Description</label><textarea className="ax-input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="ax-field"><label className="ax-label">Price</label><input className="ax-input" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(Number(e.target.value))} /></div>
          <div className="ax-field"><label className="ax-label">Currency</label><select className="ax-select" value={currency} onChange={(e) => setCurrency(e.target.value)}>{['USD', 'EUR', 'GBP', 'INR', 'CHF'].map((v) => <option key={v}>{v}</option>)}</select></div>
        </div>
        <div className="ax-field"><label className="ax-label">Features</label><div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 8 }}>{features.map((f) => <span key={f} style={{ padding: '4px 9px', borderRadius: 99, background: 'var(--ax-surface-subtle)', fontSize: 'var(--ax-text-xs)' }}>{f}<button type="button" onClick={() => setFeatures((old) => old.filter((x) => x !== f))} style={{ border: 0, background: 'none', cursor: 'pointer', marginLeft: 6 }}>×</button></span>)}</div><div style={{ display: 'flex', gap: 8 }}><input className="ax-input" value={featureInput} onChange={(e) => setFeatureInput(e.target.value)} placeholder="Add feature" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), featureInput.trim() && (setFeatures((old) => [...old, featureInput.trim()]), setFeatureInput('')))} /><button type="button" className="ax-btn ax-btn--secondary" onClick={() => { if (featureInput.trim()) { setFeatures((old) => [...old, featureInput.trim()]); setFeatureInput(''); } }}>Add</button></div></div>
      </form>
    </ModalShell>
  );
}

function FeatureValueView({ value }: { value: FeatureValue }) {
  if (typeof value === 'boolean') {
    return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 99, background: value ? 'color-mix(in oklch,var(--ax-viz-emerald) 13%,transparent)' : 'var(--ax-surface-subtle)', color: value ? 'var(--ax-viz-emerald)' : 'var(--ax-text-muted)', fontSize: 'var(--ax-text-xs)', fontWeight: 650 }}>{value ? IC_CHECK : IC_CROSS}{value ? 'Enabled' : 'Disabled'}</span>;
  }
  if (typeof value === 'number') {
    return <strong style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-strong)', fontVariantNumeric: 'tabular-nums' }}>{value.toLocaleString()}</strong>;
  }
  return <strong style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-strong)' }}>{value}</strong>;
}

function PlanCard({
  plan,
  isCurrent,
  onEdit,
  onDelete,
  canEdit,
  deleting,
}: {
  plan: AdminPlan;
  isCurrent: boolean;
  onEdit: (plan: AdminPlan) => void;
  onDelete: (plan: AdminPlan) => void;
  canEdit: boolean;
  deleting: boolean;
}) {
  const features = toFeatureObject(plan.features);
  const entries = Object.entries(features);

  const currencySymbol: Record<string, string> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    INR: '₹',
    CHF: 'CHF ',
  };

  const currency = plan.currency.toUpperCase();
  const symbol = currencySymbol[currency] ?? `${currency} `;
  const price = `${symbol}${plan.price.toLocaleString(undefined, {
    minimumFractionDigits: plan.price % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

  const limits = [
    {
      label: 'Campaigns',
      value:
        plan.maxCampaigns == null || plan.maxCampaigns === 0
          ? 'Unlimited'
          : plan.maxCampaigns.toLocaleString(),
    },
    {
      label: 'Daily campaigns',
      value:
        plan.maxCampaignsPerDay == null || plan.maxCampaignsPerDay === 0
          ? 'Unlimited'
          : plan.maxCampaignsPerDay.toLocaleString(),
    },
    {
      label: 'Users',
      value:
        plan.maxUsers == null || plan.maxUsers === 0
          ? 'Unlimited'
          : plan.maxUsers.toLocaleString(),
    },
    {
      label: 'Free trial',
      value: `${plan.trialDays} days`,
    },
  ];

  return (
    <article
      className={[
        'billing-plan-card',
        isCurrent ? 'billing-plan-card--current' : '',
        !plan.isActive ? 'billing-plan-card--inactive' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="billing-plan-card__accent" />

      {isCurrent && (
        <div className="billing-plan-card__current-badge">
          <ShieldCheck size={13} />
          Current plan
        </div>
      )}

      {canEdit && (
        <div className="billing-plan-card__actions">
          <button
            type="button"
            onClick={() => onEdit(plan)}
            title={`Edit ${plan.name}`}
            aria-label={`Edit ${plan.name}`}
            className="billing-plan-card__icon-button"
          >
            {IC_EDIT}
          </button>

          <button
            type="button"
            onClick={() => onDelete(plan)}
            title={`Delete ${plan.name}`}
            aria-label={`Delete ${plan.name}`}
            disabled={deleting}
            className="billing-plan-card__icon-button billing-plan-card__icon-button--danger"
          >
            <Trash2 size={15} />
          </button>
        </div>
      )}

      <div className="billing-plan-card__body">
        <div className="billing-plan-card__heading">
          <div className="billing-plan-card__title-row">
            <h3>{plan.name}</h3>

            {!plan.isActive && (
              <span className="billing-plan-card__inactive-badge">
                Inactive
              </span>
            )}
          </div>

          <p>
            {plan.description ||
              'A plan designed to support your organisation.'}
          </p>
        </div>

        <div className="billing-plan-card__pricing">
          <div className="billing-plan-card__price">
            <span>{price}</span>
            <small>
              / {String(plan.billingCycle || 'monthly').replace('_', ' ')}
            </small>
          </div>

          <span className="billing-plan-card__price-caption">
            {plan.billingCycle.toLowerCase() === 'yearly'
              ? 'Billed annually'
              : plan.billingCycle.toLowerCase() === 'one_time'
                ? 'One-time payment'
                : 'Billed monthly'}
          </span>
        </div>

        <div className="billing-plan-card__divider" />

        <section className="billing-plan-card__limits">
          <div className="billing-plan-card__section-heading">
            <span>Plan limits</span>
            <span>What's included</span>
          </div>

          <div className="billing-plan-card__limit-grid">
            {limits.map((item) => (
              <div className="billing-plan-card__limit" key={item.label}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>
        </section>

        {entries.length > 0 && (
          <>
            <div className="billing-plan-card__divider" />

            <section className="billing-plan-card__features">
              <div className="billing-plan-card__section-heading">
                <span>Included features</span>
                <span>{entries.length} features</span>
              </div>

              <ul>
                {entries.map(([key, value]) => (
                  <li key={key}>
                    <span className="billing-plan-card__feature-icon">
                      {typeof value === 'boolean' && !value ? (
                        IC_CROSS
                      ) : (
                        IC_CHECK
                      )}
                    </span>

                    <span className="billing-plan-card__feature-name">
                      {featureLabel(key)}
                    </span>

                    <span className="billing-plan-card__feature-value">
                      <FeatureValueView value={value} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        <div className="billing-plan-card__footer">
          <a
            href={getPlanCheckoutUrl(plan.id)}
            className={`ax-btn ax-btn--block ${
              isCurrent ? 'ax-btn--secondary' : 'ax-btn--primary'
            }`}
            style={{
              textDecoration: 'none',
              justifyContent: 'center',
              minHeight: 46,
            }}
          >
            {IC_STRIPE}
            <span className="ax-btn__label">
              {isCurrent ? 'View subscription' : 'Choose this plan'}
            </span>
          </a>

          <p>
            {isCurrent
              ? 'You are currently using this plan.'
              : 'Secure checkout · Manage your subscription anytime'}
          </p>
        </div>
      </div>
    </article>
  );
}

function SubscriptionCard({ sub }: {
  sub: CurrentSubscriptionView;
}) {
  const fmt = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  };
  const plan = sub.plan;
  const symbols: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', CHF: 'CHF ' };
  const currency = String(plan.currency || 'USD').toUpperCase();
  const price = `${symbols[currency] ?? `${currency} `}${Number(plan.price ?? 0).toLocaleString()}`;

  return (
    <div className="ax-card ax-card--filled">
      <div className="ax-card__header">
        <div className="ax-card__titles"><h2 className="ax-card__title">Current Subscription</h2></div>
        <SubStatusBadge status={sub.status} />
      </div>

      <div className="ax-card__body" style={{ display: 'grid', gap: 'var(--ax-space-6)' }}>
        <section style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0, flex: '1 1 240px' }}>
            <p style={{ margin: 0, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)', textTransform: 'uppercase' }}>Your current plan</p>
            <h3 style={{ margin: '5px 0', fontSize: 'var(--ax-text-2xl)', color: 'var(--ax-text-strong)' }}>{plan.name}</h3>
            <p style={{ margin: 0, color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)' }}>{plan.description}</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <strong style={{ fontSize: 'var(--ax-text-2xl)', color: 'var(--ax-text-strong)', fontVariantNumeric: 'tabular-nums' }}>{price}</strong>
            <p style={{ margin: '4px 0 0', color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)', textTransform: 'capitalize' }}>/ {String(plan.billingCycle || 'monthly').toLowerCase()}</p>
          </div>
        </section>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 'var(--ax-space-4)' }}>
          <div><p className="ax-label">Period start</p><strong style={{ color: 'var(--ax-text-strong)' }}>{fmt(sub.currentPeriodStart)}</strong></div>
          <div><p className="ax-label">Period end</p><strong style={{ color: 'var(--ax-text-strong)' }}>{fmt(sub.currentPeriodEnd)}</strong></div>
          <div><p className="ax-label">Auto renewal</p><strong style={{ color: 'var(--ax-text-strong)' }}>{sub.autoRenew ? 'Enabled' : 'Disabled'}</strong></div>
          <div><p className="ax-label">Payment provider</p><strong style={{ color: 'var(--ax-text-strong)', textTransform: 'capitalize' }}>{sub.gatewayProvider || 'N/A'}</strong></div>
        </section>

        {/* <section>
          <div style={{ marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 'var(--ax-text-md)', color: 'var(--ax-text-strong)' }}>Plan Usage</h3>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>Monitor your current usage and available limits.</p>
          </div>
          {!usage ? (
            <p style={{ color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)' }}>Usage information is currently unavailable.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 }}>
              {usageItems.map((item) => {
                const limit = Math.max(Number(item.limit ?? 0), 0);
                const used = Math.max(Number(item.used ?? 0), 0);
                const percentage = limit > 0 ? Math.min((used / limit) * 100, 100) : 0;
                return (
                  <div key={item.label} style={{ padding: 14, borderRadius: 'var(--ax-radius-lg)', background: 'var(--ax-surface-subtle)', border: '1px solid var(--ax-border)' }}>
                    <p style={{ margin: 0, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>{item.label}</p>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, marginTop: 8 }}>
                      <strong style={{ fontSize: 'var(--ax-text-xl)', color: 'var(--ax-text-strong)' }}>{used.toLocaleString()}</strong>
                      <span style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>/ {limit.toLocaleString()}</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 99, background: 'var(--ax-border)', overflow: 'hidden', marginTop: 12 }}>
                      <div style={{ height: '100%', width: `${percentage}%`, borderRadius: 99, background: 'var(--ax-accent)', transition: 'width .3s ease' }} />
                    </div>
                    <p style={{ margin: '7px 0 0', fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>{Math.max(limit - used, 0).toLocaleString()} remaining</p>
                  </div>
                );
              })}
            </div>
          )}
        </section> */}

        {/* <secntion> */}
      </div>

      {/* {sub.status === 'active' && !sub.cancelAtPeriodEnd && (
        <div className="ax-card__footer ax-cluster" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className={`ax-btn ax-btn--danger ax-btn--ghost${cancelling ? ' is-loading' : ''}`} aria-busy={cancelling} onClick={onCancel} disabled={cancelling}>
            <span className="ax-btn__spinner" aria-hidden="true" />{IC_CANCEL}<span className="ax-btn__label">Cancel subscription</span>
          </button>
        </div>
      )}
      {sub.cancelAtPeriodEnd && (
        <div className="ax-card__footer"><p style={{ margin: 0, fontSize: 'var(--ax-text-sm)', color: 'var(--ax-warning-500)' }}>Your subscription will cancel at the end of the current billing period ({fmt(sub.currentPeriodEnd)}).</p></div>
      )} */}
    </div>
  );
}

export function Billing() {
  const userRole = useAuthStore((state) => state.userRole);
  const adminToken = useAuthStore((state) => state.adminToken);
  const canEditPlans = userRole === 'admin' && Boolean(adminToken);

  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [sub, setSub] = useState<CurrentSubscriptionView | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editingPlan, setEditingPlan] = useState<AdminPlan | null>(null);
  const [planToDelete, setPlanToDelete] = useState<AdminPlan | null>(null);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<BillingPlan | null>(null);
  const [paymentProviders, setPaymentProviders] = useState<PaymentProvider[]>([]);
  const [toast, setToast] = useToastFeedback('', 'auto');
  const [loadError, setLoadError] = useToastFeedback('', 'error');
  const handleApiError = useApiErrorHandler();

  useEffect(() => {
    let alive = true;
    const plansRequest = canEditPlans ? listAdminBillingPlans() : listBillingPlans();
    const subscriptionRequest = canEditPlans
      ? Promise.resolve(null)
      : apiClient.get<CurrentSubscriptionApiResponse>('/api/subscriptions/current', getAppToken);
    Promise.allSettled([
      plansRequest,
      subscriptionRequest,
    ])
      .then(([plansResult, subscriptionResult]) => {
        if (!alive) return;
        if (plansResult.status === 'fulfilled') setPlans(plansResult.value.map(normalizePlan));
        if (subscriptionResult.status === 'fulfilled' && subscriptionResult.value) {
          setSub(normalizeCurrentSubscription(subscriptionResult.value));
        }
        for (const result of [plansResult, subscriptionResult]) {
          if (result.status === 'rejected' && result.reason instanceof ApiError && result.reason.status === 401) {
            handleApiError(result.reason);
            return;
          }
        }
        const errors = [plansResult, subscriptionResult].flatMap((result) => result.status === 'rejected'
          ? [result.reason instanceof Error ? result.reason.message : 'Unable to load billing data.'] : []);
        setLoadError(errors.join(' '));
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEditPlans]);

  useEffect(() => {
    if (canEditPlans) return;
    let alive = true;
    listPaymentGateways()
      .then((providers) => { if (alive) setPaymentProviders(providers); })
      .catch(() => { if (alive) setPaymentProviders([]); });
    return () => { alive = false; };
  }, [canEditPlans]);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(''), 4000);
  }

  function onPlanCreated(plan: BillingPlan) {
    setPlans((current) => [...current, normalizePlan(plan)]);
    setShowCreate(false);
    showToast(`Plan "${plan.name}" created successfully.`);
  }

  function onPlanUpdated(plan: AdminPlan) {
    setPlans((current) => current.map((item) => item.id === plan.id ? plan : item));
    setEditingPlan(null);
    showToast(`Plan "${plan.name}" updated successfully.`);
  }

  async function handleDeletePlan() {
    if (!planToDelete || deletingPlanId) return;
    const plan = planToDelete;
    setDeletingPlanId(plan.id);
    try {
      await deleteBillingPlan(plan.id);
      setPlans((current) => current.filter((item) => item.id !== plan.id));
      setPlanToDelete(null);
      showToast(`Plan "${plan.name}" deleted successfully.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to delete the plan.';
      showToast(`Unable to delete plan "${plan.name}": ${message}`);
    } finally {
      setDeletingPlanId(null);
    }
  }

  async function handleCheckout(plan: BillingPlan, provider: PaymentProvider) {
    setCheckingOut(plan.id);
    try {
      const session = await createCheckoutSession(plan.id, provider);
      if (session.url) {
        window.location.href = session.url;
      } else {
        showToast(`No checkout URL returned by ${provider}.`);
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to create checkout session.');
    } finally {
      setCheckingOut(null);
      setSelectedPlan(null);
    }
  }
const BILLING_STYLES = `
  .billing-plan-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    align-items: stretch;
    gap: 22px;
    padding: 12px 2px 4px;
  }

  .billing-plan-grid--count-1 {
    grid-template-columns: minmax(0, 460px);
    justify-content: center;
  }

  .billing-plan-grid--count-2 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .billing-plan-card {
    position: relative;
    display: flex;
    min-width: 0;
    height: 100%;
    overflow: hidden;
    flex-direction: column;
    border: 1px solid var(--ax-border);
    border-radius: 18px;
    background: var(--ax-surface-raised);
    box-shadow: var(--ax-shadow-sm);
    transition:
      transform .25s ease,
      border-color .25s ease,
      box-shadow .25s ease;
  }

  .billing-plan-card:hover {
    transform: translateY(-5px);
    border-color: color-mix(in oklch, var(--ax-accent) 45%, var(--ax-border));
    box-shadow: var(--ax-shadow-lg);
  }

  .billing-plan-card--current {
    border: 2px solid var(--ax-accent);
    box-shadow: 0 8px 30px color-mix(in oklch, var(--ax-accent) 12%, transparent);
  }

  .billing-plan-card--inactive {
    opacity: .72;
  }

  .billing-plan-card__accent {
    height: 5px;
    flex-shrink: 0;
    background: linear-gradient(
      90deg,
      var(--ax-accent),
      color-mix(in oklch, var(--ax-accent) 35%, transparent)
    );
  }

  .billing-plan-card--current .billing-plan-card__accent {
    height: 6px;
  }

  .billing-plan-card__current-badge {
    position: absolute;
    top: 17px;
    right: 18px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-radius: 99px;
    background: color-mix(in oklch, var(--ax-accent) 13%, transparent);
    color: var(--ax-accent);
    font-size: 11px;
    font-weight: 750;
  }

  .billing-plan-card__actions {
    position: absolute;
    top: 17px;
    right: 16px;
    z-index: 2;
    display: flex;
    gap: 7px;
  }

  .billing-plan-card__icon-button {
    display: grid;
    width: 34px;
    height: 34px;
    place-items: center;
    border: 1px solid var(--ax-border);
    border-radius: 9px;
    background: var(--ax-surface-raised);
    color: var(--ax-text-muted);
    cursor: pointer;
    transition: all .2s ease;
  }

  .billing-plan-card__icon-button:hover {
    border-color: var(--ax-accent);
    background: color-mix(in oklch, var(--ax-accent) 9%, transparent);
    color: var(--ax-accent);
  }

  .billing-plan-card__icon-button--danger:hover {
    border-color: var(--ax-danger-500);
    background: color-mix(in oklch, var(--ax-danger-500) 9%, transparent);
    color: var(--ax-danger-500);
  }

  .billing-plan-card__icon-button:disabled {
    cursor: not-allowed;
    opacity: .5;
  }

  .billing-plan-card__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 21px;
    padding: 25px 23px 22px;
  }

  .billing-plan-card__heading {
    min-height: 88px;
    padding-right: 0;
  }

  .billing-plan-card__actions ~ .billing-plan-card__body .billing-plan-card__heading {
    padding-right: 82px;
  }

  .billing-plan-card__current-badge ~ .billing-plan-card__body .billing-plan-card__heading {
    padding-right: 105px;
  }

  .billing-plan-card__title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .billing-plan-card__title-row h3 {
    margin: 0;
    color: var(--ax-text-strong);
    font-size: clamp(19px, 1.5vw, 23px);
    font-weight: 750;
    letter-spacing: -.035em;
    overflow-wrap: anywhere;
  }

  .billing-plan-card__title-row .billing-plan-card__inactive-badge {
    padding: 4px 8px;
    border-radius: 99px;
    background: var(--ax-surface-subtle);
    color: var(--ax-text-muted);
    font-size: 10px;
    font-weight: 700;
  }

  .billing-plan-card__heading p {
    margin: 9px 0 0;
    color: var(--ax-text-muted);
    font-size: 13px;
    line-height: 1.65;
  }

  .billing-plan-card__pricing {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .billing-plan-card__price {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 7px;
  }

  .billing-plan-card__price > span {
    color: var(--ax-text-strong);
    font-size: clamp(30px, 2.5vw, 38px);
    font-weight: 800;
    letter-spacing: -.055em;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .billing-plan-card__price small {
    color: var(--ax-text-muted);
    font-size: 13px;
    font-weight: 500;
  }

  .billing-plan-card__price-caption {
    color: var(--ax-text-subtle);
    font-size: 11px;
  }

  .billing-plan-card__divider {
    height: 1px;
    flex-shrink: 0;
    background: var(--ax-border);
  }

  .billing-plan-card__limits,
  .billing-plan-card__features {
    display: grid;
    gap: 13px;
  }

  .billing-plan-card__section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .billing-plan-card__section-heading > span:first-child {
    color: var(--ax-text-strong);
    font-size: 12px;
    font-weight: 750;
  }

  .billing-plan-card__section-heading > span:last-child {
    color: var(--ax-text-subtle);
    font-size: 10px;
    font-weight: 600;
  }

  .billing-plan-card__limit-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 9px;
  }

  .billing-plan-card__limit {
    display: flex;
    min-width: 0;
    min-height: 66px;
    flex-direction: column;
    justify-content: center;
    gap: 7px;
    padding: 11px 12px;
    border: 1px solid var(--ax-border);
    border-radius: 11px;
    background: var(--ax-surface-subtle);
  }

  .billing-plan-card__limit > span {
    color: var(--ax-text-muted);
    font-size: 10px;
    font-weight: 550;
  }

  .billing-plan-card__limit strong {
    color: var(--ax-text-strong);
    font-size: 14px;
    font-weight: 750;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
  }

  .billing-plan-card__features ul {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .billing-plan-card__features li {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 9px;
  }

  .billing-plan-card__feature-icon {
    display: grid;
    width: 21px;
    height: 21px;
    flex: 0 0 21px;
    place-items: center;
    border-radius: 50%;
    background: color-mix(in oklch, var(--ax-viz-emerald) 12%, transparent);
    color: var(--ax-viz-emerald);
  }

  .billing-plan-card__feature-name {
    min-width: 0;
    flex: 1;
    color: var(--ax-text);
    font-size: 12px;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .billing-plan-card__feature-value {
    flex-shrink: 0;
  }

  .billing-plan-card__footer {
    display: grid;
    gap: 10px;
    margin-top: auto;
    padding-top: 4px;
  }

  .billing-plan-card__footer > p {
    margin: 0;
    color: var(--ax-text-subtle);
    font-size: 10px;
    line-height: 1.5;
    text-align: center;
  }

  @media (max-width: 1100px) {
    .billing-plan-grid,
    .billing-plan-grid--count-2 {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .billing-plan-grid--count-1 {
      grid-template-columns: minmax(0, 460px);
    }
  }

  @media (max-width: 700px) {
    .billing-plan-grid,
    .billing-plan-grid--count-1,
    .billing-plan-grid--count-2 {
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
    }

    .billing-plan-card__body {
      padding: 22px 18px 19px;
    }

    .billing-plan-card__heading {
      min-height: auto;
    }

    .billing-plan-card__price > span {
      font-size: 34px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .billing-plan-card,
    .billing-plan-card__icon-button {
      transition: none;
    }

    .billing-plan-card:hover {
      transform: none;
    }
  }
`;
  const currentPlanId = sub && ['active', 'trialing', 'past_due'].includes(sub.status) ? sub.planId : null;

  if (canEditPlans) {
    return (
      <>
      <style>{BILLING_STYLES}</style>
        {showCreate && <CreatePlanModal onClose={() => setShowCreate(false)} onSave={onPlanCreated} />}
        {editingPlan && <PlanEditorModal plan={editingPlan} onClose={() => setEditingPlan(null)} onSaved={onPlanUpdated} />}
        {planToDelete && <ModalShell
          title="Delete subscription plan?"
          onClose={() => { if (!deletingPlanId) setPlanToDelete(null); }}
          footer={<>
            <button type="button" className="ax-btn ax-btn--secondary" onClick={() => setPlanToDelete(null)} disabled={Boolean(deletingPlanId)}>Cancel</button>
            <button type="button" className={`ax-btn ax-btn--danger${deletingPlanId ? ' is-loading' : ''}`} onClick={() => void handleDeletePlan()} disabled={Boolean(deletingPlanId)}>
              <span className="ax-btn__spinner" aria-hidden="true" />
              <span className="ax-btn__label">{deletingPlanId ? 'Deleting…' : 'Delete plan'}</span>
            </button>
          </>}
        >
          <p style={{ margin: 0, color: 'var(--ax-text-muted)' }}>
            Delete <strong>{planToDelete.name}</strong>? This action cannot be undone.
          </p>
        </ModalShell>}
        {toast && <div role="status" aria-live="polite" style={{ position: 'fixed', bottom: 'var(--ax-space-6)', right: 'var(--ax-space-6)', zIndex: 2000, background: 'var(--ax-surface-raised)', border: '1px solid var(--ax-border)', borderRadius: 'var(--ax-radius-lg)', padding: 'var(--ax-space-3) var(--ax-space-5)', boxShadow: 'var(--ax-shadow-lg)', fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-strong)' }}>{toast}</div>}
        <PageHead
          title="Billing & Plans"
          subtitle="Manage subscription plans for your platform."
          actions={
            <button type="button" className="ax-btn ax-btn--primary" onClick={() => setShowCreate(true)}>
              {IC_PLUS}<span className="ax-btn__label">Create a Plan</span>
            </button>
          }
        />
        {loadError && <div role="alert" className="ax-alert ax-alert--danger"><p className="ax-alert__message">{loadError}</p></div>}
        <section className="ax-card" style={{ marginBottom: 'var(--ax-space-6)' }}>
          <div className="ax-card__body" style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--ax-space-4)', padding: 'var(--ax-space-6)' }}>
            <span aria-hidden="true" style={{ display: 'grid', placeItems: 'center', flex: '0 0 52px', width: 52, height: 52, borderRadius: 'var(--ax-radius-lg)', background: 'color-mix(in oklch, var(--ax-accent) 12%, transparent)', color: 'var(--ax-accent)' }}>
              <ShieldCheck size={26} />
            </span>
            <div>
              <h2 style={{ margin: 0, fontSize: 'var(--ax-text-xl)', fontWeight: 'var(--ax-weight-semibold)', color: 'var(--ax-text-strong)' }}>You are the Super Admin</h2>
              <p style={{ margin: 'var(--ax-space-2) 0 0', maxWidth: 680, fontSize: 'var(--ax-text-sm)', lineHeight: 1.6, color: 'var(--ax-text-muted)' }}>
                Create and manage subscription plans made available to organisations. Changes here affect the plans displayed across the platform.
              </p>
            </div>
          </div>
        </section>
        <section aria-labelledby="admin-plan-heading">
          <div style={{ marginBottom: 'var(--ax-space-4)' }}>
            <h2 id="admin-plan-heading" style={{ margin: 0, fontSize: 'var(--ax-text-xl)', fontWeight: 'var(--ax-weight-semibold)', color: 'var(--ax-text-strong)' }}>Manage Subscription Plans</h2>
            <p style={{ margin: '4px 0 0', fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>Configure plan pricing, limits, features, and availability.</p>
          </div>
          {loading
            ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 'var(--ax-space-5)' }}>{Array.from({ length: 3 }).map((_, index) => <div key={index} className="ax-skeleton" style={{ height: 390, borderRadius: 'var(--ax-radius-xl)' }} />)}</div>
            : plans.length === 0
              ? <div className="ax-card"><div className="ax-card__body" style={{ padding: 'var(--ax-space-8)', textAlign: 'center', color: 'var(--ax-text-muted)' }}>No subscription plans are available yet. Create a plan to get started.</div></div>
              : <div
                  className={`billing-plan-grid billing-plan-grid--count-${Math.min(
                    plans.length,
                    3,
                  )}`}
                >
                  {plans.map((plan) => (
                    <PlanCard
                      key={plan.id}
                      plan={plan}
                      isCurrent={plan.id === currentPlanId}
                      canEdit={canEditPlans}
                      onEdit={setEditingPlan}
                      onDelete={setPlanToDelete}
                      deleting={deletingPlanId === plan.id}
                    />
                  ))}
                </div>}
        </section>
      </>
    );
  }

  return <>
    <style>{BILLING_STYLES}</style>
    {selectedPlan && (
      <PaymentGatewayChooser
        planName={selectedPlan.name}
        providers={paymentProviders}
        checkingOut={checkingOut === selectedPlan.id}
        onChoose={(provider) => void handleCheckout(selectedPlan, provider)}
        onClose={() => setSelectedPlan(null)}
      />
    )}
    {showCreate && <CreatePlanModal onClose={() => setShowCreate(false)} onSave={onPlanCreated} />}
    {editingPlan && canEditPlans && <PlanEditorModal plan={editingPlan} onClose={() => setEditingPlan(null)} onSaved={onPlanUpdated} />}
    {toast && <div role="status" aria-live="polite" style={{ position: 'fixed', bottom: 'var(--ax-space-6)', right: 'var(--ax-space-6)', zIndex: 2000, background: 'var(--ax-surface-raised)', border: '1px solid var(--ax-border)', borderRadius: 'var(--ax-radius-lg)', padding: 'var(--ax-space-3) var(--ax-space-5)', boxShadow: 'var(--ax-shadow-lg)', fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-strong)' }}>{toast}</div>}
    <PageHead title="Billing & Plans" subtitle="Manage your subscription and available billing plans." actions={canEditPlans ? <button type="button" className="ax-btn ax-btn--secondary" onClick={() => setShowCreate(true)}>{IC_PLUS}<span className="ax-btn__label">Create Plan</span></button> : undefined} />
    {loadError && <div role="alert" className="ax-alert ax-alert--danger"><p className="ax-alert__message">{loadError}</p></div>}
    {loading ? <div className="ax-skeleton" style={{ width: '100%', height: 120, borderRadius: 'var(--ax-radius-xl)', marginBottom: 'var(--ax-space-6)' }} /> : sub ? <div style={{ marginBottom: 'var(--ax-space-6)' }}><SubscriptionCard sub={sub} /></div> : null}
    <div style={{ marginBottom: 'var(--ax-space-4)' }}>
      <h2 style={{ margin: 0, fontSize: 'var(--ax-text-xl)', fontWeight: 'var(--ax-weight-semibold)', color: 'var(--ax-text-strong)' }}>Available Plans</h2>
      <p style={{ margin: '4px 0 0', fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>Compare plan limits and features. Subscribe opens checkout for the selected plan.</p>
      {canEditPlans && <p style={{ margin: '6px 0 0', fontSize: 'var(--ax-text-xs)', color: 'var(--ax-viz-emerald)' }}>Super Admin access: plan editing is enabled.</p>}
    </div>
    {loading ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 'var(--ax-space-5)' }}>{Array.from({ length: 3 }).map((_, i) => <div key={i} className="ax-skeleton" style={{ height: 390, borderRadius: 'var(--ax-radius-xl)' }} />)}</div>
      : plans.length === 0 ? <div className="ax-card"><div className="ax-card__body" style={{ textAlign: 'center', padding: 'var(--ax-space-10)', color: 'var(--ax-text-subtle)' }}>No plans are available yet.</div></div>
      : <div
          className={`billing-plan-grid billing-plan-grid--count-${Math.min(
            plans.length,
            3,
          )}`}
        >
          {plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              isCurrent={plan.id === currentPlanId}
              canEdit={canEditPlans}
              onEdit={setEditingPlan}
              onDelete={setPlanToDelete}
              deleting={deletingPlanId === plan.id}
            />
          ))}
        </div>}
  </>;
}

export default Billing;