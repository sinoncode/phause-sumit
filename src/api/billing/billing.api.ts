/*
 * Phause — Billing API (Extras — Plans & Subscriptions).
 *
 * All routes use appToken (Bearer).
 * Endpoints:
 *   POST   /api/plans                             — Create plan
 *   GET    /api/plans                             — List plans
 *   DELETE /api/plans/:id                         — Delete plan
 *   POST   /api/subscriptions/checkout            — Create Stripe checkout session
 *   GET    /api/subscriptions/current             — Get current subscription
 *   POST   /api/subscriptions/:id/cancel          — Cancel subscription
 */

import { apiClient } from '../client';
import { getAdminToken, getAppToken } from '../../stores/auth.store';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface BillingPlan {
  id: string;
  name: string;
  description: string;
  priceMonthly: number;
  priceCurrency: string;
  features: string[];
  maxEmployees: number | null;
  maxCampaigns: number | null;
  maxCampaignsPerDay: number | null;
  apiQuotaMonthly: number | null;
  stripePriceId: string;
  billingCycle?: string;
  maxUsers?: number | null;
  trialDays?: number;
  isActive?: boolean;
  featureValues?: Record<string, boolean | number | string>;
}

export interface Subscription {
  id: string;
  planId: string;
  planName: string;
  status: 'active' | 'trialing' | 'past_due' | 'pending' | 'cancelled' | 'none';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  gatewayProvider: PaymentProvider | null;
  gatewaySubscriptionId: string | null;
}

export interface BillingUsage {
  maxCampaigns: number;
  maxCampaignsPerDay: number;
  maxUsers: number;
  usedCampaigns: number;
  usedCampaignsToday: number;
  usedUsers: number;
  remainingCampaigns: number;
  remainingCampaignsToday: number;
  remainingUsers: number;
  monthlyApiQuota: number;
  usedApiRequests: number;
  remainingApiRequests: number;
}

export interface BillingDetails {
  billingName: string;
  billingEmail: string;
  billingAddressLine1: string;
  billingAddressLine2: string;
  billingCity: string;
  billingPostalCode: string;
  billingCountry: string;
  taxId: string;
}

export interface PaymentMethod {
  id: string;
  brand: string;
  last4: string;
  expMonth: number | null;
  expYear: number | null;
  isDefault: boolean;
}

export interface PaymentMethodsResponse {
  provider: PaymentProvider | null;
  supported: boolean;
  canAdd: boolean;
  methods: PaymentMethod[];
  message?: string;
}

export interface BillingInvoice {
  id: string;
  paymentId?: string;
  date: string;
  description: string;
  amount: number;
  currency: string;
  status: string;
  provider: string;
  receiptUrl: string | null;
}

export interface SubscriptionUsage {
  maxCampaigns: number;
  maxUsers: number;
  monthlyApiQuota: number;
  usedApiRequests: number;
  remainingApiRequests: number;
  usedCampaigns: number;
  usedUsers: number;
  remainingCampaigns: number;
  remainingUsers: number;
}

export interface SubscriptionPayment {
  id: string;
  amount?: number;
  currency?: string;
  status?: string;
  createdAt?: string;
  paymentDate?: string;
  [key: string]: unknown;
}

export interface CurrentSubscriptionResponse {
  subscription: Subscription | null;
  payments: SubscriptionPayment[];
  usage: SubscriptionUsage | null;
}

export interface CheckoutSession {
  sessionId: string;
  url: string;
  provider: PaymentProvider;
}

export type PaymentProvider = 'stripe' | 'razorpay' | 'paypal';

export type BillingPlanFormValues = Omit<BillingPlan, 'id' | 'stripePriceId' | 'isActive'>;

// ── Adapters ──────────────────────────────────────────────────────────────────

