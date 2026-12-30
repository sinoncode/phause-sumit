/*
 * Phause — Reports & Risk Scores API (Step 10).
 *
 * All 10 endpoints wired to the confirmed backend paths from the Postman collection.
 * API failures are propagated so screens can report them instead of showing demo records.
 *
 * Real endpoints (from Postman):
 *   10.1  POST   /api/reports/campaign/:campaignId/generate
 *   10.2  GET    /api/reports/:reportId
 *   10.3  GET    /api/reports
 *   10.4  GET    /api/reports/:reportId/export.csv (legacy server export)
 *   10.5  GET    /api/reports/:reportId/export.pdf (legacy server export)
 *   10.6  GET    /api/risk-scores
 *   10.7  GET    /api/risk-scores/trend
 *   10.8  GET    /api/risk-scores/by-department
 *   10.9  GET    /api/reports/template-effectiveness
 *   10.10 GET    /api/reports/training-correlation
 *
 * Auth: all routes use appToken (Bearer header).
 */

import { API_BASE_URL, ApiError, apiClient } from '../client';
import { getAppToken, useAuthStore } from '../../stores/auth.store';
import { listAdminOrganizations } from '../organisations/orgUsers.api';
import type {
  DepartmentRisk,
  EmployeeRiskScore,
  ReportDetail,
  ReportSummary,
  RiskTrendPoint,
  TemplateEffectiveness,
  TrainingCorrelationRow,
} from '../../pages/reports/reportsData';
import { listEmployees } from '../employees/employees.api';

// ---------------------------------------------------------------------------
// Shape adapters — normalise the backend response to our frontend types.
// The Postman collection shows the real field names; map them here.
// ---------------------------------------------------------------------------

function readNumber(
  sources: Record<string, unknown>[],
  keys: string[],
): number | null {
  for (const source of sources) {
    for (const key of keys) {
      const value = source[key];
      if (value === null || value === undefined || value === '') continue;

      const number = Number(value);
      if (Number.isFinite(number)) return number;
    }
  }

  return null;
}

function calculateRate(count: number | null, total: number | null): number | null {
  if (count === null || total === null || total <= 0) return null;
  return Number((Math.min(count, total) / total * 100).toFixed(2));
}

function normalizeRate(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Number(Math.min(100, Math.max(0, value)).toFixed(2));
}

