/*
 * Phause — Reports & Risk Scores (route "reports").
 *
 * Covers all 10 sub-items in Step 10:
 * 10.1 Generate AI report
 * 10.2 View report detail
 * 10.3 List all reports
 * 10.4 Export CSV
 * 10.5 Export PDF
 * 10.6 Employee risk scores
 * 10.7 Risk score trend
 * 10.8 Department vulnerability
 * 10.9 Template effectiveness
 * 10.10 Training correlation
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { PageHead } from '../../components/shell/PageHead';
import { ApexChart } from '../../components/charts/ApexChart';
import { useCampaignStore } from '../../stores/campaign.store';
import type { Campaign } from '../../features/campaigns/types';

import {
  type DepartmentRisk,
  type EmployeeRiskScore,
  type ReportSummary,
  type RiskLevel,
  type RiskTrendPoint,
  type TemplateEffectiveness,
  type TrainingCorrelationRow,
} from './reportsData';

import {
  generateReport,
  getRiskByDepartment,
  getReport,
  getRiskTrend,
  getTemplateEffectiveness,
  getTrainingCorrelation,
  listReports,
  listRiskScores,
} from '../../api/reports/reports.api';
import { exportReportFile } from './reportExport';

import { ApiError } from '../../api/client';
import { useApiErrorHandler } from '../../hooks/useApiErrorHandler';
import { useToastFeedback } from '../../hooks/useToastFeedback';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PAGE_SIZE = 10;

const cv = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// ---------------------------------------------------------------------------
// Shared icons
// ---------------------------------------------------------------------------

const ICON_CLOSE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 6l-12 12" />
    <path d="M6 6l12 12" />
  </svg>
);

const ICON_CHEV_L = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 6l-6 6l6 6" />
  </svg>
);

const ICON_CHEV_R = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 6l6 6l-6 6" />
  </svg>
);

const ICON_DOWNLOAD = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    <path d="M7 11l5 5l5-5" />
    <path d="M12 4v12" />
  </svg>
);

const ICON_PLUS = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </svg>
);

const ICON_EYE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 12a2 2 0 1 0 4 0a2 2 0 0 0-4 0" />
    <path d="M21 12c-2.4 4-5.4 6-9 6c-3.6 0-6.6-2-9-6c2.4-4 5.4-6 9-6c3.6 0 6.6 2 9 6" />
  </svg>
);

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const fmt = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

const fmtRate = (value: number | null | undefined): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const normalized = Math.min(100, Math.max(0, value));
  return `${Number(normalized.toFixed(1))}%`;
};

function getResponseMessage(value: unknown): string | null {
  if (typeof value === 'string') {
    const message = value.trim();

    if (!message) return null;

    try {
      return getResponseMessage(JSON.parse(message));
    } catch {
      return /^(GET|POST|PUT|PATCH|DELETE)\s+\/.*(?:→|->)\s*\d+$/i.test(message)
        ? null
        : message;
    }
  }

  if (Array.isArray(value)) {
    const messages = value
      .map(getResponseMessage)
      .filter((message): message is string => message !== null);

    return messages.length ? messages.join('. ') : null;
  }

  if (value && typeof value === 'object') {
    const response = value as Record<string, unknown>;

    for (const key of ['message', 'errors', 'data', 'error']) {
      const message = getResponseMessage(response[key]);
      if (message) return message;
    }
  }

  return null;
}

function getReportErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return getResponseMessage(error.body) ?? fallback;
  }

  if (error instanceof Error) {
    return getResponseMessage(error.message) ?? fallback;
  }

  return fallback;
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

function Pagination({
  page,
  pageCount,
  total,
  start,
  size,
  onPage,
}: {
  page: number;
  pageCount: number;
  total: number;
  start: number;
  size: number;
  onPage: (page: number) => void;
}) {
  return (
    <div
      className="ax-card__footer ax-cluster"
      style={{ justifyContent: 'space-between' }}
    >
      <span
        style={{
          fontSize: 'var(--ax-text-sm)',
          color: 'var(--ax-text-muted)',
        }}
      >
        {total === 0
          ? 'Showing 0 of 0'
          : `Showing ${start + 1}–${Math.min(start + size, total)} of ${total}`}
      </span>

      <div className="ax-cluster" style={{ gap: 'var(--ax-space-2)' }}>
        <button
          type="button"
          className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
          aria-label="Previous page"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
        >
          {ICON_CHEV_L}
        </button>

        <span
          className="ax-num"
          style={{
            fontSize: 'var(--ax-text-sm)',
            color: 'var(--ax-text-strong)',
            minWidth: 64,
            textAlign: 'center',
          }}
        >
          Page {page} of {pageCount}
        </span>

        <button
          type="button"
          className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
          aria-label="Next page"
          onClick={() => onPage(page + 1)}
          disabled={page >= pageCount}
        >
          {ICON_CHEV_R}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Risk level badge
// ---------------------------------------------------------------------------

const RISK_BADGE: Record<RiskLevel, string> = {
  critical: 'ax-badge--danger',
  high: 'ax-badge--warning',
  medium: 'ax-badge--accent',
  low: 'ax-badge--success',
};

function RiskBadge({ level }: { level: RiskLevel }) {
  return (
    <span className={`ax-badge ax-badge--soft ax-badge--pill ${RISK_BADGE[level]}`}>
      <span className="ax-badge__dot" />
      {level[0].toUpperCase() + level.slice(1)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Report status badge
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: ReportSummary['status'] }) {
  const cls =
    status === 'ready'
      ? 'ax-badge--success'
      : status === 'generating'
        ? 'ax-badge--warning'
        : 'ax-badge--danger';

  return (
    <span className={`ax-badge ax-badge--soft ax-badge--pill ${cls}`}>
      <span className="ax-badge__dot" />
      {status[0].toUpperCase() + status.slice(1)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Progress bar
// ---------------------------------------------------------------------------

type ProgressTone = 'accent' | 'amber' | 'violet' | 'danger' | 'success';

function MetricProgress({
  value,
  tone = 'accent',
  showValue = true,
}: {
  value: number | null | undefined;
  tone?: ProgressTone;
  showValue?: boolean;
}) {
  const safeValue =
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(100, Math.max(0, value))
      : 0;

  return (
    <div className="rpt-metric-progress">
      <div
        className={`rpt-progress-track rpt-progress-track--${tone}`}
        role="progressbar"
        aria-label={`${safeValue}%`}
        aria-valuenow={safeValue}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`rpt-progress-fill rpt-progress-fill--${tone}`}
          style={{ width: `${safeValue}%` }}
        />
      </div>

      {showValue && (
        <span className="rpt-progress-value ax-num">
          {fmtRate(value)}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Skeleton components
// ---------------------------------------------------------------------------

function SkeletonLine({
  width = '100%',
  height = 12,
}: {
  width?: string;
  height?: number;
}) {
  return (
    <div
      className="rpt-skeleton-line"
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

function SkeletonTable({
  columns,
  rows = 4,
}: {
  columns: number;
  rows?: number;
}) {
  return (
    <div className="ax-table-wrap rpt-skeleton-table-wrap">
      <table className="ax-table">
        <thead>
          <tr>
            {Array.from({ length: columns }).map((_, index) => (
              <th className="ax-table__th" key={index}>
                <SkeletonLine width="65%" height={10} />
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {Array.from({ length: rows }).map((_, row) => (
            <tr className="ax-table__row" key={row}>
              {Array.from({ length: columns }).map((_, col) => (
                <td className="ax-table__td" key={col}>
                  <SkeletonLine
                    width={
                      col === 0
                        ? '75%'
                        : col === columns - 1
                          ? '55%'
                          : '65%'
                    }
                    height={col === 0 ? 13 : 11}
                  />

                  {col === 0 && (
                    <div style={{ marginTop: 8 }}>
                      <SkeletonLine width="45%" height={8} />
                    </div>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SkeletonCardHeading({
  eyebrowWidth = '55px',
  titleWidth = '190px',
  subtitleWidth = '250px',
}: {
  eyebrowWidth?: string;
  titleWidth?: string;
  subtitleWidth?: string;
}) {
  return (
    <div className="ax-card__header">
      <div className="ax-card__titles" style={{ width: '100%' }}>
        <SkeletonLine width={eyebrowWidth} height={9} />

        <div style={{ marginTop: 12 }}>
          <SkeletonLine width={titleWidth} height={20} />
        </div>

        <div style={{ marginTop: 9 }}>
          <SkeletonLine width={subtitleWidth} height={10} />
        </div>
      </div>
    </div>
  );
}

function ReportsSkeleton() {
  return (
    <div
      className="ax-dash-grid rpt-skeleton-page"
      aria-label="Loading reports"
      aria-busy="true"
    >
      {/* Campaign reports */}
      <section className="ax-card ax-col--12">
        <SkeletonCardHeading
          eyebrowWidth="115px"
          titleWidth="190px"
          subtitleWidth="260px"
        />

        <SkeletonTable columns={8} rows={5} />

        <div className="ax-card__footer rpt-skeleton-footer">
          <SkeletonLine width="120px" height={10} />
          <SkeletonLine width="100px" height={30} />
        </div>
      </section>

      {/* Risk trend chart */}
      <section className="ax-card ax-card--chart ax-col--8">
        <SkeletonCardHeading
          eyebrowWidth="50px"
          titleWidth="180px"
          subtitleWidth="230px"
        />

        <div className="ax-card__body rpt-chart-skeleton">
          <div className="rpt-chart-grid">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} />
            ))}
          </div>

          <div className="rpt-chart-line">
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
      </section>

      {/* Risk summary */}
      <section className="ax-card ax-col--4">
        <SkeletonCardHeading
          eyebrowWidth="90px"
          titleWidth="125px"
          subtitleWidth="100px"
        />

        <div className="ax-card__body rpt-kpi-skeletons">
          {Array.from({ length: 4 }).map((_, index) => (
            <div className="rpt-kpi-skeleton" key={index}>
              <SkeletonLine width="110px" height={10} />
              <SkeletonLine width="45px" height={22} />
            </div>
          ))}
        </div>
      </section>

      {/* Department vulnerability */}
      <section className="ax-card ax-col--12">
        <SkeletonCardHeading
          titleWidth="245px"
          subtitleWidth="220px"
        />
        <SkeletonTable columns={7} rows={4} />
      </section>

      {/* Employee risk scores */}
      <section className="ax-card ax-col--12">
        <SkeletonCardHeading
          titleWidth="190px"
          subtitleWidth="150px"
        />
        <SkeletonTable columns={6} rows={5} />
      </section>

      {/* Template effectiveness */}
      <section className="ax-card ax-col--12">
        <SkeletonCardHeading
          titleWidth="205px"
          subtitleWidth="280px"
        />
        <SkeletonTable columns={7} rows={4} />
      </section>

      {/* Training correlation */}
      <section className="ax-card ax-col--12">
        <SkeletonCardHeading
          titleWidth="190px"
          subtitleWidth="320px"
        />
        <SkeletonTable columns={4} rows={4} />
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 10.2 — Report detail modal
// ---------------------------------------------------------------------------

