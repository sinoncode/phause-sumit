import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, Building2, CircleHelp, Command,
  Globe2, LayoutDashboard, RefreshCw, ShieldCheck, Users, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { apiClient } from '../../api/client';
import { campaignsApiReal } from '../../api/campaigns/campaigns.real';
import { listAllAdminEmployees } from '../../api/employees/employees.api';
import { getRiskTrend } from '../../api/reports/reports.api';
import { listAdminOrganizations, type AdminOrganizationOption } from '../../api/organisations/orgUsers.api';
import { getAppToken, useAuthStore } from '../../stores/auth.store';
import type { Campaign } from '../../features/campaigns/types';
import type { RiskTrendPoint } from '../reports/reportsData';
import './SuperAdminDashboard.css';

type DashboardEvents = { events?: { total?: number } };
type DashboardSignal = { id: string; title: string; detail: string; icon: LucideIcon };

type PlatformSnapshot = {
  organizations: AdminOrganizationOption[] | null;
  employees: number | null;
  activeCampaigns: number | null;
  events: number | null;
  riskTrend: RiskTrendPoint[] | null;
  campaigns: Campaign[];
  errors: string[];
};

const EMPTY_SNAPSHOT: PlatformSnapshot = {
  organizations: null,
  employees: null,
  activeCampaigns: null,
  events: null,
  riskTrend: null,
  campaigns: [],
  errors: [],
};

function getAdminName(token: string | null): string {
  if (!token) return 'Admin';
  try {
    const payload = token.split('.')[1];
    if (!payload) return 'Admin';
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(window.atob(normalized)) as Record<string, unknown>;
    const preferred = claims.name ?? claims.firstName ?? claims.first_name ??
      claims.email ?? claims.sub;
    if (typeof preferred !== 'string' || !preferred.trim()) return 'Admin';
    return preferred.includes('@') ? preferred.split('@')[0] : preferred.trim().split(/\s+/)[0];
  } catch {
    return 'Admin';
  }
}

function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function useTypedGreeting(text: string): string {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    setTyped('');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTyped(text);
      return;
    }

    let position = 0;
    const timer = window.setInterval(() => {
      position += 1;
      setTyped(text.slice(0, position));
      if (position >= text.length) window.clearInterval(timer);
    }, 38);
    return () => window.clearInterval(timer);
  }, [text]);

  return typed;
}