function adaptReport(raw: Record<string, unknown>): ReportSummary {
  const metrics = (
    raw.metrics && typeof raw.metrics === 'object' && !Array.isArray(raw.metrics)
      ? raw.metrics
      : {}
  ) as Record<string, unknown>;
  const sources = [metrics, raw];
  const sent = readNumber(sources, [
    'sent',
    'sentCount',
    'sent_count',
    'totalSent',
    'total_sent',
    'delivered',
    'deliveredCount',
    'delivered_count',
    'totalDelivered',
    'total_delivered',
    'emailsSent',
    'emails_sent',
    'totalParticipants',
    'total_participants',
    'totalTargeted',
    'total_targeted',
  ]);
  const openRate =
    normalizeRate(readNumber(sources, [
      'openRate', 'open_rate', 'openPercentage', 'open_percentage',
      'openPercent', 'open_percent', 'openRatePercent', 'open_rate_percent',
    ])) ??
    calculateRate(
      readNumber(sources, [
        'opened',
        'opens',
        'openCount',
        'open_count',
        'openedCount',
        'opened_count',
        'emailOpened',
        'email_opened',
        'uniqueOpens',
        'unique_opens',
        'uniqueOpened',
        'unique_opened',
        'totalOpened',
        'total_opened',
        'totalOpens',
        'total_opens',
      ]),
      sent,
    );
  const clickRate =
    normalizeRate(readNumber(sources, [
      'clickRate', 'click_rate', 'clickPercentage', 'click_percentage',
      'clickPercent', 'click_percent', 'clickRatePercent', 'click_rate_percent',
    ])) ??
    calculateRate(
      readNumber(sources, [
        'clicked',
        'clicks',
        'clickCount',
        'click_count',
        'clickedCount',
        'clicked_count',
        'totalClicked',
        'total_clicked',
      ]),
      sent,
    ) ??
    0;
  const landingRate =
    normalizeRate(readNumber(sources, [
      'landingRate',
      'landing_rate',
      'submitRate',
      'submit_rate',
      'submissionRate',
      'submission_rate',
      'landingPercentage',
      'landing_percentage',
      'landingPercent',
      'landing_percent',
    ])) ??
    calculateRate(
      readNumber(sources, [
        'submitted',
        'submissions',
        'submitCount',
        'submit_count',
        'submittedCount',
        'submitted_count',
        'credentialSubmitted',
        'credential_submitted',
        'credentialsSubmitted',
        'credentials_submitted',
        'capturedCredentials',
        'captured_credentials',
        'totalSubmitted',
        'total_submitted',
        'landingViews',
        'landing_views',
        'landingViewCount',
        'landing_view_count',
        'totalLandingViews',
        'total_landing_views',
        'landingPageViews',
        'landing_page_views',
      ]),
      sent,
    );

  return {
    id:               String(raw.id ?? ''),
    campaignId:       String(raw.campaignId ?? raw.campaign_id ?? ''),
    campaignName:     String(raw.campaignName ?? raw.campaign_name ?? raw.name ?? raw.campaignId ?? ''),
    generatedAt:      String(raw.reportDate ?? raw.report_date ?? raw.createdAt ?? raw.created_at ?? ''),
    status:           'ready',
    totalTargeted:    readNumber([raw], ['totalParticipants', 'total_participants', 'totalTargeted', 'total_targeted']) ?? sent ?? 0,
    totalSent:        sent,
    totalOpened:      readNumber(sources, ['opened', 'opens', 'openCount', 'open_count', 'openedCount', 'opened_count', 'uniqueOpens', 'unique_opens', 'totalOpened', 'total_opened']),
    totalClicked:     readNumber(sources, ['clicked', 'clicks', 'clickCount', 'click_count', 'clickedCount', 'clicked_count', 'totalClicked', 'total_clicked']),
    totalSubmitted:   readNumber(sources, ['submitted', 'submissions', 'submitCount', 'submit_count', 'submittedCount', 'submitted_count', 'credentialSubmitted', 'credential_submitted', 'totalSubmitted', 'total_submitted']),
    openRate,
    clickRate,
    landingRate,
    aiInsightSnippet: String(raw.summaryText ?? raw.summary_text ?? raw.aiInsight ?? raw.ai_insight ?? raw.summary ?? ''),
  };
}

function adaptReportDetail(raw: Record<string, unknown>): ReportDetail {
  const summary = adaptReport(raw);
  const rawRecommendations = raw.recommendations ?? raw.recommendation;
  const recommendations = Array.isArray(rawRecommendations)
    ? rawRecommendations
        .map((item) => {
          if (typeof item === 'string') return item;
          if (!item || typeof item !== 'object') return '';
          const value = item as Record<string, unknown>;
          return String(value.text ?? value.description ?? value.recommendation ?? value.title ?? '');
        })
        .filter(Boolean)
    : typeof rawRecommendations === 'string' && rawRecommendations.trim()
      ? [rawRecommendations.trim()]
      : [];

  return {
    ...summary,
    aiInsightFull: String(raw.aiInsightFull ?? raw.ai_insight_full ?? raw.summaryText ?? raw.summary_text ?? raw.aiInsight ?? raw.ai_insight ?? summary.aiInsightSnippet),
    recommendations,
    exportCsvUrl: String(raw.exportCsvUrl ?? raw.export_csv_url ?? ''),
    exportPdfUrl: String(raw.exportPdfUrl ?? raw.export_pdf_url ?? ''),
  };
}

