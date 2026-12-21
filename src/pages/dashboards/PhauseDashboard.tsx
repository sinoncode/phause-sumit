/*
 * Phause — Security Awareness Dashboard (index route "/").
 *
 * Fetches live data from:
 *   GET /api/campaigns        → campaign counts & status breakdown
 *   GET /api/employees        → total employee count
 *   GET /api/organizations    → total org count
 *   GET /api/risk-scores      → latest risk score summary
 *   GET /api/risk-scores/trend → risk trend sparkline
 *   GET /api/reports          → recent reports list
 *
 * All fetches fall back gracefully when the API is offline.
 * Visual layer lives in ./PhauseDashboard.css (theme-token based).
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHead } from '../../components/shell/PageHead';
import { listOrganisations } from '../../api/organisations/organisations.api';
import { listEmployees } from '../../api/employees/employees.api';
import { campaignsApiReal } from '../../api/campaigns/campaigns.real';
import { listRiskScores, getRiskTrend, listReports } from '../../api/reports/reports.api';
import { ApiError } from '../../api/client';
import { useAuthStore } from '../../stores/auth.store';
import type { Campaign } from '../../features/campaigns/types';
import type { ReportSummary, RiskTrendPoint, EmployeeRiskScore } from '../reports/reportsData';

import { HumanRiskAnalytics } from '@/components/charts/HumanRiskAnalytics';
import '@/styles/HumanRiskAnalytics.css';
import './PhauseDashboard.css';
import { NeuralNet, RadarShield, PhishHook, Globe, AICore, Wave, CircuitBg } from './CyberArt';

// ─── tiny inline sparkline ───────────────────────────────────────────────────
function Spark({ data, color = 'var(--ax-accent)' }: { data: number[]; color?: string }) {
  if (data.length < 2) return null;
  const max = Math.max(...data, 1);
  const min = Math.min(...data);
  const range = max - min || 1;
  const W = 80; const H = 32; const pts = data.length;
  const points = data
    .map((v, i) => `${(i / (pts - 1)) * W},${H - ((v - min) / range) * (H - 4) - 2}`)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" style={{ display: 'block', overflow: 'visible', filter: `drop-shadow(0 0 4px ${color})` }}>
      <polyline points={points} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ─── risk badge ──────────────────────────────────────────────────────────────
function RiskBadge({ score }: { score: number | null | undefined }) {
  const safe = typeof score === 'number' && isFinite(score) ? score : 0;
  const level = safe >= 75 ? 'critical' : safe >= 50 ? 'high' : safe >= 25 ? 'medium' : 'low';
  const colors: Record<string, string> = {
    critical: 'var(--ax-danger-500)',
    high: 'var(--ax-warning-500)',
    medium: 'var(--ax-viz-amber)',
    low: 'var(--ax-viz-emerald)',
  };
  return (
    <span style={{ fontWeight: 600, color: colors[level], fontVariantNumeric: 'tabular-nums' }}>
      {safe.toFixed(0)}
    </span>
  );
}

// ─── status pill ─────────────────────────────────────────────────────────────
const STATUS_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  draft: { bg: 'var(--ax-surface-subtle)', color: 'var(--ax-text-muted)', label: 'Draft' },
  scheduled: { bg: 'color-mix(in oklch,var(--ax-viz-cyan) 15%,transparent)', color: 'var(--ax-viz-cyan)', label: 'Scheduled' },
  running: { bg: 'color-mix(in oklch,var(--ax-accent) 15%,transparent)', color: 'var(--ax-accent)', label: 'Running' },
  completed: { bg: 'color-mix(in oklch,var(--ax-viz-emerald) 15%,transparent)', color: 'var(--ax-viz-emerald)', label: 'Completed' },
  cancelled: { bg: 'color-mix(in oklch,var(--ax-danger-500) 12%,transparent)', color: 'var(--ax-danger-500)', label: 'Cancelled' },
};
function StatusPill({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.draft;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 99, background: s.bg, color: s.color, fontSize: 'var(--ax-text-xs)', fontWeight: 600 }}>
      <i style={{ width: 6, height: 6, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
      {s.label}
    </span>
  );
}

// ─── KPI card (animated AI background) ───────────────────────────────────────
function KpiCard({
  label, value, sub, spark, sparkColor, icon, loading, tone = 'var(--cy-cyan)', art,
}: {
  label: string; value: string | number; sub?: string;
  spark?: number[]; sparkColor?: string; icon: React.ReactNode; loading: boolean; tone?: string; art?: React.ReactNode;
}) {
  return (
    <div className="ax-card ax-kpi pd-kpi" role="region" aria-label={label} style={{ ['--pd-c' as string]: tone }}>
      <div className="pd-kpi__bg" aria-hidden="true">
        <div className="pd-kpi__scan" />
        {art && <div className="pd-kpi__art">{art}</div>}
      </div>
      <div className="ax-card__body">
        <div className="ax-kpi__top">
          <span className="ax-kpi__icon c1">{icon}</span>
          {sub && <span style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>{sub}</span>}
        </div>
        <div className="ax-kpi__label">{label}</div>
        <div className="ax-kpi__meta" style={{ justifyContent: 'space-between', width: '100%', alignItems: 'flex-end' }}>
          <div className="ax-kpi__value ax-num" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {loading ? <span className="ax-skeleton" style={{ display: 'inline-block', width: 60, height: 24, borderRadius: 4 }} /> : value}
          </div>
          {spark && spark.length > 1 && <Spark data={spark} color={sparkColor} />}
        </div>
      </div>
    </div>
  );
}

// ─── ICONS ───────────────────────────────────────────────────────────────────
const IC_ORG = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21l18 0" /><path d="M9 8l1 0" /><path d="M9 12l1 0" /><path d="M9 16l1 0" /><path d="M14 8l1 0" /><path d="M14 12l1 0" /><path d="M14 16l1 0" /><path d="M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16" /></svg>;
const IC_EMP = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" /><path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /><path d="M21 21v-2a4 4 0 0 0 -3 -3.85" /></svg>;
const IC_CAMP = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10z" /><path d="M3 7l9 6l9 -6" /></svg>;
const IC_RISK = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 9v4" /><path d="M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z" /><path d="M12 16h.01" /></svg>;

// mean of the valid numbers only (null / NaN are ignored, never counted as 0)
const meanOf = (xs: Array<number | null | undefined>): number => {
  const v = xs.filter((x): x is number => typeof x === 'number' && isFinite(x));
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0;
};

// ─── main component ───────────────────────────────────────────────────────────
export function PhauseDashboard() {
  const navigate = useNavigate();
  const userRole = useAuthStore((s) => s.userRole);
  const isAdmin = userRole === 'admin' || userRole === null;
  const [loading, setLoading] = useState(true);
  const [orgCount, setOrgCount] = useState(0);
  const [empCount, setEmpCount] = useState(0);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [riskScores, setRiskScores] = useState<EmployeeRiskScore[]>([]);
  const [riskTrend, setRiskTrend] = useState<RiskTrendPoint[]>([]);
  const [allReports, setAllReports] = useState<ReportSummary[]>([]);
  const reports = useMemo(() => allReports.slice(0, 5), [allReports]);

  useEffect(() => {
    let cancelled = false;
    // Only fetch organisations when the user is a platform admin — org users
    // should not see cross-organisation counts and calling the endpoint as an
    // org user would only return their own single org anyway.
    const orgFetch = isAdmin ? listOrganisations() : Promise.resolve([]);

    Promise.allSettled([
      orgFetch,
      listEmployees(),
      campaignsApiReal.list(),
      listRiskScores(),
      getRiskTrend(),
      listReports(),
    ]).then((results) => {
      if (cancelled) return;

      // Check if any result is a 401 — if so redirect to login immediately
      for (const result of results) {
        if (result.status === 'rejected') {
          const err = result.reason;
          if (err instanceof ApiError && err.status === 401) {
            const destination = userRole === 'org_user'
              ? '/auth/sign-in-org'
              : '/admin/login';
            navigate(destination, { replace: true });
            return;
          }
        }
      }

      const val = <T,>(r: PromiseSettledResult<T>, fallback: T): T =>
        r.status === 'fulfilled' ? r.value : fallback;

      const [r0, r1, r2, r3, r4, r5] = results;
      setOrgCount(val(r0 as PromiseSettledResult<Awaited<ReturnType<typeof listOrganisations>>>, []).length);
      setEmpCount(val(r1 as PromiseSettledResult<Awaited<ReturnType<typeof listEmployees>>>, []).length);
      setCampaigns(val(r2 as PromiseSettledResult<Awaited<ReturnType<typeof campaignsApiReal.list>>>, []));
      setRiskScores(val(r3 as PromiseSettledResult<Awaited<ReturnType<typeof listRiskScores>>>, []));
      setRiskTrend(val(r4 as PromiseSettledResult<Awaited<ReturnType<typeof getRiskTrend>>>, []));
      setAllReports(val(r5 as PromiseSettledResult<Awaited<ReturnType<typeof listReports>>>, []));
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [navigate, isAdmin]);

  // derived numbers
  const activeCampaigns = campaigns.filter((c) => c.status === 'running').length;
  const avgRisk = riskScores.length
    ? Math.round(riskScores.reduce((s, r) => s + (r.riskScore ?? 0), 0) / riskScores.length)
    : 0;
  const trendSpark = riskTrend.map((p) => p.avgRiskScore ?? 0).filter((v) => isFinite(v));

  // Human risk factors — computed from live API data (0–100), no demo values.
  //   Intelligence Risk → % of employees scoring high/critical (risk score ≥ 50)
  //   Phishing Risk     → average click rate across generated reports
  //   Engagement Risk   → average open rate (reports without an open metric are skipped)
  //   Breach Risk       → average landing-page / credential-submission rate
  const humanRiskFactors = useMemo(() => [
    {
      name: 'Intelligence Risk',
      value: riskScores.length
        ? Math.round((riskScores.filter((r) => (r.riskScore ?? 0) >= 50).length / riskScores.length) * 100)
        : 0,
    },
    { name: 'Phishing Risk', value: meanOf(allReports.map((r) => r.clickRate)) },
    { name: 'Engagement Risk', value: meanOf(allReports.map((r) => r.openRate)) },
    { name: 'Breach Risk', value: meanOf(allReports.map((r) => r.landingRate)) },
  ], [riskScores, allReports]);

  // threat posture (same thresholds as RiskBadge)
  const posture = !riskScores.length ? null
    : avgRisk >= 75 ? { label: 'Critical', color: 'var(--cy-red)' }
    : avgRisk >= 50 ? { label: 'High', color: 'var(--cy-amber)' }
    : avgRisk >= 25 ? { label: 'Medium', color: 'var(--cy-amber)' }
    : { label: 'Low', color: 'var(--cy-lime)' };
  const highRiskCount = riskScores.filter((r) => (r.riskScore ?? 0) >= 50).length;
  const phishClickRate = humanRiskFactors[1].value;
  const heroStats = [
    { label: 'Avg. risk score', value: avgRisk, color: 'var(--cy-cyan)' },
    { label: 'Avg. click rate', value: `${phishClickRate}%`, color: 'var(--cy-magenta)' },
    { label: 'High-risk employees', value: highRiskCount, color: 'var(--cy-red)' },
  ];

  // campaign status counts for mini bar
  const statusCounts = (['draft', 'scheduled', 'running', 'completed', 'cancelled'] as const).map((s) => ({
    status: s,
    count: campaigns.filter((c) => c.status === s).length,
  }));
  const recentCampaigns = [...campaigns].slice(0, 6);

  // top 5 riskiest employees
  const topRisk = [...riskScores].sort((a, b) => b.riskScore - a.riskScore).slice(0, 5);

  return (
    <>
      {/* <PageHead
        title="Security Awareness"
        subtitle="Live overview of your phishing simulation programme."
        actions={
          <>
            <Link className="ax-btn ax-btn--secondary" to="/campaigns/new">
              <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5l0 14" /><path d="M5 12l14 0" /></svg>
              <span className="ax-btn__label">New Campaign</span>
            </Link>
            <Link className="ax-btn ax-btn--primary" to="/reports">
              <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3v4a1 1 0 0 0 1 1h4" /><path d="M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z" /></svg>
              <span className="ax-btn__label">View Reports</span>
            </Link>
          </>
        }
      /> */}

      <div className="pd-root">
        <div className="ax-dash-grid pt-[1rem]">

          {/* ── HERO: AI THREAT MONITOR ───────────────────────────────────── */}
          <section className="ax-col--12 pd-hero" role="region" aria-label="AI threat overview" style={{ ['--hc' as string]: posture?.color ?? 'var(--cy-cyan)' }}>
            <div className="pd-hero__bg" aria-hidden="true"><CircuitBg color="var(--cy-cyan)" /></div>
            <div className="pd-hero__copy">
              <span className="pd-chip"><i />AI threat monitor</span>
              <h2 className="pd-hero__title">
                {loading ? 'Analysing your risk data…' : posture ? <>Human risk level: <b>{posture.label}</b></> : 'Waiting for risk data'}
              </h2>
              <p className="pd-hero__sub">
                {loading
                  ? 'Scanning campaigns, employees and phishing activity.'
                  : `${empCount} employees monitored across ${campaigns.length} phishing simulation${campaigns.length === 1 ? '' : 's'}, ${activeCampaigns} running now.`}
              </p>
              <div className="pd-hero__stats">
                {heroStats.map((st) => (
                  <div key={st.label} className="pd-stat" style={{ ['--sc' as string]: st.color }}>
                    <div className="pd-stat__v">{loading ? '—' : st.value}</div>
                    <div className="pd-stat__l">{st.label}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="pd-hero__art" aria-hidden="true"><AICore color="var(--cy-cyan)" color2="var(--cy-magenta)" /></div>
          </section>

          {/* ── KPI ROW ───────────────────────────────────────────────────── */}
          {isAdmin && (
            <KpiCard label="Organisations" value={orgCount} icon={IC_ORG} loading={loading} tone="var(--cy-cyan)" art={<Globe color="var(--cy-cyan)" />} />
          )}
          <KpiCard label="Employees" value={empCount} icon={IC_EMP} loading={loading} tone="var(--cy-magenta)" art={<NeuralNet color="var(--cy-magenta)" />} />
          <KpiCard label="Active Campaigns" value={activeCampaigns} icon={IC_CAMP} loading={loading} tone="var(--cy-lime)" art={<PhishHook color="var(--cy-lime)" />}
            sub={campaigns.length ? `${campaigns.length} total` : undefined} />
          <KpiCard label="Avg. Risk Score" value={avgRisk} icon={IC_RISK} loading={loading} tone="var(--cy-red)" art={<RadarShield color="var(--cy-red)" />}
            sub={riskScores.length ? `${riskScores.length} employees` : undefined}
            spark={trendSpark} sparkColor="var(--ax-danger-500)" />

          {/* ── HUMAN RISK ANALYTICS (12 cols) ────────────────────────────── */}
          <section className="ax-card--chart ax-col--12 pd-panel" role="region" aria-label="Activity and engagement overview">
            <div className="pd-strip" aria-hidden="true">
              <span className="pd-strip__label"><i />AI risk engine · live analysis</span>
              <div className="pd-strip__wave"><Wave color="var(--cy-cyan)" color2="var(--cy-magenta)" /></div>
            </div>
            <HumanRiskAnalytics
              riskScore={avgRisk}
              riskFactors={humanRiskFactors}
              trend={riskTrend}
              // Pass this only when you have a verified benchmark.
              industryAverage={undefined}
            />
          </section>

          {/* ── CAMPAIGNS TABLE (8 cols) ──────────────────────────────────── */}
          <section className="ax-card ax-col--8 pd-panel" role="region" aria-label="Recent campaigns">
            <div className="pd-panel__art" aria-hidden="true"><PhishHook color="var(--cy-cyan)" /></div>
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <h2 className="ax-card__title">Campaigns</h2>
                <p className="ax-card__subtitle">Most recent phishing simulations</p>
              </div>
              <span className="pd-live"><i />Live</span>
              <Link className="ax-btn ax-btn--link" to="/campaigns">View all</Link>
            </div>

            {/* status summary strip */}
            {!loading && campaigns.length > 0 && (
              <div style={{ display: 'flex', gap: 'var(--ax-space-3)', padding: '0 var(--ax-space-5) var(--ax-space-4)', flexWrap: 'wrap' }}>
                {statusCounts.filter((s) => s.count > 0).map(({ status, count }) => (
                  <span key={status} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>
                    <StatusPill status={status} />
                    <span className="ax-num">{count}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="ax-table-wrap">
              <table className="ax-table ax-table--hover">
                <thead className="ax-table__head">
                  <tr>
                    <th className="ax-table__th" scope="col">Name</th>
                    <th className="ax-table__th" scope="col">Status</th>
                    <th className="ax-table__th" scope="col">Targeting</th>
                    <th className="ax-table__th" scope="col">Scheduled</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i} className="ax-table__row">
                        {Array.from({ length: 4 }).map((_, j) => (
                          <td key={j} className="ax-table__td">
                            <span className="ax-skeleton" style={{ display: 'inline-block', width: j === 0 ? 140 : 80, height: 14, borderRadius: 4 }} />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : recentCampaigns.length === 0 ? (
                    <tr className="ax-table__row">
                      <td className="ax-table__td" colSpan={4} style={{ textAlign: 'center', color: 'var(--ax-text-subtle)', padding: 'var(--ax-space-8)' }}>
                        No campaigns yet — <Link className="ax-link" to="/campaigns/new">create one</Link>
                      </td>
                    </tr>
                  ) : (
                    recentCampaigns.map((c) => (
                      <tr key={c.id} className="ax-table__row">
                        <td className="ax-table__td">
                          <Link
                            className="ax-link"
                            to={`/campaigns/${c.id}`}
                            style={{ fontWeight: 'var(--ax-weight-medium)', color: 'var(--ax-text-strong)' }}
                          >
                            {c.name}
                          </Link>
                        </td>
                        <td className="ax-table__td"><StatusPill status={c.status} /></td>
                        <td className="ax-table__td" style={{ color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)', textTransform: 'capitalize' }}>
                          {c.targeting?.targetMode === 'segment' && c.targeting?.targetSegment
                            ? c.targeting.targetSegment
                            : c.targeting?.targetMode === 'percentage' && c.targeting?.targetSamplePercent != null
                              ? `${c.targeting.targetSamplePercent}% sample`
                              : 'All employees'}
                        </td>
                        <td className="ax-table__td" style={{ color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)', fontVariantNumeric: 'tabular-nums' }}>
                          {c.scheduledAt
                            ? new Date(c.scheduledAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                            : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── RISK TREND (4 cols) ───────────────────────────────────────── */}
          <section className="ax-card ax-col--4 pd-panel" role="region" aria-label="Risk score trend">
            <div className="pd-panel__art" aria-hidden="true"><RadarShield color="var(--cy-magenta)" /></div>
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <h2 className="ax-card__title">Risk Trend</h2>
                <p className="ax-card__subtitle">Average employee risk score over time</p>
              </div>
            </div>
            <div className="ax-card__body" style={{ paddingTop: 0 }}>
              {loading ? (
                <div className="ax-skeleton" style={{ width: '100%', height: 120, borderRadius: 8 }} />
              ) : trendSpark.length > 1 ? (
                <>
                  <svg viewBox="0 0 240 100" width="100%" height={100} preserveAspectRatio="none" aria-hidden="true" style={{ display: 'block', overflow: 'visible' }}>
                    {(() => {
                      const max = Math.max(...trendSpark, 1);
                      const min = Math.min(...trendSpark);
                      const range = max - min || 1;
                      const W = 240; const H = 88;
                      const pts = trendSpark.length;
                      const coords = trendSpark.map((v, i) => ({
                        x: (i / (pts - 1)) * W,
                        y: H - ((v - min) / range) * (H - 8) - 4,
                      }));
                      const polyPts = coords.map((c) => `${c.x},${c.y}`).join(' ');
                      const areaFill = `${polyPts} ${W},${H + 4} 0,${H + 4}`;
                      return (
                        <>
                          <defs>
                            <linearGradient id="riskGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="var(--ax-danger-500)" stopOpacity="0.3" />
                              <stop offset="100%" stopColor="var(--ax-danger-500)" stopOpacity="0" />
                            </linearGradient>
                          </defs>
                          <polygon points={areaFill} fill="url(#riskGrad)" />
                          <polyline points={polyPts} fill="none" stroke="var(--ax-danger-500)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ filter: 'drop-shadow(0 0 4px var(--ax-danger-500))' }} />
                        </>
                      );
                    })()}
                  </svg>
                  <div className="ax-cluster" style={{ justifyContent: 'space-between', marginTop: 'var(--ax-space-2)' }}>
                    {riskTrend.slice(0, 1).map((p) => (
                      <span key="start" style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>{p.month}</span>
                    ))}
                    {riskTrend.slice(-1).map((p) => (
                      <span key="end" style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>{p.month}</span>
                    ))}
                  </div>
                  <div style={{ marginTop: 'var(--ax-space-4)', display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-2)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>Current avg</span>
                      <RiskBadge score={trendSpark[trendSpark.length - 1] ?? 0} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>All-time high</span>
                      <span style={{ fontWeight: 600, color: 'var(--ax-text-strong)', fontVariantNumeric: 'tabular-nums' }}>{Math.max(...trendSpark).toFixed(0)}</span>
                    </div>
                  </div>
                </>
              ) : (
                <p style={{ color: 'var(--ax-text-subtle)', fontSize: 'var(--ax-text-sm)', margin: 0 }}>No trend data yet.</p>
              )}
            </div>
          </section>

          {/* ── TOP RISK EMPLOYEES (6 cols) ───────────────────────────────── */}
          <section className="ax-card ax-col--6 pd-panel" role="region" aria-label="Highest risk employees">
            <div className="pd-panel__art" aria-hidden="true"><CircuitBg color="var(--cy-red)" /></div>
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <h2 className="ax-card__title">Highest Risk Employees</h2>
                <p className="ax-card__subtitle">Employees most likely to engage phishing</p>
              </div>
              <Link className="ax-btn ax-btn--link" to="/reports">Full report</Link>
            </div>
            <div className="ax-table-wrap">
              <table className="ax-table ax-table--hover">
                <thead className="ax-table__head">
                  <tr>
                    <th className="ax-table__th" scope="col">Employee</th>
                    <th className="ax-table__th" scope="col">Department</th>
                    <th className="ax-table__th ax-table__th--num" scope="col">Risk Score</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i} className="ax-table__row">
                        <td className="ax-table__td"><span className="ax-skeleton" style={{ display: 'inline-block', width: 120, height: 14, borderRadius: 4 }} /></td>
                        <td className="ax-table__td"><span className="ax-skeleton" style={{ display: 'inline-block', width: 80, height: 14, borderRadius: 4 }} /></td>
                        <td className="ax-table__td"><span className="ax-skeleton" style={{ display: 'inline-block', width: 40, height: 14, borderRadius: 4 }} /></td>
                      </tr>
                    ))
                  ) : topRisk.length === 0 ? (
                    <tr className="ax-table__row">
                      <td className="ax-table__td" colSpan={3} style={{ textAlign: 'center', color: 'var(--ax-text-subtle)', padding: 'var(--ax-space-8)' }}>No risk data yet</td>
                    </tr>
                  ) : (
                    topRisk.map((r) => (
                      <tr key={r.employeeId} className="ax-table__row">
                        <td className="ax-table__td">
                          <div style={{ fontWeight: 'var(--ax-weight-medium)', color: 'var(--ax-text-strong)' }}>{r.name || r.email}</div>
                          {r.name && <div style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>{r.email}</div>}
                        </td>
                        <td className="ax-table__td" style={{ color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)' }}>{r.department || '—'}</td>
                        <td className="ax-table__td ax-table__td--num"><RiskBadge score={r.riskScore} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── RECENT REPORTS (6 cols) ───────────────────────────────────── */}
          <section className="ax-card ax-col--6 pd-panel" role="region" aria-label="Recent reports">
            <div className="pd-panel__art" aria-hidden="true"><NeuralNet color="var(--cy-lime)" /></div>
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <h2 className="ax-card__title">Recent Reports</h2>
                <p className="ax-card__subtitle">AI-generated campaign analysis</p>
              </div>
              <Link className="ax-btn ax-btn--link" to="/reports">View all</Link>
            </div>
            <div className="ax-card__body" style={{ paddingTop: 0, display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)' }}>
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span className="ax-skeleton" style={{ display: 'block', width: '70%', height: 14, borderRadius: 4 }} />
                    <span className="ax-skeleton" style={{ display: 'block', width: '90%', height: 12, borderRadius: 4 }} />
                  </div>
                ))
              ) : reports.length === 0 ? (
                <p style={{ color: 'var(--ax-text-subtle)', fontSize: 'var(--ax-text-sm)', margin: 0 }}>
                  No reports yet — <Link className="ax-link" to="/reports">generate one from a campaign</Link>
                </p>
              ) : (
                reports.map((r) => (
                  <div key={r.id} className="pd-report" style={{ paddingBottom: 'var(--ax-space-4)', borderBottom: '1px solid var(--ax-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 'var(--ax-space-3)' }}>
                      <Link
                        className="ax-link"
                        to="/reports"
                        style={{ fontWeight: 'var(--ax-weight-medium)', color: 'var(--ax-text-strong)', fontSize: 'var(--ax-text-sm)' }}
                      >
                        {r.campaignName}
                      </Link>
                      <span style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)', whiteSpace: 'nowrap' }}>
                        {new Date(r.generatedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--ax-space-4)', marginTop: 'var(--ax-space-2)' }}>
                      {[
                        { label: 'Open', value: r.openRate },
                        { label: 'Click', value: r.clickRate },
                        { label: 'Landing', value: r.landingRate },
                      ].map(({ label, value }) => (
                        <span key={label} style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>
                          {label}: <strong style={{ color: 'var(--ax-text-strong)', fontVariantNumeric: 'tabular-nums' }}>{(value ?? 0).toFixed(0)}%</strong>
                        </span>
                      ))}
                    </div>
                    {r.aiInsightSnippet && (
                      <p style={{ margin: '6px 0 0', fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {r.aiInsightSnippet}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

        </div>
      </div>
    </>
  );
}

export default PhauseDashboard;