function Odometer({ value, label }: { value: number | null; label: string }) {
  const [ready, setReady] = useState(false);
  const formatted = value === null ? '—' : new Intl.NumberFormat().format(value);

  useEffect(() => {
    setReady(false);
    const frame = window.requestAnimationFrame(() => setReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, [formatted]);

  return (
    <span className="sa-odometer" aria-label={`${label}: ${value === null ? 'unavailable' : formatted}`}>
      {value === null ? '—' : formatted.split('').map((character, index) => (
        /\d/.test(character) ? (
          <span className="sa-odometer__digit" key={`${index}-${character}`}>
            <span
              className="sa-odometer__track"
              style={{ transform: `translateY(${ready ? `-${Number(character) * 10}%` : '0%'})` }}
              aria-hidden="true"
            >
              {Array.from({ length: 10 }, (_, digit) => <span key={digit}>{digit}</span>)}
            </span>
          </span>
        ) : <span className="sa-odometer__separator" key={`${index}-${character}`}>{character}</span>
      ))}
    </span>
  );
}

function AmbientIntelligence() {
  return (
    <svg className="sa-ambient-art" viewBox="0 0 640 460" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="sa-orb">
          <stop stopColor="var(--ax-accent)" stopOpacity=".3" />
          <stop offset="1" stopColor="var(--ax-accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="414" cy="214" r="205" fill="url(#sa-orb)" />
      <g className="sa-ambient-art__mesh">
        <path d="M264 143 334 327 414 214 482 305 518 148 414 214 264 143Z" />
        <path d="m334 327 184-179M264 143l218 162M518 148 334 327" />
        <circle cx="264" cy="143" r="13" /><circle cx="518" cy="148" r="10" />
      </g>
      <g className="sa-ambient-art__orbit">
        <ellipse cx="414" cy="214" rx="208" ry="78" transform="rotate(-32 414 214)" />
        <ellipse cx="414" cy="214" rx="208" ry="78" transform="rotate(32 414 214)" />
        <ellipse cx="414" cy="214" rx="208" ry="78" />
      </g>
      <g className="sa-ambient-art__grid">
        <path d="M206 214h416M414 6v416M267 67l294 294M561 67 267 361" />
        <circle cx="414" cy="214" r="112" />
        <circle cx="414" cy="214" r="72" />
      </g>
      <g className="sa-ambient-art__nodes">
        <circle cx="264" cy="143" r="5" /><circle cx="518" cy="148" r="5" />
        <circle cx="334" cy="327" r="5" /><circle cx="482" cy="305" r="5" />
        <circle cx="414" cy="214" r="8" />
      </g>
      <circle className="sa-ambient-art__halo" cx="414" cy="214" r="132" />
    </svg>
  );
}

function RiskTrendChart({ points, loading }: { points: RiskTrendPoint[] | null; loading: boolean }) {
  const chartPoints = (points ?? [])
    .filter((point) => Number.isFinite(point.avgRiskScore))
    .slice(-12)
    .map((point) => ({
      ...point,
      avgRiskScore: Math.min(100, Math.max(0, point.avgRiskScore)),
    }));
  const coordinates = chartPoints.map((point, index) => ({
    x: chartPoints.length < 2 ? 310 : 36 + (index / (chartPoints.length - 1)) * 548,
    y: 198 - point.avgRiskScore * 1.48,
  }));
  const linePath = coordinates
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ');
  const areaPath = coordinates.length
    ? `${linePath} L ${coordinates.at(-1)?.x} 204 L ${coordinates[0].x} 204 Z`
    : '';
  const latest = chartPoints.at(-1)?.avgRiskScore;

  return (
    <div className="sa-chart" role="img" aria-label="Average employee risk score trend">
      {loading ? (
        <div className="sa-chart__loading" aria-label="Loading risk trend" />
      ) : chartPoints.length ? (
        <>
          <div className="sa-chart__scanline" aria-hidden="true" />
          <svg className="sa-chart__svg" viewBox="0 0 620 250" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="sa-chart-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--ax-accent)" stopOpacity=".24" />
                <stop offset="100%" stopColor="var(--ax-accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 25, 50, 75, 100].map((score) => {
              const y = 198 - score * 1.48;
              return (
                <g className="sa-chart__gridline" key={score}>
                  <line x1="36" x2="584" y1={y} y2={y} />
                  <text x="4" y={y + 4}>{score}</text>
                </g>
              );
            })}
            <path className="sa-chart__area" d={areaPath} fill="url(#sa-chart-fill)" />
            <path className="sa-chart__line" d={linePath} pathLength="1" />
            {coordinates.map((point, index) => (
              <g className="sa-chart__point" key={`${chartPoints[index].month}-${index}`}>
                <circle className="sa-chart__point-ring" cx={point.x} cy={point.y} r="8" />
                <circle cx={point.x} cy={point.y} r="3.5" />
              </g>
            ))}
            {coordinates.length > 0 && (
              <>
                <text className="sa-chart__date" x="36" y="235">{chartPoints[0].month || 'Earlier'}</text>
                <text className="sa-chart__date sa-chart__date--end" x="584" y="235">{chartPoints.at(-1)?.month || 'Latest'}</text>
              </>
            )}
          </svg>
          <div className="sa-chart__latest">
            <span>Latest score</span>
            <strong>{latest?.toFixed(0)}<small> / 100</small></strong>
          </div>
        </>
      ) : (
        <div className="sa-chart__empty">
          <Activity size={20} />
          <span>{points === null ? 'Risk trend is currently unavailable.' : 'Trend data will appear when risk scores are recorded.'}</span>
        </div>
      )}
    </div>
  );
}