function adaptRiskScore(raw: Record<string, unknown>, employee?: Awaited<ReturnType<typeof listEmployees>>[number]): EmployeeRiskScore {
  const score = Number(raw.riskScore ?? raw.risk_score ?? raw.score ?? 0);
  const level = score >= 75 ? 'critical' : score >= 50 ? 'high' : score >= 25 ? 'medium' : 'low';
  return {
    employeeId:            String(raw.employeeId ?? raw.employee_id ?? raw.userId ?? raw.id ?? ''),
    name:                  String(raw.name ?? raw.employeeName ?? employee?.name ?? ''),
    email:                 String(raw.email ?? employee?.email ?? ''),
    department:            String(raw.department ?? employee?.department ?? ''),
    riskScore:             score,
    riskLevel:             (raw.riskLevel ?? raw.risk_level ?? level) as EmployeeRiskScore['riskLevel'],
    lastEventAt:           String(raw.lastEventAt ?? raw.last_event_at ?? raw.computedAt ?? raw.computed_at ?? ''),
    campaignsParticipated: Number(raw.campaignsParticipated ?? raw.campaigns_participated ?? (raw.campaignId ? 1 : 0)),
  };
}

// ---------------------------------------------------------------------------
// API functions
// ---------------------------------------------------------------------------

/** 10.1 — Generate report for a campaign. Returns the saved report record. */
export async function generateReport(campaignId: string): Promise<ReportSummary> {
  const raw = await apiClient.post<Record<string, unknown>>(
    `/api/reports/campaign/${encodeURIComponent(campaignId)}/generate`, getAppToken,
  );
  return adaptReport(raw);
}

/** 10.3 — List all reports for the org. */
export async function listReports(): Promise<ReportSummary[]> {
  const raw = await apiClient.get<unknown[]>('/api/reports', getAppToken);
  if (!Array.isArray(raw)) throw new Error('The reports API returned an invalid response.');
  return raw.map((r) => adaptReport(r as Record<string, unknown>));
}

/** 10.2 — Get a single report by ID. */
export async function getReport(reportId: string): Promise<ReportDetail> {
  const raw = await apiClient.get<Record<string, unknown>>(
    `/api/reports/${encodeURIComponent(reportId)}`, getAppToken,
  );
  return adaptReportDetail(raw);
}