function adaptPlan(raw: Record<string, unknown>): BillingPlan {
  const features = raw.features && typeof raw.features === 'object'
    ? raw.features as Record<string, unknown>
    : {};
  const featureValues = raw.features && typeof raw.features === 'object' && !Array.isArray(raw.features)
    ? Object.fromEntries(
        Object.entries(features).filter(([, value]) =>
          typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string',
        ),
      ) as Record<string, boolean | number | string>
    : undefined;
  return {
    id:            String(raw.id ?? ''),
    name:          String(raw.name ?? ''),
    description:   String(raw.description ?? ''),
    priceMonthly:  Number(raw.priceMonthly ?? raw.price_monthly ?? raw.price ?? 0),
    priceCurrency: String(raw.priceCurrency ?? raw.price_currency ?? raw.currency ?? 'USD'),
    features:      Array.isArray(raw.features)
      ? raw.features as string[]
      : Object.entries(features)
        .filter(([feature, enabled]) => feature !== 'apiQuotaMonthly' && enabled === true)
        .map(([feature]) => feature),
    maxEmployees:  raw.maxEmployees != null ? Number(raw.maxEmployees) : raw.maxUsers != null ? Number(raw.maxUsers) || null : null,
    maxCampaigns:  raw.maxCampaigns != null ? Number(raw.maxCampaigns) : raw.max_campaigns != null ? Number(raw.max_campaigns) : null,
    maxCampaignsPerDay: raw.maxCampaignsPerDay != null
      ? Number(raw.maxCampaignsPerDay) || null
      : raw.max_campaigns_per_day != null
        ? Number(raw.max_campaigns_per_day) || null
        : null,
    apiQuotaMonthly: features.apiQuotaMonthly != null
      ? Number(features.apiQuotaMonthly) || null
      : null,
    stripePriceId: String(raw.gatewayPriceId ?? raw.gateway_price_id ?? raw.stripePriceId ?? raw.stripe_price_id ?? ''),
    billingCycle: raw.billingCycle == null && raw.billing_cycle == null ? undefined : String(raw.billingCycle ?? raw.billing_cycle),
    maxUsers: raw.maxUsers != null ? Number(raw.maxUsers) : raw.maxEmployees != null ? Number(raw.maxEmployees) : null,
    trialDays: raw.trialDays != null ? Number(raw.trialDays) : raw.trial_days != null ? Number(raw.trial_days) : undefined,
    isActive: typeof raw.isActive === 'boolean' ? raw.isActive : typeof raw.is_active === 'boolean' ? raw.is_active : undefined,
    featureValues,
  };
}

function adaptSubscription(rawResponse: Record<string, unknown>): Subscription {
  const raw = (rawResponse.subscription && typeof rawResponse.subscription === 'object'
    ? rawResponse.subscription
    : rawResponse) as Record<string, unknown>;
  const status = String(raw.status ?? 'none').toLowerCase();
  return {
    id:                   String(raw.id ?? ''),
    planId:               String(raw.planId ?? raw.plan_id ?? ''),
    planName:             String((raw.plan as Record<string, unknown> | undefined)?.name ?? raw.planName ?? raw.plan_name ?? ''),
    status:               (status === 'active' || status === 'trialing' || status === 'past_due' || status === 'pending' || status === 'cancelled' ? status : 'none') as Subscription['status'],
    currentPeriodStart:   String(raw.startDate ?? raw.start_date ?? raw.currentPeriodStart ?? raw.current_period_start ?? ''),
    currentPeriodEnd:     String(raw.endDate ?? raw.end_date ?? raw.currentPeriodEnd ?? raw.current_period_end ?? ''),
    cancelAtPeriodEnd:    typeof raw.cancelAtPeriodEnd === 'boolean'
      ? raw.cancelAtPeriodEnd
      : typeof raw.cancel_at_period_end === 'boolean'
        ? raw.cancel_at_period_end
        : status === 'cancelled' ||
          (raw.autoRenew === false &&
            raw.gatewayProvider !== 'local' &&
            raw.gateway_provider !== 'local' &&
            raw.gatewaySubscriptionId != null),
    gatewayProvider: raw.gatewayProvider === 'razorpay' || raw.gatewayProvider === 'paypal' || raw.gatewayProvider === 'stripe'
      ? raw.gatewayProvider
      : null,
    gatewaySubscriptionId: raw.gatewaySubscriptionId
      ? String(raw.gatewaySubscriptionId)
      : raw.gateway_subscription_id
        ? String(raw.gateway_subscription_id)
        : null,
  };
}