function OrganizationRoster({ organizations }: { organizations: AdminOrganizationOption[] | null }) {
  const entries = organizations?.slice(0, 5) ?? [];
  return (
    <article className="sa-panel sa-organizations" aria-labelledby="sa-organizations-title">
      <header className="sa-panel__header">
        <div className="sa-panel__title">
          <span className="sa-panel__icon"><Building2 size={17} /></span>
          <div>
            <h2 id="sa-organizations-title">Organizations</h2>
            <p>{organizations === null ? 'Platform directory' : `${organizations.length} on the platform`}</p>
          </div>
        </div>
        <Link className="sa-panel__link" to="/organisations/org">View all <span aria-hidden="true">→</span></Link>
      </header>
      <div className="sa-org-list">
        {organizations === null ? (
          <div className="sa-org-empty"><CircleHelp size={17} /><span>Organization list is unavailable.</span></div>
        ) : entries.length ? entries.map((organization, index) => {
          const contents = (
            <>
              <span className="sa-org-list__index">{String(index + 1).padStart(2, '0')}</span>
              <span className="sa-org-list__mark">{organization.name.trim().charAt(0).toUpperCase() || 'O'}</span>
              <span className="sa-org-list__copy">
                <strong>{organization.name || 'Unnamed organization'}</strong>
                <small>{organization.region || 'Region not specified'}</small>
              </span>
              <span className="sa-org-list__arrow" aria-hidden="true">↗</span>
            </>
          );
          return organization.id ? (
            <Link className="sa-org-row" key={organization.id} to={`/organisations/org/${encodeURIComponent(organization.id)}`}>
              {contents}
            </Link>
          ) : (
            <div className="sa-org-row" key={`${organization.name}-${index}`}>{contents}</div>
          );
        }) : (
          <div className="sa-org-empty"><Building2 size={17} /><span>No organizations have been added yet.</span></div>
        )}
      </div>
    </article>
  );
}

function StatCard({
  label, hint, value, icon: Icon, scope, index,
}: {
  label: string;
  hint: string;
  value: number | null;
  icon: typeof Building2;
  scope: 'global' | 'workspace';
  index: number;
}) {
  return (
    <article className="sa-stat-card" style={{ animationDelay: `${index * 90}ms` }}>
      <div className="sa-stat-card__top">
        <span className="sa-stat-card__icon"><Icon size={18} strokeWidth={1.8} /></span>
        <span className="sa-trend">
          {scope === 'workspace' ? <Activity size={13} /> : <Globe2 size={13} />}
          {scope === 'workspace' ? 'Workspace' : 'Global'}
        </span>
      </div>
      <div className="sa-stat-card__value"><Odometer value={value} label={label} /></div>
      <div className="sa-stat-card__bottom">
        <span>{label}</span>
        <small>{hint}</small>
      </div>
      <span className="sa-stat-card__spark" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></span>
    </article>
  );
}