/** 10.4 and 10.5 — Download the server-provided export for legacy consumers. */
export async function downloadReport(reportId: string, format: 'csv' | 'pdf'): Promise<void> {
  const token = getAppToken();
  if (!token) throw new ApiError(401, null, 'Sign in is required to export reports.');
  let { orgId, userRole } = useAuthStore.getState();
  if (userRole === 'admin' && !orgId) {
    const organizations = await listAdminOrganizations();
    orgId = organizations[0]?.id || null;
    if (!orgId) {
      throw new ApiError(
        400,
        null,
        'No organization is available. Create an organization before exporting reports.',
      );
    }
    useAuthStore.getState().setOrgId(orgId);
  }
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (orgId) headers['x-tenant-id'] = orgId;
  const response = await fetch(`${API_BASE_URL}/api/reports/${encodeURIComponent(reportId)}/export.${format}`, {
    headers,
  });
  if (!response.ok) {
    let body: unknown;
    try { body = await response.json(); } catch { body = await response.text(); }
    if (response.status === 401) {
      const message =
        body && typeof body === 'object' && 'message' in body
          ? body.message
          : undefined;
      if (message !== 'x-tenant-id is required for platform-admin module access') {
        useAuthStore.getState().clearAll();
      }
    }
    throw new ApiError(response.status, body, `GET report export → ${response.status}`);
  }
  const objectUrl = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `report-${reportId}.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

/** 10.6 — List all employee risk scores. */
export async function listRiskScores(): Promise<EmployeeRiskScore[]> {
  const [raw, employees] = await Promise.all([
    apiClient.get<unknown[]>('/api/risk-scores', getAppToken),
    listEmployees(),
  ]);
  if (!Array.isArray(raw)) throw new Error('The risk-scores API returned an invalid response.');
  const employeesById = new Map(employees.map((employee) => [employee.id, employee]));
  const campaignIdsByUser = new Map<string, Set<string>>();
  for (const value of raw) {
    const item = value as Record<string, unknown>;
    const userId = String(item.userId ?? item.user_id ?? '');
    const campaignId = String(item.campaignId ?? item.campaign_id ?? '');
    if (!userId || !campaignId) continue;
    const campaignIds = campaignIdsByUser.get(userId) ?? new Set<string>();
    campaignIds.add(campaignId);
    campaignIdsByUser.set(userId, campaignIds);
  }
  const latestByUser = new Map<string, Record<string, unknown>>();
  for (const value of raw) {
    const item = value as Record<string, unknown>;
    const userId = String(item.userId ?? item.user_id ?? '');
    if (userId && !latestByUser.has(userId)) latestByUser.set(userId, item);
  }
  return [...latestByUser.entries()].map(([userId, item]) => adaptRiskScore({
    ...item,
    campaignsParticipated: campaignIdsByUser.get(userId)?.size ?? 0,
  }, employeesById.get(userId)));
}

/** 10.7 — Risk score trend over time. */
export async function getRiskTrend(): Promise<RiskTrendPoint[]> {
  const raw = await apiClient.get<unknown[]>('/api/risk-scores/trend', getAppToken);
  if (!Array.isArray(raw)) throw new Error('The risk trend API returned an invalid response.');
  return raw.map((value) => {
    const item = value as Record<string, unknown>;
    return {
      month: String(item.campaignName ?? item.date ?? ''),
      avgRiskScore: Number(item.avgScore ?? 0),
    };
  });
}

export async function getRiskByDepartment(): Promise<DepartmentRisk[]> {
  const raw = await apiClient.get<unknown[]>('/api/risk-scores/by-department', getAppToken);
  if (!Array.isArray(raw)) throw new Error('The department risk API returned an invalid response.');
  return raw.map((value) => {
    const item = value as Record<string, unknown>;
    const score = Number(item.avgScore ?? 0);
    const sent = readNumber([item], [
      'sent',
      'sentCount',
      'sent_count',
      'totalSent',
      'total_sent',
      'delivered',
      'deliveredCount',
      'delivered_count',
      'totalDelivered',
      'total_delivered',
      'totalParticipants',
      'total_participants',
      'totalTargeted',
      'total_targeted',
    ]);
    return {
      department: String(item.department ?? ''),
      avgRiskScore: score,
      employeeCount: Number(item.employeeCount ?? 0),
      riskLevel: (score >= 75 ? 'critical' : score >= 50 ? 'high' : score >= 25 ? 'medium' : 'low') as DepartmentRisk['riskLevel'],
      openRate:
        normalizeRate(readNumber([item], [
          'openRate', 'open_rate', 'openPercentage', 'open_percentage',
          'openPercent', 'open_percent',
        ])) ??
        calculateRate(
          readNumber([item], [
            'opened',
            'opens',
            'openCount',
            'open_count',
            'openedCount',
            'opened_count',
            'uniqueOpens',
            'unique_opens',
            'totalOpened',
            'total_opened',
          ]),
          sent,
        ),
      clickRate:
        normalizeRate(readNumber([item], [
          'clickRate', 'click_rate', 'clickPercentage', 'click_percentage',
          'clickPercent', 'click_percent',
        ])) ??
        calculateRate(
          readNumber([item], [
            'clicked',
            'clicks',
            'clickCount',
            'click_count',
            'clickedCount',
            'clicked_count',
            'totalClicked',
            'total_clicked',
          ]),
          sent,
        ) ??
        0,
      landingRate:
        normalizeRate(readNumber([item], [
          'landingRate', 'landing_rate', 'submitRate', 'submit_rate',
          'submissionRate', 'submission_rate',
          'landingPercentage', 'landing_percentage',
        ])) ??
        calculateRate(
          readNumber([item], [
            'submitted',
            'submissions',
            'submitCount',
            'submit_count',
            'submittedCount',
            'submitted_count',
            'credentialSubmitted',
            'credential_submitted',
            'credentialsSubmitted',
            'credentials_submitted',
            'totalSubmitted',
            'total_submitted',
            'landingViews',
            'landing_views',
            'totalLandingViews',
            'total_landing_views',
          ]),
          sent,
        ),
    };
  });
}

/** 10.9 — Template effectiveness. */
export async function getTemplateEffectiveness(): Promise<TemplateEffectiveness[]> {
  const raw = await apiClient.get<unknown[]>('/api/reports/template-effectiveness', getAppToken);
  if (!Array.isArray(raw)) throw new Error('The template effectiveness API returned an invalid response.');
  return raw.map((value) => {
    const item = value as Record<string, unknown>;
    const sent = readNumber([item], [
      'sent',
      'sentCount',
      'sent_count',
      'totalSent',
      'total_sent',
      'delivered',
      'deliveredCount',
      'delivered_count',
      'totalDelivered',
      'total_delivered',
    ]);
    const avgOpenRate =
      normalizeRate(readNumber([item], [
        'openRate', 'open_rate', 'openPercentage', 'open_percentage',
        'avgOpenRate', 'avg_open_rate',
      ])) ??
      calculateRate(
        readNumber([item], [
          'opened',
          'opens',
          'openCount',
          'open_count',
          'openedCount',
          'opened_count',
          'totalOpened',
          'total_opened',
        ]),
        sent,
      );
    const avgClickRate =
      normalizeRate(readNumber([item], [
        'clickRate', 'click_rate', 'clickPercentage', 'click_percentage',
        'avgClickRate', 'avg_click_rate',
      ])) ??
      calculateRate(
        readNumber([item], [
          'clicked',
          'clicks',
          'clickCount',
          'click_count',
          'clickedCount',
          'clicked_count',
          'totalClicked',
          'total_clicked',
        ]),
        sent,
      ) ??
      0;
    const avgLandingRate =
      normalizeRate(readNumber([item], [
        'landingRate', 'landing_rate', 'submitRate', 'submit_rate',
        'submissionRate', 'submission_rate',
        'avgLandingRate', 'avg_landing_rate',
      ])) ??
      calculateRate(
        readNumber([item], [
          'submitted',
          'submissions',
          'submitCount',
          'submit_count',
          'submittedCount',
          'submitted_count',
          'totalSubmitted',
          'total_submitted',
          'landingViews',
          'landing_views',
          'totalLandingViews',
          'total_landing_views',
        ]),
        sent,
      ) ??
      0;
    return {
      templateId:     String(item.templateId ?? ''),
      templateName:   String(item.templateName ?? ''),
      lureType:       String(item.lureType ?? ''),
      category:       String(item.category ?? ''),
      timesUsed:      Number(item.campaignCount ?? 0),
      avgOpenRate,
      avgClickRate,
      avgLandingRate,
    };
  });
}

/** 10.10 — Training correlation. */
export async function getTrainingCorrelation(): Promise<TrainingCorrelationRow[]> {
  const item = await apiClient.get<Record<string, unknown>>('/api/reports/training-correlation', getAppToken);
  const before = Number(item.beforeTrainingClickRate ?? 0);
  const after = Number(item.afterTrainingClickRate ?? 0);
  return [{
    department: 'Organization',
    preTrainingClickRate: before,
    postTrainingClickRate: after,
    improvement: Number(item.improvement ?? before - after),
  }];
}