// ── API functions ─────────────────────────────────────────────────────────────

/** Create a billing plan */
export async function createBillingPlan(values: BillingPlanFormValues): Promise<BillingPlan> {
  const raw = await apiClient.post<Record<string, unknown>>('/api/admin/plans', getAdminToken, {
    name: values.name,
    description: values.description,
    price: values.priceMonthly,
    currency: values.priceCurrency.toLowerCase(),
    billingCycle: 'MONTHLY',
    maxCampaigns: values.maxCampaigns ?? 0,
    maxCampaignsPerDay: values.maxCampaignsPerDay ?? 0,
    maxUsers: values.maxEmployees ?? 0,
    features: {
      ...Object.fromEntries(values.features.map((feature) => [feature, true])),
      apiQuotaMonthly: values.apiQuotaMonthly ?? 0,
    },
  });
  return adaptPlan(raw);
}

export async function updateBillingPlan(
  planId: string,
  values: BillingPlanFormValues,
  isActive = true,
): Promise<BillingPlan> {
  const raw = await apiClient.patch<Record<string, unknown>>(
    `/api/admin/plans/${encodeURIComponent(planId)}`,
    getAdminToken,
    {
      name: values.name,
      description: values.description,
      price: values.priceMonthly,
      currency: values.priceCurrency.toLowerCase(),
      billingCycle: 'MONTHLY',
      maxCampaigns: values.maxCampaigns ?? 0,
      maxCampaignsPerDay: values.maxCampaignsPerDay ?? 0,
      maxUsers: values.maxEmployees ?? 0,
      features: {
        ...Object.fromEntries(values.features.map((feature) => [feature, true])),
        apiQuotaMonthly: values.apiQuotaMonthly ?? 0,
      },
      isActive,
    },
  );
  return adaptPlan(raw);
}

export async function deleteBillingPlan(planId: string): Promise<void> {
  await apiClient.delete(`/api/admin/plans/${encodeURIComponent(planId)}`, getAdminToken);
}

/** List all billing plans */
export async function listBillingPlans(): Promise<BillingPlan[]> {
  const raw = await apiClient.get<unknown[]>('/api/plans', getAppToken);
  if (!Array.isArray(raw)) throw new Error('The plans API returned an invalid response.');
  return raw.map((r) => adaptPlan(r as Record<string, unknown>));
}

export async function listAdminBillingPlans(): Promise<BillingPlan[]> {
  const raw = await apiClient.get<unknown[]>('/api/admin/plans', getAdminToken);
  if (!Array.isArray(raw)) throw new Error('The admin plans API returned an invalid response.');
  return raw.map((r) => adaptPlan(r as Record<string, unknown>));
}

/** List the payment gateways configured by the platform. */
export async function listPaymentGateways(): Promise<PaymentProvider[]> {
  const raw = await apiClient.get<{ providers?: unknown }>('/api/subscriptions/gateways', getAppToken);
  if (!Array.isArray(raw.providers)) throw new Error('The payment gateways API returned an invalid response.');
  return raw.providers.filter(
    (provider): provider is PaymentProvider =>
      provider === 'stripe' || provider === 'razorpay' || provider === 'paypal',
  );
}

/** Create a recurring checkout session for a plan using the selected gateway. */
export async function createCheckoutSession(
  planId: string,
  provider: PaymentProvider,
): Promise<CheckoutSession> {
  const raw = await apiClient.post<Record<string, unknown>>(
    '/api/subscriptions/checkout', getAppToken, { planId, provider },
  );
  return {
    sessionId: String(raw.sessionId ?? raw.session_id ?? raw.id ?? ''),
    url:       String(raw.url ?? raw.checkoutUrl ?? raw.checkout_url ?? ''),
    provider:   (raw.provider === 'razorpay' || raw.provider === 'paypal' ? raw.provider : provider),
  };
}

export async function changeBillingPlan(planId: string): Promise<void> {
  await apiClient.post('/api/subscriptions/change-plan', getAppToken, { planId });
}

export async function selectFreeBillingPlan(planId: string): Promise<void> {
  await apiClient.post('/api/subscriptions/select-plan', getAppToken, { planId });
}