export function SuperAdminDashboard() {
  const adminToken = useAuthStore((state) => state.adminToken);
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const adminName = useMemo(() => getAdminName(adminToken), [adminToken]);
  const greeting = useTypedGreeting(`${greetingForHour(new Date().getHours())}, ${adminName}`);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const load = async () => {
      const results = await Promise.allSettled([
        listAdminOrganizations(),
        listAllAdminEmployees(),
        campaignsApiReal.list(),
        apiClient.get<DashboardEvents>('/api/dashboard', getAppToken),
        getRiskTrend(),
      ] as const);
      if (cancelled) return;

      const [organizations, employees, campaigns, dashboard, riskTrend] = results;
      const errors = results.flatMap((result, index) => {
        if (result.status === 'fulfilled') return [];
        const sources = ['organizations', 'employees', 'campaigns', 'activity', 'risk trend'];
        const detail = result.reason instanceof Error ? result.reason.message : 'Request failed.';
        return [`${sources[index]}: ${detail}`];
      });
      const campaignRows = campaigns.status === 'fulfilled' ? campaigns.value : [];
      const eventCount = dashboard.status === 'fulfilled' ? dashboard.value.events?.total : undefined;

      setSnapshot({
        organizations: organizations.status === 'fulfilled' ? organizations.value : null,
        employees: employees.status === 'fulfilled' ? employees.value.length : null,
        activeCampaigns: campaigns.status === 'fulfilled'
          ? campaignRows.filter((campaign) => campaign.status === 'running').length
          : null,
        events: typeof eventCount === 'number' && Number.isFinite(eventCount) ? eventCount : null,
        riskTrend: riskTrend.status === 'fulfilled' ? riskTrend.value : null,
        campaigns: campaignRows,
        errors,
      });
      setUpdatedAt(new Date());
      setLoading(false);
    };

    void load();
    return () => { cancelled = true; };
  }, [refreshKey]);

  const signals = useMemo<DashboardSignal[]>(() => {
    const result: DashboardSignal[] = [];
    if (snapshot.organizations !== null) {
      result.push({
        id: 'organizations',
        title: 'Platform footprint',
        detail: `${snapshot.organizations.length.toLocaleString()} organizations connected`,
        icon: Globe2,
      });
    }
    if (snapshot.activeCampaigns !== null) {
      result.push({
        id: 'campaigns',
        title: 'Campaign operations',
        detail: `${snapshot.activeCampaigns.toLocaleString()} active in the selected workspace`,
        icon: Activity,
      });
    }
    if (snapshot.events !== null) {
      result.push({
        id: 'events',
        title: 'Security activity',
        detail: `${snapshot.events.toLocaleString()} recorded events in the selected workspace`,
        icon: ShieldCheck,
      });
    }
    return result;
  }, [snapshot]);

  const visibleSignals = signals.filter((signal) => !dismissed.includes(signal.id));

  return (
    <main className="sa-dashboard">
      <section className="sa-hero" aria-labelledby="sa-greeting">
        <div className="sa-hero__art"><AmbientIntelligence /></div>
        <div className="sa-hero__content">
          <div className="sa-eyebrow"><span className="sa-live-dot" /> PLATFORM CONTROL CENTER <span className="sa-eyebrow__rule" /></div>
          <h1 id="sa-greeting" className="sa-hero__greeting">
            {greeting}<span className="sa-caret" aria-hidden="true" />
          </h1>
          <p className="sa-hero__subtitle">
            Welcome to your platform command center. Track organizational growth, people, and security signals in one clear view.
            Every live readout helps you spot change early and keep your teams moving with confidence.
          </p>
          <div className="sa-hero__meta">
            <span className="sa-status"><span /> Super admin session</span>
            <span className="sa-meta-divider" />
            <span>{updatedAt ? `Synced ${updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Preparing live data'}</span>
          </div>
        </div>
        <button className="sa-refresh" type="button" onClick={refresh} disabled={loading} aria-label="Refresh dashboard data">
          <RefreshCw size={16} className={loading ? 'sa-spin' : ''} />
          <span>{loading ? 'Syncing' : 'Refresh'}</span>
        </button>
        <div className="sa-hero__index" aria-hidden="true">01 / PLATFORM</div>
      </section>

      <div className="sa-section-heading">
        <div>
          <span className="sa-section-heading__overline">LIVE OVERVIEW</span>
          <h2>Platform pulse</h2>
        </div>
        <span className="sa-refresh-caption"><i className={loading ? 'is-syncing' : ''} />{loading ? 'Updating metrics' : 'Auto-synced on refresh'}</span>
      </div>

      <section className="sa-stat-grid" aria-label="Platform metrics">
        <StatCard label="Organizations" hint="Across the platform" value={snapshot.organizations?.length ?? null} icon={Building2} scope="global" index={0} />
        <StatCard label="Employees" hint="Across all organizations" value={snapshot.employees} icon={Users} scope="global" index={1} />
        <StatCard label="Active campaigns" hint="Selected workspace" value={snapshot.activeCampaigns} icon={Activity} scope="workspace" index={2} />
        <StatCard label="Security events" hint="Selected workspace" value={snapshot.events} icon={ShieldCheck} scope="workspace" index={3} />
      </section>

      <section className="sa-lower-grid">
        <article className="sa-panel sa-signals" aria-labelledby="sa-signals-title">
          <header className="sa-panel__header">
            <div className="sa-panel__title">
              <span className="sa-panel__icon"><Command size={17} /></span>
              <div><h2 id="sa-signals-title">Signal stack</h2><p>Live platform readouts</p></div>
            </div>
            <span className="sa-count">{visibleSignals.length.toString().padStart(2, '0')} signals</span>
          </header>
          <div className="sa-toast-stack" aria-live="polite">
            {visibleSignals.map((signal, index) => {
              const Icon = signal.icon;
              return (
                <article className="sa-toast" key={signal.id} style={{ animationDelay: `${index * 100}ms` }}>
                  <span className="sa-toast__index">0{index + 1}</span>
                  <span className="sa-toast__icon"><Icon size={17} /></span>
                  <span className="sa-toast__copy"><strong>{signal.title}</strong><span>{signal.detail}</span></span>
                  <button type="button" className="sa-toast__dismiss" onClick={() => setDismissed((items) => [...items, signal.id])} aria-label={`Dismiss ${signal.title}`}>
                    <X size={15} />
                  </button>
                </article>
              );
            })}
            {!visibleSignals.length && !snapshot.errors.length && (
              <div className="sa-empty"><CircleHelp size={18} /><span>No new signal cards. Refresh to check the latest data.</span></div>
            )}
          </div>
          {!!snapshot.errors.length && (
            <div className="sa-data-warning" role="status">
              <CircleHelp size={16} />
              <span>{snapshot.errors.length} data source{snapshot.errors.length === 1 ? '' : 's'} could not be loaded. Metrics show unavailable values where applicable.</span>
            </div>
          )}
          {signals.length > 0 && dismissed.length > 0 && (
            <button type="button" className="sa-reset-signals" onClick={() => setDismissed([])}>Restore dismissed signals</button>
          )}
        </article>

        <article className="sa-panel sa-quick-access" aria-labelledby="sa-access-title">
          <header className="sa-panel__header">
            <div className="sa-panel__title">
              <span className="sa-panel__icon"><LayoutDashboard size={17} /></span>
              <div><h2 id="sa-access-title">Command shortcuts</h2><p>Jump into your platform tools</p></div>
            </div>
            <span className="sa-panel__glyph" aria-hidden="true">↗</span>
          </header>
          <nav className="sa-shortcuts" aria-label="Super admin shortcuts">
            <Link to="/organisations/org" className="sa-shortcut">
              <span className="sa-shortcut__icon"><Building2 size={17} /></span>
              <span><strong>Organizations</strong><small>Manage platform tenants</small></span>
              <span className="sa-shortcut__arrow">↗</span>
            </Link>
            <Link to="/organisations/org-user" className="sa-shortcut">
              <span className="sa-shortcut__icon"><Users size={17} /></span>
              <span><strong>Organization users</strong><small>Review user access</small></span>
              <span className="sa-shortcut__arrow">↗</span>
            </Link>
            <Link to="/employees" className="sa-shortcut">
              <span className="sa-shortcut__icon"><Users size={17} /></span>
              <span><strong>Employees</strong><small>Browse people directory</small></span>
              <span className="sa-shortcut__arrow">↗</span>
            </Link>
            <Link to="/campaigns" className="sa-shortcut">
              <span className="sa-shortcut__icon"><Activity size={17} /></span>
              <span><strong>Campaigns</strong><small>Monitor simulations</small></span>
              <span className="sa-shortcut__arrow">↗</span>
            </Link>
          </nav>
          <div className="sa-panel__footer"><span><Globe2 size={14} /> Platform workspace</span><Link to="/reports">View reports <span aria-hidden="true">→</span></Link></div>
        </article>
      </section>
      <section className="sa-intelligence-grid" aria-label="Platform intelligence">
        <article className="sa-panel sa-risk-panel" aria-labelledby="sa-risk-title">
          <header className="sa-panel__header">
            <div className="sa-panel__title">
              <span className="sa-panel__icon"><Activity size={17} /></span>
              <div><h2 id="sa-risk-title">Human risk trajectory</h2><p>Average employee risk score · selected workspace</p></div>
            </div>
            <span className="sa-chart__live"><i />LIVE SIGNAL</span>
          </header>
          <RiskTrendChart points={snapshot.riskTrend} loading={loading} />
        </article>
        <OrganizationRoster organizations={snapshot.organizations} />
      </section>
      <p className="sa-footnote">{snapshot.campaigns.length ? `${snapshot.campaigns.length.toLocaleString()} campaigns available in the selected workspace.` : ''}</p>
    </main>
  );
}

export default SuperAdminDashboard;
