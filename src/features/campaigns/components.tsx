import type { ReactNode } from 'react';
import type { Campaign, CampaignStatus, CampaignTemplate, CreateCampaignInput } from './types';
import { TrainingVideo } from './TrainingVideo';
import { Eye, Search, Trash2 } from 'lucide-react';

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const tone = status === 'completed' ? 'success' : status === 'cancelled' || status === 'failed' ? 'danger' : status === 'running' ? 'accent' : status === 'scheduled' ? 'warning' : 'neutral';
  return <span className={`ax-badge ax-badge--soft ax-badge--pill ax-badge--${tone}`}><span className="ax-badge__dot" />{status[0].toUpperCase() + status.slice(1)}</span>;
}

export function CampaignFilters({ search, status, templateId, templates, onSearch, onStatus, onTemplate }: { search: string; status: CampaignStatus | 'all'; templateId: string; templates: CampaignTemplate[]; onSearch: (value: string) => void; onStatus: (value: CampaignStatus | 'all') => void; onTemplate: (value: string) => void }) {
  return <div className="ax-cluster" style={{ gap: 'var(--ax-space-3)', flexWrap: 'wrap', marginBlockEnd: 'var(--ax-space-5)' }}>
    <div className="ax-field" style={{ minWidth: 220, flex: '1 1 260px' }}><label className="ax-label" htmlFor="campaign-search">Search campaigns</label><input id="campaign-search" className="ax-input" value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Search by name" /></div>
    <div className="ax-field"><label className="ax-label" htmlFor="campaign-status">Status</label><select id="campaign-status" className="ax-select" value={status} onChange={(event) => onStatus(event.target.value as CampaignStatus | 'all')}><option value="all">All statuses</option>{(['draft', 'scheduled', 'running', 'completed', 'cancelled', 'failed'] as CampaignStatus[]).map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></div>
    <div className="ax-field"><label className="ax-label" htmlFor="campaign-template">Template</label><select id="campaign-template" className="ax-select" value={templateId} onChange={(event) => onTemplate(event.target.value)}><option value="all">All templates</option>{templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}</select></div>
  </div>;
}

export function CampaignTable({
  campaigns,
  templates,
  loading = false,
  search,
  status,
  templateId,
  onSearch,
  onStatus,
  onTemplate,
  onView,
  onDispatch,
  onDelete,
}: {
  campaigns: Campaign[];
  templates: CampaignTemplate[];
  loading?: boolean;
  search: string;
  status: CampaignStatus | 'all';
  templateId: string;
  onSearch: (value: string) => void;
  onStatus: (value: CampaignStatus | 'all') => void;
  onTemplate: (value: string) => void;
  onView: (campaign: Campaign) => void;
  onDispatch?: (campaign: Campaign) => void;
  onDelete?: (campaign: Campaign) => void;
}) {
  const templateName = (id: string) =>
    templates.find((template) => template.id === id)?.name ?? id;

  const headings = [
    'Campaign',
    'Template',
    'Training video',
    'Target',
    'Scheduled',
    'Status',
    'Actions',
  ];

  return (

    <section
      className="ax-card ax-col--12 campaign-table-card"
      role="region"
      aria-label="Campaigns"
    >
      <div className="ax-card__header campaign-table-header">
        <div className="ax-card__titles">
          <h2 className="ax-card__title">Campaigns</h2>
          <p className="ax-card__subtitle">
            {loading
              ? 'Loading campaigns...'
              : `${campaigns.length} campaign${campaigns.length === 1 ? '' : 's'}`}
          </p>
        </div>

        <div className="campaign-table-filters">
          <div className="campaign-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search campaigns"
              value={search}
              onChange={(event) => onSearch(event.target.value)}
              placeholder="Search campaigns..."
            />
          </div>

          <select
            className="ax-select campaign-filter-select"
            aria-label="Filter by status"
            value={status}
            onChange={(event) =>
              onStatus(event.target.value as CampaignStatus | 'all')
            }
          >
            <option value="all">All statuses</option>
            {(
              [
                'draft',
                'scheduled',
                'running',
                'completed',
                'cancelled',
                'failed',
              ] as CampaignStatus[]
            ).map((value) => (
              <option key={value} value={value}>
                {value[0].toUpperCase() + value.slice(1)}
              </option>
            ))}
          </select>

          <select
            className="ax-select campaign-filter-select campaign-template-filter"
            aria-label="Filter by template"
            value={templateId}
            onChange={(event) => onTemplate(event.target.value)}
          >
            <option value="all">All templates</option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="ax-table-wrap campaign-table-wrap">
        <table className="ax-table ax-table--hover campaign-table">
          <thead className="ax-table__head">
            <tr>
              {headings.map((heading) => (
                <th className="ax-table__th" scope="col" key={heading}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, index) => (
                <tr className="ax-table__row campaign-skeleton-row" key={index}>
                  <td className="ax-table__td">
                    <div className="campaign-skeleton campaign-skeleton--title" />
                    <div className="campaign-skeleton campaign-skeleton--short" />
                  </td>
                  <td className="ax-table__td">
                    <div className="campaign-skeleton campaign-skeleton--medium" />
                  </td>
                  <td className="ax-table__td">
                    <div className="campaign-skeleton campaign-skeleton--video" />
                  </td>
                  <td className="ax-table__td">
                    <div className="campaign-skeleton campaign-skeleton--medium" />
                    <div className="campaign-skeleton campaign-skeleton--short" />
                  </td>
                  <td className="ax-table__td">
                    <div className="campaign-skeleton campaign-skeleton--medium" />
                  </td>
                  <td className="ax-table__td">
                    <div className="campaign-skeleton campaign-skeleton--badge" />
                  </td>
                  <td className="ax-table__td">
                    <div className="campaign-skeleton-actions">
                      <div className="campaign-skeleton campaign-skeleton--icon" />
                      <div className="campaign-skeleton campaign-skeleton--icon" />
                    </div>
                  </td>
                </tr>
              ))
            ) : campaigns.length === 0 ? (
              <tr>
                <td colSpan={7} className="campaign-empty-cell">
                  <div className="campaign-empty-state">
                    <h3>No campaigns found</h3>
                    <p>
                      {search || status !== 'all' || templateId !== 'all'
                        ? 'Try adjusting your search or filters.'
                        : 'Create your first campaign to get started.'}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              campaigns.map((campaign) => (
                <tr className="ax-table__row" key={campaign.id}>
                  <td className="ax-table__td">
                    <div
                      style={{
                        fontWeight: 'var(--ax-weight-medium)',
                        color: 'var(--ax-text-strong)',
                      }}
                    >
                      {campaign.name}
                    </div>
                  </td>

                  <td className="ax-table__td">
                    {templateName(campaign.templateId)}
                  </td>

                  <td className="ax-table__td" style={{ minWidth: 220 }}>
                    {campaign.trainingVideo?.contentRef ? (
                      <div
                        style={{
                          display: 'grid',
                          gap: 'var(--ax-space-2)',
                        }}
                      >
                        <span
                          style={{
                            color: 'var(--ax-text-strong)',
                            fontSize: 'var(--ax-text-xs)',
                          }}
                        >
                          {campaign.trainingVideo.name}
                        </span>

                        <TrainingVideo
                          contentRef={campaign.trainingVideo.contentRef}
                          title={campaign.trainingVideo.name}
                          maxWidth={220}
                        />
                      </div>
                    ) : (
                      <span
                        style={{
                          color: 'var(--ax-text-muted)',
                          fontSize: 'var(--ax-text-xs)',
                        }}
                      >
                        No matching training video
                      </span>
                    )}
                  </td>

                  <td className="ax-table__td">
                    {campaign.targeting.targetSegment}
                    <br />
                    <span
                      style={{
                        color: 'var(--ax-text-muted)',
                        fontSize: 'var(--ax-text-xs)',
                      }}
                    >
                      {campaign.targeting.targetMode}
                      {campaign.targeting.targetSamplePercent
                        ? ` · ${campaign.targeting.targetSamplePercent}%`
                        : ''}
                    </span>
                  </td>

                  <td className="ax-table__td">
                    {campaign.scheduledAt
                      ? new Date(campaign.scheduledAt).toLocaleString()
                      : 'Immediate'}
                  </td>

                  <td className="ax-table__td">
                    <CampaignStatusBadge status={campaign.status} />
                    {campaign.failureReason && (
                      <p
                        title={campaign.failureReason}
                        aria-label={`Campaign failure reason: ${campaign.failureReason}`}
                        style={{
                          maxWidth: 220,
                          margin: 'var(--ax-space-2) 0 0',
                          overflow: 'hidden',
                          color: 'var(--ax-danger-500)',
                          fontSize: 'var(--ax-text-xs)',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {campaign.failureReason}
                      </p>
                    )}
                  </td>

                  <td className="ax-table__td">
                    <div className="campaign-actions">
                      {(campaign.status === 'draft' ||
                        campaign.status === 'scheduled' ||
                        campaign.status === 'failed') &&
                        onDispatch && (
                          <button
                            type="button"
                            className="ax-btn ax-btn--primary ax-btn--sm"
                            aria-label={
                              campaign.status === 'failed'
                                ? `Retry ${campaign.name}`
                                : `Dispatch ${campaign.name}`
                            }
                            title={
                              campaign.status === 'failed'
                                ? 'Retry campaign'
                                : 'Dispatch campaign'
                            }
                            onClick={() => onDispatch(campaign)}
                          >
                            {campaign.status === 'failed' ? 'Retry' : 'Dispatch'}
                          </button>
                        )}

                      <button
                        type="button"
                        className="campaign-icon-btn"
                        aria-label={`Open ${campaign.name}`}
                        title="Open campaign"
                        onClick={() => onView(campaign)}
                      >
                        <Eye size={17} strokeWidth={1.9} />
                      </button>

                      {(campaign.status === 'draft' ||
                        campaign.status === 'failed' ||
                        campaign.status === 'completed') &&
                        onDelete && (
                          <button
                            type="button"
                            className="campaign-icon-btn campaign-icon-btn--delete"
                            aria-label={`Delete ${campaign.name}`}
                            title="Delete campaign"
                            onClick={() => onDelete(campaign)}
                          >
                            <Trash2
                             size={17} strokeWidth={1.9} />
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function CampaignReview({ input }: { input: CreateCampaignInput }) {
  return <section className="ax-card" role="region" aria-label="Campaign review"><div className="ax-card__header"><div className="ax-card__titles"><span className="ax-card__eyebrow">Review</span><h2 className="ax-card__title">Campaign configuration</h2></div></div><dl className="ax-card__body" style={{ display: 'grid', gap: 'var(--ax-space-3)', margin: 0 }}>{[['Name', input.name], ['Target mode', input.targetMode], ['Target segment', input.targetSegment], ['Sample', input.targetSamplePercent === null ? 'Not set' : `${input.targetSamplePercent}%`], ['Stagger window', `${input.staggerWindowMinutes} minutes`], ['Schedule', input.scheduledAt ? new Date(input.scheduledAt).toLocaleString() : 'Send immediately']].map(([label, value]) => <div key={label} className="ax-cluster" style={{ justifyContent: 'space-between', gap: 'var(--ax-space-4)' }}><dt style={{ color: 'var(--ax-text-muted)' }}>{label}</dt><dd style={{ margin: 0, color: 'var(--ax-text-strong)' }}>{value}</dd></div>)}</dl></section>;
}

export function ConfirmDialog({ title, body, confirmLabel, onCancel, onConfirm }: { title: string; body: ReactNode; confirmLabel: string; onCancel: () => void; onConfirm: () => void }) {
  return <div role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onCancel()} style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'var(--ax-space-4)', background: 'rgba(15,18,25,.5)' }}><div className="ax-card" role="alertdialog" aria-modal="true" style={{ maxWidth: 460, width: '100%' }}><div className="ax-card__header"><h2 className="ax-card__title">{title}</h2></div><div className="ax-card__body"><p style={{ margin: 0, color: 'var(--ax-text-muted)' }}>{body}</p></div><div className="ax-card__footer ax-cluster" style={{ justifyContent: 'flex-end', gap: 'var(--ax-space-3)' }}><button type="button" className="ax-btn ax-btn--secondary" onClick={onCancel}>Keep</button><button type="button" className="ax-btn ax-btn--danger" onClick={onConfirm}>{confirmLabel}</button></div></div></div>;
}