/** Get the current subscription for the org */
/** Get current subscription, payments and usage for the organisation */
export async function getCurrentSubscription(): Promise<CurrentSubscriptionResponse> {
  const raw = await apiClient.get<Record<string, unknown> | null>(
    '/api/subscriptions/current',
    getAppToken
  );

  if (!raw) {
    return {
      subscription: null,
      payments: [],
      usage: null,
    };
  }

  const subscriptionRaw =
    raw.subscription &&
    typeof raw.subscription === 'object'
      ? raw.subscription as Record<string, unknown>
      : null;

  const usageRaw =
    raw.usage &&
    typeof raw.usage === 'object'
      ? raw.usage as Record<string, unknown>
      : null;

  const paymentsRaw = Array.isArray(raw.payments)
    ? raw.payments
    : [];

  return {
    subscription: subscriptionRaw
      ? adaptSubscription(raw)
      : null,

    payments: paymentsRaw as SubscriptionPayment[],

    usage: usageRaw
      ? {
          maxCampaigns: Number(usageRaw.maxCampaigns ?? 0),
          maxUsers: Number(usageRaw.maxUsers ?? 0),
          monthlyApiQuota: Number(usageRaw.monthlyApiQuota ?? 0),
          usedApiRequests: Number(usageRaw.usedApiRequests ?? 0),
          remainingApiRequests: Number(usageRaw.remainingApiRequests ?? 0),
          usedCampaigns: Number(usageRaw.usedCampaigns ?? 0),
          usedUsers: Number(usageRaw.usedUsers ?? 0),
          remainingCampaigns: Number(usageRaw.remainingCampaigns ?? 0),
          remainingUsers: Number(usageRaw.remainingUsers ?? 0),
        }
      : null,
  };
}

/** Cancel the current subscription (at period end) */
export async function cancelSubscription(subscriptionId: string): Promise<Subscription> {
  const raw = await apiClient.post<Record<string, unknown>>(
    `/api/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, getAppToken,
  );
  return adaptSubscription(raw);
}

export async function getBillingUsage(): Promise<BillingUsage | null> {
  const raw = await apiClient.get<{ usage?: BillingUsage | null }>('/api/subscriptions/usage', getAppToken);
  return raw.usage ?? null;
}

export async function getBillingDetails(): Promise<BillingDetails> {
  return apiClient.get<BillingDetails>('/api/subscriptions/billing-details', getAppToken);
}

export async function updateBillingDetails(details: BillingDetails): Promise<BillingDetails> {
  return apiClient.patch<BillingDetails>('/api/subscriptions/billing-details', getAppToken, details);
}

export async function getPaymentMethods(): Promise<PaymentMethodsResponse> {
  return apiClient.get<PaymentMethodsResponse>('/api/subscriptions/payment-methods', getAppToken);
}

export async function openPaymentMethodPortal(): Promise<string> {
  const result = await apiClient.post<{ url: string }>('/api/subscriptions/payment-methods/portal', getAppToken);
  return result.url;
}

export async function setDefaultPaymentMethod(methodId: string): Promise<void> {
  await apiClient.patch(
    `/api/subscriptions/payment-methods/${encodeURIComponent(methodId)}/default`,
    getAppToken,
  );
}

export async function removePaymentMethod(methodId: string): Promise<void> {
  await apiClient.delete(
    `/api/subscriptions/payment-methods/${encodeURIComponent(methodId)}`,
    getAppToken,
  );
}

export async function getBillingInvoices(): Promise<BillingInvoice[]> {
  const result = await apiClient.get<{ invoices?: BillingInvoice[] }>('/api/subscriptions/invoices', getAppToken);
  return result.invoices ?? [];
}

export async function getBillingReceipt(paymentId: string): Promise<BillingInvoice> {
  return apiClient.get(
    `/api/subscriptions/invoices/${encodeURIComponent(paymentId)}/receipt`,
    getAppToken,
  );
}

export async function getBillingStatement(): Promise<{ filename: string; contentType: string; content: string }> {
  return apiClient.get('/api/subscriptions/invoices/statement.csv', getAppToken);
}