function ReportModal({
  report,
  onClose,
  onError,
}: {
  report: ReportSummary;
  onClose: () => void;
  onError: (error: unknown) => void;
}) {
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

  const handleExport = async (format: 'csv' | 'pdf') => {
    if (exporting) return;
    setExporting(format);
    try {
      const fullReport = await getReport(report.id);
      await exportReportFile(fullReport, format);
    } catch (error) {
      onError(error);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="rpt-modal-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rpt-modal-title"
        className="rpt-modal"
      >
        <div className="ax-card__header">
          <div className="ax-card__titles">
            <span className="ax-card__eyebrow">{report.id}</span>
            <h2 className="ax-card__title" id="rpt-modal-title">
              {report.campaignName}
            </h2>
          </div>

          <button
            type="button"
            className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
            aria-label="Close"
            onClick={onClose}
          >
            {ICON_CLOSE}
          </button>
        </div>

        <div
          className="ax-card__body"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--ax-space-4)',
          }}
        >
          <div className="rpt-modal-stats">
            {[
              [
                'Open rate',
                fmtRate(report.openRate),
              ],
              ['Click rate', fmtRate(report.clickRate)],
              [
                'Landing rate',
                fmtRate(report.landingRate),
              ],
            ].map(([label, value]) => (
              <div className="rpt-modal-stat" key={label}>
                <div className="ax-num rpt-modal-stat__value">{value}</div>
                <div className="rpt-modal-stat__label">{label}</div>
              </div>
            ))}
          </div>

          <div>
            <p className="rpt-modal-eyebrow">AI Insight</p>
            <p className="rpt-modal-insight">{report.aiInsightSnippet}</p>
          </div>

          <dl className="rpt-modal-details">
            {[
              ['Campaign', report.campaignId],
              ['Targeted', String(report.totalTargeted)],
              ['Generated', fmt(report.generatedAt)],
              ['Status', report.status],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div
          className="ax-card__footer ax-cluster"
          style={{
            justifyContent: 'flex-end',
            gap: 'var(--ax-space-3)',
          }}
        >
          <button
            type="button"
            className="ax-btn ax-btn--secondary"
            onClick={() => void handleExport('csv')}
            aria-label={`Export ${report.id} as CSV`}
            disabled={exporting !== null}
            aria-busy={exporting === 'csv'}
          >
            {ICON_DOWNLOAD}
            <span className="ax-btn__label">{exporting === 'csv' ? 'Preparing…' : 'CSV'}</span>
          </button>

          <button
            type="button"
            className="ax-btn ax-btn--secondary"
            onClick={() => void handleExport('pdf')}
            aria-label={`Export ${report.id} as PDF`}
            disabled={exporting !== null}
            aria-busy={exporting === 'pdf'}
          >
            {ICON_DOWNLOAD}
            <span className="ax-btn__label">{exporting === 'pdf' ? 'Preparing…' : 'PDF'}</span>
          </button>

          <button
            type="button"
            className="ax-btn ax-btn--primary"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 10.1 — Generate report modal
// ---------------------------------------------------------------------------

function GenerateModal({
  campaigns,
  onClose,
  onGenerate,
  onError,
}: {
  campaigns: Campaign[];
  onClose: () => void;
  onGenerate: (campaignId: string) => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const eligibleCampaigns = campaigns.filter(
    (campaign) =>
      campaign.status === 'completed' || campaign.status === 'running',
  );

  const [campaignId, setCampaignId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!campaignId && eligibleCampaigns.length) {
      setCampaignId(eligibleCampaigns[0].id);
    }
  }, [campaignId, eligibleCampaigns]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!campaignId || busy) return;

    setBusy(true);

    try {
      await onGenerate(campaignId);
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="rpt-modal-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gen-modal-title"
        className="rpt-modal rpt-modal--generate"
      >
        <div className="ax-card__header">
          <div className="ax-card__titles">
            <h2 className="ax-card__title" id="gen-modal-title">
              Generate AI report
            </h2>
          </div>

          <button
            type="button"
            className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
            aria-label="Close"
            onClick={onClose}
          >
            {ICON_CLOSE}
          </button>
        </div>

        <form onSubmit={submit}>
          <div
            className="ax-card__body"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--ax-space-4)',
            }}
          >
            <div className="ax-field">
              <label className="ax-field__label" htmlFor="gen-campaign">
                Campaign
              </label>

              <select
                id="gen-campaign"
                className="ax-select"
                value={campaignId}
                onChange={(event) => setCampaignId(event.target.value)}
                disabled={!eligibleCampaigns.length || busy}
                required
              >
                {eligibleCampaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </select>

              <p className="ax-field__hint">
                {eligibleCampaigns.length
                  ? 'Only completed or running campaigns can generate a report.'
                  : 'No completed or running campaigns are available.'}
              </p>
            </div>
          </div>

          <div
            className="ax-card__footer ax-cluster"
            style={{
              justifyContent: 'flex-end',
              gap: 'var(--ax-space-3)',
            }}
          >
            <button
              type="button"
              className="ax-btn ax-btn--secondary"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="ax-btn ax-btn--primary"
              disabled={busy || !campaignId}
            >
              <span className="ax-btn__label">
                {busy ? 'Generating…' : 'Generate report'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Reports page
// ---------------------------------------------------------------------------

export function Reports() {
  const { campaigns, load: loadCampaigns } = useCampaignStore();

  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [riskScores, setRiskScores] = useState<EmployeeRiskScore[]>([]);
  const [riskTrend, setRiskTrend] = useState<RiskTrendPoint[]>([]);
  const [deptRisks, setDeptRisks] = useState<DepartmentRisk[]>([]);
  const [templateEff, setTemplateEff] = useState<TemplateEffectiveness[]>([]);
  const [trainingCorr, setTrainingCorr] = useState<TrainingCorrelationRow[]>([]);

  const [loading, setLoading] = useState(true);

  const [, setErrorToast] = useToastFeedback('', 'error');

  const toastTimer = useRef<number | null>(null);
  const handleApiError = useApiErrorHandler();

  const [viewReport, setViewReport] = useState<ReportSummary | null>(null);
  const [showGenerate, setShowGenerate] = useState(false);

  const [rptPage, setRptPage] = useState(1);
  const [riskPage, setRiskPage] = useState(1);

  // -------------------------------------------------------------------------
  // Toast handling
  // -------------------------------------------------------------------------

  const showErrorToast = (message: string) => {
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current);
    }

    setErrorToast(message);

    toastTimer.current = window.setTimeout(() => {
      setErrorToast('');
      toastTimer.current = null;
    }, 40000);
  };

  const handleReportError = (
    error: unknown,
    fallback = 'Unable to complete the report request.',
  ) => {
    if (error instanceof ApiError && error.status === 401) {
      handleApiError(error, fallback);
      return;
    }

    showErrorToast(getReportErrorMessage(error, fallback));
  };

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
      }
    };
  }, []);

  // -------------------------------------------------------------------------
  // Load campaigns
  // -------------------------------------------------------------------------

  useEffect(() => {
    if (!campaigns.length) {
      void loadCampaigns();
    }
  }, [campaigns.length, loadCampaigns]);

  // -------------------------------------------------------------------------
  // Load report data
  // -------------------------------------------------------------------------

  useEffect(() => {
    let active = true;

    setLoading(true);

    Promise.allSettled([
      listReports(),
      listRiskScores(),
      getRiskTrend(),
      getRiskByDepartment(),
      getTemplateEffectiveness(),
      getTrainingCorrelation(),
    ])
      .then((results) => {
        if (!active) return;

        const [reportResult, riskResult, trendResult, departmentResult, templateResult, trainingResult] =
          results;

        // Redirect on 401.
        for (const result of results) {
          if (
            result.status === 'rejected' &&
            result.reason instanceof ApiError &&
            result.reason.status === 401
          ) {
            handleApiError(result.reason);
            return;
          }
        }

        if (reportResult.status === 'fulfilled') {
          setReports(reportResult.value);
        }

        if (riskResult.status === 'fulfilled') {
          setRiskScores(riskResult.value);
        }

        if (trendResult.status === 'fulfilled') {
          setRiskTrend(trendResult.value);
        }

        if (departmentResult.status === 'fulfilled') {
          setDeptRisks(departmentResult.value);
        }

        if (templateResult.status === 'fulfilled') {
          setTemplateEff(templateResult.value);
        }

        if (trainingResult.status === 'fulfilled') {
          setTrainingCorr(trainingResult.value);
        }

        const errors = results.flatMap((result) =>
          result.status === 'rejected'
            ? [
                getReportErrorMessage(
                  result.reason,
                  'A report request failed.',
                ),
              ]
            : [],
        );

        if (errors.length) {
          showErrorToast(errors.join(' '));
        }
      })
      .catch((error: unknown) => {
        if (active) {
          handleReportError(error, 'Unable to load reports.');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };

    // The report data is intentionally loaded once when this page mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -------------------------------------------------------------------------
  // 10.3 — Paginated reports list
  // -------------------------------------------------------------------------

  const rptTotal = reports.length;
  const rptPageCount = Math.max(1, Math.ceil(rptTotal / PAGE_SIZE));
  const rptStart = (rptPage - 1) * PAGE_SIZE;

  const rptRows = useMemo(
    () => reports.slice(rptStart, rptStart + PAGE_SIZE),
    [reports, rptStart],
  );

  // -------------------------------------------------------------------------
  // 10.6 — Paginated risk scores
  // -------------------------------------------------------------------------

  const riskTotal = riskScores.length;
  const riskPageCount = Math.max(1, Math.ceil(riskTotal / PAGE_SIZE));
  const riskStart = (riskPage - 1) * PAGE_SIZE;

  const riskRows = useMemo(
    () => riskScores.slice(riskStart, riskStart + PAGE_SIZE),
    [riskScores, riskStart],
  );

  // -------------------------------------------------------------------------
  // 10.1 — Generate report
  // -------------------------------------------------------------------------

  const handleGenerate = async (campaignId: string) => {
    const newReport = await generateReport(campaignId);

    setReports((previous) => [newReport, ...previous]);
    setRptPage(1);
    setShowGenerate(false);
    setViewReport(newReport);
  };

  // -------------------------------------------------------------------------
  // Summary calculations
  // -------------------------------------------------------------------------

  const averageRisk = riskScores.length
    ? Math.round(
        riskScores.reduce(
          (total, score) => total + score.riskScore,
          0,
        ) / riskScores.length,
      )
    : null;

  const criticalEmployees = riskScores.filter(
    (employee) => employee.riskLevel === 'critical',
  ).length;

  const highRiskEmployees = riskScores.filter(
    (employee) => employee.riskLevel === 'high',
  ).length;

  const readyReports = reports.filter(
    (report) => report.status === 'ready',
  ).length;

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <>

    <style>
      {
        `
        /* =========================================================
   REPORTS — Skeleton Loading
========================================================= */

.rpt-skeleton-page {
  gap: var(--ax-space-5);
  animation: rpt-fade-in 0.35s ease both;
}

.rpt-skeleton-page > .ax-card {
  min-width: 0;
  overflow: hidden;
}

.rpt-skeleton-line {
  display: block;
  max-width: 100%;
  flex-shrink: 0;
  border-radius: 999px;

  background: linear-gradient(
    100deg,
    var(--ax-surface-subtle) 20%,
    var(--ax-border) 45%,
    var(--ax-surface-subtle) 70%
  );

  background-size: 220% 100%;
  animation: rpt-shimmer 1.5s ease-in-out infinite;
}

.rpt-skeleton-table-wrap {
  overflow: hidden;
}

.rpt-skeleton-table-wrap .ax-table {
  min-width: 600px;
}

.rpt-skeleton-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ax-space-3);
}

@keyframes rpt-shimmer {
  0% {
    background-position: 100% 0;
  }

  100% {
    background-position: -120% 0;
  }
}

/* =========================================================
   REPORTS — Chart Skeleton
========================================================= */

.rpt-chart-skeleton {
  position: relative;
  height: 260px;
  overflow: hidden;
  margin-top: 8px;
}

.rpt-chart-grid {
  position: absolute;
  inset: 10px 0 24px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.rpt-chart-grid div {
  width: 100%;
  border-top: 1px dashed var(--ax-border);
}

.rpt-chart-line {
  position: absolute;
  inset: 20px 8px 24px;
  display: flex;
  align-items: flex-end;
  justify-content: space-around;
  gap: 12px;
}

.rpt-chart-line span {
  width: 9%;
  min-width: 14px;
  border-radius: 8px 8px 3px 3px;

  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--ax-accent) 65%, transparent),
    color-mix(in srgb, var(--ax-accent) 15%, transparent)
  );

  animation: rpt-chart-pulse 1.5s ease-in-out infinite alternate;
}

.rpt-chart-line span:nth-child(1) {
  height: 35%;
}

.rpt-chart-line span:nth-child(2) {
  height: 55%;
}

.rpt-chart-line span:nth-child(3) {
  height: 45%;
}

.rpt-chart-line span:nth-child(4) {
  height: 75%;
}

.rpt-chart-line span:nth-child(5) {
  height: 62%;
}

.rpt-chart-line span:nth-child(6) {
  height: 88%;
}

@keyframes rpt-chart-pulse {
  from {
    opacity: 0.4;
    transform: scaleY(0.96);
  }

  to {
    opacity: 0.9;
    transform: scaleY(1);
  }
}

/* =========================================================
   REPORTS — KPI Skeleton
========================================================= */

.rpt-kpi-skeletons {
  display: flex;
  flex-direction: column;
  gap: var(--ax-space-3);
}

.rpt-kpi-skeleton {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ax-space-3);

  padding: var(--ax-space-3);

  border: 1px solid var(--ax-border);
  border-radius: var(--ax-radius-md);
  background: var(--ax-surface-subtle);
}

.rpt-kpi-skeleton span:last-child {
  border-radius: 6px;
}

/* =========================================================
   REPORTS — Progress Bars
========================================================= */

.rpt-progress-cell {
  min-width: 145px;
}

.rpt-metric-progress {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 110px;
}

.rpt-progress-track {
  position: relative;
  flex: 1;
  min-width: 45px;
  height: 9px;
  overflow: hidden;

  border-radius: 999px;

  background: var(--ax-surface-subtle);
  border: 1px solid var(--ax-border);

  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.06);
}

.rpt-progress-fill {
  position: relative;
  height: 100%;
  min-width: 0;
  border-radius: inherit;

  transition:
    width 0.8s cubic-bezier(0.22, 1, 0.36, 1);

  animation: rpt-progress-enter 0.9s ease both;
}

.rpt-progress-fill::after {
  content: "";
  position: absolute;
  inset: 0;

  background: linear-gradient(
    100deg,
    transparent 20%,
    rgba(255, 255, 255, 0.42) 50%,
    transparent 80%
  );

  transform: translateX(-100%);
  animation: rpt-progress-shine 2.5s ease-in-out infinite;
}

/* Accent */

.rpt-progress-fill--accent {
  background: linear-gradient(
    90deg,
    var(--ax-accent),
    color-mix(in srgb, var(--ax-accent) 65%, white)
  );
}

/* Amber */

.rpt-progress-fill--amber {
  background: linear-gradient(
    90deg,
    var(--ax-viz-amber),
    color-mix(in srgb, var(--ax-viz-amber) 65%, white)
  );
}

/* Violet */

.rpt-progress-fill--violet {
  background: linear-gradient(
    90deg,
    var(--ax-viz-violet),
    color-mix(in srgb, var(--ax-viz-violet) 65%, white)
  );
}

/* Danger */

.rpt-progress-fill--danger {
  background: linear-gradient(
    90deg,
    var(--ax-danger),
    color-mix(in srgb, var(--ax-danger) 65%, white)
  );
}

/* Success */

.rpt-progress-fill--success {
  background: linear-gradient(
    90deg,
    var(--ax-success),
    color-mix(in srgb, var(--ax-success) 65%, white)
  );
}

.rpt-progress-value {
  min-width: 38px;
  text-align: right;

  font-size: var(--ax-text-xs);
  font-weight: var(--ax-weight-semibold);
  color: var(--ax-text-muted);
  font-variant-numeric: tabular-nums;
}

@keyframes rpt-progress-enter {
  from {
    opacity: 0.4;
  }

  to {
    opacity: 1;
  }
}

@keyframes rpt-progress-shine {
  0% {
    transform: translateX(-100%);
  }

  60%,
  100% {
    transform: translateX(100%);
  }
}

/* =========================================================
   REPORTS — Modal
========================================================= */

.rpt-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;

  display: flex;
  align-items: center;
  justify-content: center;

  padding: var(--ax-space-4);

  background: rgba(15, 18, 25, 0.55);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);

  animation: rpt-fade-in 0.2s ease both;
}

.rpt-modal {
  width: 100%;
  max-width: 560px;
  max-height: 90vh;
  overflow-y: auto;

  background: var(--ax-surface);
  border: 1px solid var(--ax-border);
  border-radius: var(--ax-radius-lg);

  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.3);

  animation: rpt-modal-enter 0.25s ease both;
}

.rpt-modal--generate {
  max-width: 440px;
}

.rpt-modal-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ax-space-3);
}

.rpt-modal-stat {
  padding: var(--ax-space-3);
  text-align: center;

  background: var(--ax-surface-subtle);
  border: 1px solid var(--ax-border);
  border-radius: var(--ax-radius-md);
}

.rpt-modal-stat__value {
  font-size: var(--ax-text-xl);
  font-weight: var(--ax-weight-semibold);
  color: var(--ax-text-strong);
}

.rpt-modal-stat__label {
  margin-top: var(--ax-space-1);
  font-size: var(--ax-text-xs);
  color: var(--ax-text-muted);
}

.rpt-modal-eyebrow {
  margin: 0 0 var(--ax-space-2);
  font-size: var(--ax-text-xs);
  color: var(--ax-text-subtle);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.rpt-modal-insight {
  margin: 0;
  font-size: var(--ax-text-sm);
  color: var(--ax-text);
  line-height: 1.7;
}

.rpt-modal-details {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ax-space-3);
  margin: 0;
}

.rpt-modal-details dt {
  margin-bottom: 4px;
  font-size: var(--ax-text-xs);
  color: var(--ax-text-subtle);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.rpt-modal-details dd {
  margin: 0;
  color: var(--ax-text-strong);
  font-size: var(--ax-text-sm);
  overflow-wrap: anywhere;
}

@keyframes rpt-fade-in {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@keyframes rpt-modal-enter {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.985);
  }

  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

/* =========================================================
   REPORTS — Empty States
========================================================= */

.rpt-empty-cell {
  padding: 28px 16px !important;
  text-align: center;
  color: var(--ax-text-muted);
  font-size: var(--ax-text-sm);
}

.rpt-no-chart-data {
  min-height: 240px;
  display: grid;
  place-items: center;
  color: var(--ax-text-muted);
  font-size: var(--ax-text-sm);
  text-align: center;
}

/* =========================================================
   REPORTS — Responsive
========================================================= */

@media (max-width: 900px) {
  .rpt-progress-cell {
    min-width: 135px;
  }
}

@media (max-width: 640px) {
  .rpt-skeleton-page {
    gap: var(--ax-space-3);
  }

  .rpt-modal-overlay {
    align-items: flex-end;
    padding: 10px;
  }

  .rpt-modal {
    max-height: 88vh;
    border-radius: var(--ax-radius-lg);
  }

  .rpt-modal-stats {
    gap: 7px;
  }

  .rpt-modal-stat {
    padding: 10px 6px;
  }

  .rpt-modal-stat__value {
    font-size: var(--ax-text-lg);
  }

  .rpt-modal-details {
    grid-template-columns: 1fr 1fr;
  }

  .rpt-progress-cell {
    min-width: 140px;
  }

  .rpt-metric-progress {
    min-width: 110px;
  }
}

/* =========================================================
   REPORTS — Accessibility
========================================================= */

@media (prefers-reduced-motion: reduce) {
  .rpt-skeleton-line,
  .rpt-chart-line span,
  .rpt-progress-fill,
  .rpt-progress-fill::after,
  .rpt-modal-overlay,
  .rpt-modal {
    animation: none !important;
    transition: none !important;
  }
}
        `
      }
    </style>
      <PageHead
        title="Reports & Risk Scores"
        subtitle="AI-generated campaign reports, employee risk scores, and engagement analytics."
        actions={
          <button
            type="button"
            className="ax-btn ax-btn--primary"
            onClick={() => setShowGenerate(true)}
          >
            {ICON_PLUS}
            <span className="ax-btn__label">Generate Report</span>
          </button>
        }
      />

      {loading ? (
        <ReportsSkeleton />
      ) : (
        <div className="ax-dash-grid rpt-content">
          {/* ── 10.3 — Campaign reports ─────────────────────────────────── */}

          <section
            className="ax-card ax-col--12"
            role="region"
            aria-label="Campaign reports"
          >
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <span className="ax-card__eyebrow">
                  10.1 · 10.2 · 10.3 · 10.4 · 10.5
                </span>

                <h2 className="ax-card__title">Campaign Reports</h2>

                <p className="ax-card__subtitle">
                  {rptTotal} report{rptTotal === 1 ? '' : 's'} · click a row to
                  view detail and export
                </p>
              </div>
            </div>

            <div className="ax-table-wrap" style={{ overflowX: 'auto' }}>
              <table className="ax-table ax-table--hover">
                <thead className="ax-table__head">
                  <tr>
                    <th className="ax-table__th" scope="col">Campaign</th>
                    <th className="ax-table__th" scope="col">Generated</th>
                    <th className="ax-table__th" scope="col">Status</th>
                    <th className="ax-table__th ax-table__th--num" scope="col">Targeted</th>
                    <th className="ax-table__th" scope="col">Open %</th>
                    <th className="ax-table__th" scope="col">Click %</th>
                    <th className="ax-table__th" scope="col">Landing %</th>
                    <th className="ax-table__th" scope="col">Action</th>
                  </tr>
                </thead>

                <tbody>
                  {rptRows.length ? (
                    rptRows.map((report) => {
  const matchedCampaign = campaigns.find(
    (campaign) => campaign.id === report.campaignId
  );

  const displayCampaignName =
    report.campaignName &&
    report.campaignName !== report.campaignId
      ? report.campaignName
      : matchedCampaign?.name ?? report.campaignId;

  return (
                      <tr key={report.id} className="ax-table__row">
                        <td
  className="ax-table__td"
  style={{
    fontWeight: 'var(--ax-weight-medium)',
    color: 'var(--ax-text-strong)',
  }}
>
  <div>{displayCampaignName}</div>

  <div
    style={{
      fontSize: 'var(--ax-text-xs)',
      color: 'var(--ax-text-subtle)',
    }}
  >
    {report.campaignId}
  </div>
</td>

                        <td
                          className="ax-table__td"
                          style={{
                            fontSize: 'var(--ax-text-sm)',
                            color: 'var(--ax-text-muted)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {fmt(report.generatedAt)}
                        </td>

                        <td className="ax-table__td">
                          <StatusBadge status={report.status} />
                        </td>

                        <td className="ax-table__td ax-table__td--num">
                          {report.totalTargeted || '—'}
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={report.openRate}
                            tone="accent"
                          />
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={report.clickRate}
                            tone="amber"
                          />
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={report.landingRate}
                            tone="violet"
                          />
                        </td>

                        <td className="ax-table__td">
                          <button
                            type="button"
                            className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
                            aria-label={`View report ${report.id}`}
                            onClick={() => setViewReport(report)}
                            disabled={report.status !== 'ready'}
                          >
                            {ICON_EYE}
                          </button>
                        </td>
                      </tr>
                    );
                    })
                  ) : (
                    <tr>
                      <td className="ax-table__td rpt-empty-cell" colSpan={8}>
                        No campaign reports available yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              page={rptPage}
              pageCount={rptPageCount}
              total={rptTotal}
              start={rptStart}
              size={PAGE_SIZE}
              onPage={setRptPage}
            />
          </section>

          {/* ── 10.7 — Risk score trend ─────────────────────────────────── */}

          <section
            className="ax-card ax-card--chart ax-col--8"
            role="region"
            aria-label="Risk score trend"
          >
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <span className="ax-card__eyebrow">10.7</span>
                <h2 className="ax-card__title">Risk Score Trend</h2>
                <p className="ax-card__subtitle">
                  Avg. employee risk score over the last 6 months
                </p>
              </div>
            </div>

            <div className="ax-card__body" style={{ paddingTop: 0 }}>
              {riskTrend.length ? (
                <ApexChart
                  type="line"
                  height={240}
                  legend="none"
                  ariaLabel="Line chart of average employee risk score over 6 months"
                  series={[
                    {
                      name: 'Avg risk score',
                      data: riskTrend.map((point) => point.avgRiskScore),
                    },
                  ]}
                  apex={{
                    colors: [cv('--ax-accent')],
                    stroke: {
                      width: 2.5,
                      curve: 'smooth',
                    },
                    markers: {
                      size: 5,
                    },
                    xaxis: {
                      categories: riskTrend.map((point) => point.month),
                    },
                    yaxis: {
                      min: 0,
                      max: 100,
                      labels: {
                        formatter: (value: number) => `${value}`,
                      },
                    },
                    tooltip: {
                      y: {
                        formatter: (value: number) => `${value} / 100`,
                      },
                    },
                  }}
                />
              ) : (
                <div className="rpt-no-chart-data">
                  No risk trend data available yet.
                </div>
              )}
            </div>
          </section>

          {/* ── Risk summary ────────────────────────────────────────────── */}

          <section
            className="ax-card ax-col--4"
            role="region"
            aria-label="Risk score summary"
          >
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <span className="ax-card__eyebrow">Risk overview</span>
                <h2 className="ax-card__title">At a glance</h2>
              </div>
            </div>

            <div className="ax-card__body" style={{ paddingTop: 0 }}>
              <div className="ax-statgroup ax-statgroup--stack">
                {[
                  {
                    label: 'Avg risk score',
                    value:
                      averageRisk === null ? '—' : String(averageRisk),
                    sub:
                      riskTrend.length > 1
                        ? `Trend: ${riskTrend[0].avgRiskScore} to ${riskTrend[riskTrend.length - 1].avgRiskScore}`
                        : undefined,
                  },
                  {
                    label: 'Critical employees',
                    value: String(criticalEmployees),
                  },
                  {
                    label: 'High risk',
                    value: String(highRiskEmployees),
                  },
                  {
                    label: 'Reports ready',
                    value: String(readyReports),
                  },
                ].map((stat) => (
                  <div className="ax-statgroup__cell" key={stat.label}>
                    <span className="ax-statgroup__text">
                      <span className="ax-statgroup__label">
                        {stat.label}
                      </span>

                      <span className="ax-statgroup__value ax-num">
                        {stat.value}
                      </span>
                    </span>

                    {stat.sub && (
                      <span
                        style={{
                          fontSize: 'var(--ax-text-xs)',
                          color: 'var(--ax-text-muted)',
                        }}
                      >
                        {stat.sub}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ── 10.8 — Department vulnerability ─────────────────────────── */}

          <section
            className="ax-card ax-col--12"
            role="region"
            aria-label="Department vulnerability heatmap"
          >
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <span className="ax-card__eyebrow">10.8</span>
                <h2 className="ax-card__title">
                  Department Vulnerability Heatmap
                </h2>
                <p className="ax-card__subtitle">
                  Risk score and funnel rates by department
                </p>
              </div>
            </div>

            <div className="ax-table-wrap" style={{ overflowX: 'auto' }}>
              <table className="ax-table ax-table--hover">
                <thead className="ax-table__head">
                  <tr>
                    <th className="ax-table__th" scope="col">Department</th>
                    <th className="ax-table__th" scope="col">Risk level</th>
                    <th className="ax-table__th ax-table__th--num" scope="col">Avg score</th>
                    <th className="ax-table__th ax-table__th--num" scope="col">Employees</th>
                    <th className="ax-table__th" scope="col">Open rate</th>
                    <th className="ax-table__th" scope="col">Click rate</th>
                    <th className="ax-table__th" scope="col">Landing rate</th>
                  </tr>
                </thead>

                <tbody>
                  {deptRisks.length ? (
                    deptRisks.map((department) => (
                      <tr
                        key={department.department}
                        className="ax-table__row"
                      >
                        <td
                          className="ax-table__td"
                          style={{
                            fontWeight: 'var(--ax-weight-medium)',
                            color: 'var(--ax-text-strong)',
                          }}
                        >
                          {department.department}
                        </td>

                        <td className="ax-table__td">
                          <RiskBadge level={department.riskLevel} />
                        </td>

                        <td className="ax-table__td ax-table__td--num">
                          <span
                            className="ax-num"
                            style={{
                              fontWeight: 'var(--ax-weight-semibold)',
                              color:
                                department.riskLevel === 'critical'
                                  ? 'var(--ax-danger)'
                                  : department.riskLevel === 'high'
                                    ? 'var(--ax-warning)'
                                    : 'var(--ax-text-strong)',
                            }}
                          >
                            {department.avgRiskScore}
                          </span>
                        </td>

                        <td className="ax-table__td ax-table__td--num">
                          {department.employeeCount}
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={department.openRate}
                            tone="accent"
                          />
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={department.clickRate}
                            tone="amber"
                          />
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={department.landingRate}
                            tone="violet"
                          />
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="ax-table__td rpt-empty-cell" colSpan={7}>
                        No department vulnerability data available.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── 10.6 — Employee risk scores ─────────────────────────────── */}

          <section
            className="ax-card ax-col--12"
            role="region"
            aria-label="Employee risk scores"
          >
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <span className="ax-card__eyebrow">10.6</span>
                <h2 className="ax-card__title">Employee Risk Scores</h2>
                <p className="ax-card__subtitle">
                  {riskTotal} employees · sorted by risk score descending
                </p>
              </div>
            </div>

            <div className="ax-table-wrap" style={{ overflowX: 'auto' }}>
              <table className="ax-table ax-table--hover">
                <thead className="ax-table__head">
                  <tr>
                    <th className="ax-table__th" scope="col">Employee</th>
                    <th className="ax-table__th" scope="col">Department</th>
                    <th className="ax-table__th" scope="col">Risk level</th>
                    <th className="ax-table__th" scope="col">Risk score</th>
                    <th className="ax-table__th ax-table__th--num" scope="col">Campaigns</th>
                    <th className="ax-table__th" scope="col">Last event</th>
                  </tr>
                </thead>

                <tbody>
                  {riskRows.length ? (
                    riskRows.map((employee) => {
                      const riskTone: ProgressTone =
                        employee.riskLevel === 'critical'
                          ? 'danger'
                          : employee.riskLevel === 'high'
                            ? 'amber'
                            : employee.riskLevel === 'medium'
                              ? 'accent'
                              : 'success';

                      return (
                        <tr
                          key={employee.employeeId}
                          className="ax-table__row"
                        >
                          <td className="ax-table__td">
                            <div
                              style={{
                                fontWeight: 'var(--ax-weight-medium)',
                                color: 'var(--ax-text-strong)',
                              }}
                            >
                              {employee.name}
                            </div>

                            <div
                              style={{
                                fontSize: 'var(--ax-text-xs)',
                                color: 'var(--ax-text-muted)',
                              }}
                            >
                              {employee.email}
                            </div>
                          </td>

                          <td className="ax-table__td">
                            {employee.department}
                          </td>

                          <td className="ax-table__td">
                            <RiskBadge level={employee.riskLevel} />
                          </td>

                          <td className="ax-table__td rpt-progress-cell">
                            <MetricProgress
                              value={employee.riskScore}
                              tone={riskTone}
                              showValue
                            />
                          </td>

                          <td className="ax-table__td ax-table__td--num">
                            {employee.campaignsParticipated}
                          </td>

                          <td
                            className="ax-table__td"
                            style={{
                              fontSize: 'var(--ax-text-sm)',
                              color: 'var(--ax-text-muted)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {fmt(employee.lastEventAt)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td className="ax-table__td rpt-empty-cell" colSpan={6}>
                        No employee risk scores available.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              page={riskPage}
              pageCount={riskPageCount}
              total={riskTotal}
              start={riskStart}
              size={PAGE_SIZE}
              onPage={setRiskPage}
            />
          </section>

          {/* ── 10.9 — Template effectiveness ───────────────────────────── */}

          <section
            className="ax-card ax-col--12"
            role="region"
            aria-label="Template effectiveness"
          >
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <span className="ax-card__eyebrow">10.9</span>
                <h2 className="ax-card__title">Template Effectiveness</h2>
                <p className="ax-card__subtitle">
                  Which lure types and categories drive the highest engagement
                </p>
              </div>
            </div>

            <div className="ax-table-wrap" style={{ overflowX: 'auto' }}>
              <table className="ax-table ax-table--hover">
                <thead className="ax-table__head">
                  <tr>
                    <th className="ax-table__th" scope="col">Template</th>
                    <th className="ax-table__th" scope="col">Lure type</th>
                    <th className="ax-table__th" scope="col">Category</th>
                    <th className="ax-table__th ax-table__th--num" scope="col">Times used</th>
                    <th className="ax-table__th" scope="col">Avg open rate</th>
                    <th className="ax-table__th" scope="col">Avg click rate</th>
                    <th className="ax-table__th" scope="col">Avg landing rate</th>
                  </tr>
                </thead>

                <tbody>
                  {templateEff.length ? (
                    templateEff.map((template) => (
                      <tr
                        key={template.templateId}
                        className="ax-table__row"
                      >
                        <td className="ax-table__td">
                          <div
                            style={{
                              fontWeight: 'var(--ax-weight-medium)',
                              color: 'var(--ax-text-strong)',
                            }}
                          >
                            {template.templateName}
                          </div>

                          <div
                            style={{
                              fontSize: 'var(--ax-text-xs)',
                              color: 'var(--ax-text-subtle)',
                            }}
                          >
                            {template.templateId}
                          </div>
                        </td>

                        <td className="ax-table__td">
                          <span className="ax-badge ax-badge--soft ax-badge--pill">
                            {template.lureType}
                          </span>
                        </td>

                        <td className="ax-table__td">
                          <span className="ax-badge ax-badge--soft ax-badge--pill ax-badge--accent">
                            {template.category}
                          </span>
                        </td>

                        <td className="ax-table__td ax-table__td--num">
                          {template.timesUsed}
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={template.avgOpenRate}
                            tone="accent"
                          />
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={template.avgClickRate}
                            tone="amber"
                          />
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={template.avgLandingRate}
                            tone="violet"
                          />
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="ax-table__td rpt-empty-cell" colSpan={7}>
                        No template effectiveness data available.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── 10.10 — Training correlation ────────────────────────────── */}

          <section
            className="ax-card ax-col--12"
            role="region"
            aria-label="Training correlation"
          >
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <span className="ax-card__eyebrow">10.10</span>
                <h2 className="ax-card__title">Training Correlation</h2>
                <p className="ax-card__subtitle">
                  Click-rate reduction before vs. after security awareness
                  training, by department
                </p>
              </div>
            </div>

            <div className="ax-table-wrap" style={{ overflowX: 'auto' }}>
              <table className="ax-table ax-table--hover">
                <thead className="ax-table__head">
                  <tr>
                    <th className="ax-table__th" scope="col">Department</th>
                    <th className="ax-table__th" scope="col">Before training</th>
                    <th className="ax-table__th" scope="col">After training</th>
                    <th className="ax-table__th" scope="col">Improvement</th>
                  </tr>
                </thead>

                <tbody>
                  {trainingCorr.length ? (
                    trainingCorr.map((row) => (
                      <tr
                        key={row.department}
                        className="ax-table__row"
                      >
                        <td
                          className="ax-table__td"
                          style={{
                            fontWeight: 'var(--ax-weight-medium)',
                            color: 'var(--ax-text-strong)',
                          }}
                        >
                          {row.department}
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={row.preTrainingClickRate}
                            tone="danger"
                          />
                        </td>

                        <td className="ax-table__td rpt-progress-cell">
                          <MetricProgress
                            value={row.postTrainingClickRate}
                            tone="success"
                          />
                        </td>

                        <td className="ax-table__td">
                          <span className="ax-badge ax-badge--soft ax-badge--pill ax-badge--success">
                            <span className="ax-badge__dot" />
                            −{row.improvement}pp
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="ax-table__td rpt-empty-cell" colSpan={4}>
                        No training correlation data available.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Modals */}
      {viewReport && (
        <ReportModal
          report={viewReport}
          onClose={() => setViewReport(null)}
          onError={(error) =>
            handleReportError(error, 'Unable to export report.')
          }
        />
      )}

      {showGenerate && (
        <GenerateModal
          campaigns={campaigns}
          onClose={() => setShowGenerate(false)}
          onGenerate={handleGenerate}
          onError={(error) =>
            handleReportError(error, 'Unable to generate report.')
          }
        />
      )}
    </>
  );
}

export default Reports;