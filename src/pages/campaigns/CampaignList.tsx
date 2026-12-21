import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHead } from '../../components/shell/PageHead';
import { useCampaignStore } from '../../stores/campaign.store';
import type { Campaign, CampaignStatus } from '../../features/campaigns/types';
import { CampaignTable, ConfirmDialog } from '../../features/campaigns/components';
import { ApiError } from '../../api/client';
import { useToastFeedback } from '../../hooks/useToastFeedback';

export function CampaignList() {
  const navigate = useNavigate();

  const {
    campaigns,
    templates,
    load,
    isLoading,
    dispatchCampaign,
    deleteCampaign,
  } = useCampaignStore();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<CampaignStatus | 'all'>('all');
  const [templateId, setTemplateId] = useState('all');

  const [dispatchTarget, setDispatchTarget] = useState<Campaign | null>(null);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchError, setDispatchError] = useToastFeedback('', 'error');

  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useToastFeedback('', 'error');

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => campaigns.filter((campaign) => {
    const matchesSearch = campaign.name
      .toLowerCase()
      .includes(search.toLowerCase());

    const matchesStatus =
      status === 'all' || campaign.status === status;

    const matchesTemplate =
      templateId === 'all' || campaign.templateId === templateId;

    return matchesSearch && matchesStatus && matchesTemplate;
  }), [campaigns, search, status, templateId]);

  const handleDispatch = async () => {
    if (!dispatchTarget) return;

    setDispatching(true);
    setDispatchError('');

    try {
      await dispatchCampaign(dispatchTarget.id);
      setDispatchTarget(null);
    } catch (err) {
      const responseMessage =
        err instanceof ApiError &&
        err.body &&
        typeof err.body === 'object' &&
        'message' in err.body
          ? err.body.message
          : undefined;

      setDispatchError(
        typeof responseMessage === 'string'
          ? responseMessage
          : Array.isArray(responseMessage)
            ? responseMessage.join(' ')
            : err instanceof Error
              ? err.message
              : 'Unable to dispatch campaign.',
      );

      await load();
    } finally {
      setDispatching(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;

    setDeleting(true);
    setDeleteError('');

    try {
      await deleteCampaign(deleteTarget.id);
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : 'Unable to delete campaign.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <style>{`
  /* =========================================
   CAMPAIGN TABLE HEADER
========================================= */

.campaign-table-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
  padding-block: var(--ax-space-5);
}

.campaign-table-filters {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.campaign-search {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 190px;
  max-width: 250px;
  height: 38px;
  padding-inline: 12px;
  border: 1px solid var(--ax-border);
  border-radius: 9px;
  background: var(--ax-surface);
  color: var(--ax-text-muted);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.campaign-search:focus-within {
  border-color: var(--ax-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ax-accent) 12%, transparent);
}

.campaign-search input {
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ax-text-strong);
  font: inherit;
  font-size: var(--ax-text-xs);
}

.campaign-search input::placeholder {
  color: var(--ax-text-muted);
}

.campaign-search input::-webkit-search-cancel-button {
  cursor: pointer;
}

.campaign-filter-select {
  width: auto;
  min-width: 135px;
  max-width: 175px;
  height: 38px;   
  font-size: var(--ax-text-xs);
}

.campaign-template-filter {
  min-width: 155px;
}

/* =========================================
   CAMPAIGN ACTION ICONS
========================================= */

.campaign-actions {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 7px;
  white-space: nowrap;
}

.campaign-icon-btn {
  position: relative;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--ax-border);
  border-radius: 9px;
  background: var(--ax-surface);
  color: var(--ax-text-muted);
  cursor: pointer;
  transition:
    transform 0.2s ease,
    border-color 0.2s ease,
    background 0.2s ease,
    color 0.2s ease,
    box-shadow 0.2s ease;
}

.campaign-icon-btn svg {
  transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.campaign-icon-btn:hover {
  transform: translateY(-2px);
  border-color: var(--ax-accent);
  background: color-mix(in srgb, var(--ax-accent) 8%, var(--ax-surface));
  color: var(--ax-accent);
  box-shadow: 0 5px 13px rgba(15, 23, 42, 0.08);
}

.campaign-icon-btn:hover svg {
  transform: scale(1.12);
}

/* Delete icon */

.campaign-icon-btn--delete:hover {
  border-color: var(--ax-danger);
  background: color-mix(in srgb, var(--ax-danger) 8%, var(--ax-surface));
  color: var(--ax-danger);
}

/* Keyboard accessibility */

.campaign-icon-btn:focus-visible {
  outline: 3px solid color-mix(in srgb, var(--ax-accent) 35%, transparent);
  outline-offset: 2px;
}

.campaign-icon-btn:active {
  transform: scale(0.94);
}

/* =========================================
   CAMPAIGN TABLE SKELETON
========================================= */

.campaign-skeleton-row td {
  padding-block: 17px;
}

.campaign-skeleton {
  position: relative;
  overflow: hidden;
  height: 11px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--ax-text-muted) 12%, var(--ax-surface));
}

.campaign-skeleton::after {
  position: absolute;
  inset: 0;
  content: "";
  transform: translateX(-100%);
  background: linear-gradient(
    90deg,
    transparent,
    color-mix(in srgb, var(--ax-text-strong) 9%, transparent),
    transparent
  );
  animation: campaign-skeleton-shimmer 1.5s ease-in-out infinite;
}

.campaign-skeleton--title {
  width: 145px;
  height: 13px;
  margin-bottom: 9px;
}

.campaign-skeleton--short {
  width: 75px;
  height: 9px;
  margin-top: 7px;
}

.campaign-skeleton--medium {
  width: 105px;
}

.campaign-skeleton--video {
  width: 155px;
  height: 45px;
  border-radius: 8px;
}

.campaign-skeleton--badge {
  width: 75px;
  height: 24px;
  border-radius: 20px;
}

.campaign-skeleton-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.campaign-skeleton--icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
}

@keyframes campaign-skeleton-shimmer {
  100% {
    transform: translateX(100%);
  }
}

/* =========================================
   EMPTY STATE
========================================= */

.campaign-empty-cell {
  padding: 55px 20px !important;
  text-align: center;
}

.campaign-empty-state h3 {
  margin: 0 0 8px;
  color: var(--ax-text-strong);
  font-size: var(--ax-text-base);
  font-weight: var(--ax-weight-semibold);
}

.campaign-empty-state p {
  margin: 0;
  color: var(--ax-text-muted);
  font-size: var(--ax-text-sm);
}

/* =========================================
   RESPONSIVE
========================================= */

@media (max-width: 900px) {
  .campaign-table-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .campaign-table-filters {
    width: 100%;
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  .campaign-search {
    flex: 1 1 220px;
    max-width: none;
  }
}

@media (max-width: 640px) {
  .campaign-table-filters {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .campaign-search {
    grid-column: 1 / -1;
    width: 100%;
    max-width: none;
  }

  .campaign-filter-select,
  .campaign-template-filter {
    width: 100%;
    min-width: 0;
    max-width: none;
  }

  .campaign-actions {
    gap: 5px;
  }

  .campaign-icon-btn {
    width: 32px;
    height: 32px;
  }
}

/* =========================================
   REDUCED MOTION
========================================= */

@media (prefers-reduced-motion: reduce) {
  .campaign-icon-btn,
  .campaign-icon-btn svg,
  .campaign-search,
  .campaign-skeleton::after {
    animation: none;
    transition: none;
  }
}
  `}</style>
      <PageHead
      title="Campaigns"
        subtitle="Plan, review, and control authorised phishing simulations."
        actions={
          <button
            type="button"
            className="ax-btn ax-btn--primary"
            onClick={() => navigate('/campaigns/new')}
          >
            Create Campaign
          </button>
        }
      />

      {deleteError && (
        <div role="alert" className="ax-alert ax-alert--danger">
          <p className="ax-alert__message">{deleteError}</p>
        </div>
      )}

      <div className="ax-dash-grid">
        <CampaignTable
          campaigns={filtered}
          templates={templates}
          loading={isLoading}
          search={search}
          status={status}
          templateId={templateId}
          onSearch={setSearch}
          onStatus={setStatus}
          onTemplate={setTemplateId}
          onView={(campaign) => navigate(`/campaigns/${campaign.id}`)}
          onDispatch={(campaign) => setDispatchTarget(campaign)}
          onDelete={setDeleteTarget}
        />
      </div>

      {dispatchTarget && (
        <ConfirmDialog
          title={`Dispatch "${dispatchTarget.name}"?`}
          body={
            dispatchError
              ? <span role="alert">{dispatchError}</span>
              : 'This will send phishing simulation emails to all eligible employees in your organisation. This action cannot be undone.'
          }
          confirmLabel={dispatching ? 'Dispatching…' : 'Dispatch campaign'}
          onCancel={() => setDispatchTarget(null)}
          onConfirm={() => void handleDispatch()}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={`Delete campaign "${deleteTarget.name}"?`}
          body="This permanently removes the campaign and its events, reports, risk scores, assessments, and training enrolments. Training completion records are retained."
          confirmLabel={deleting ? 'Deleting…' : 'Delete campaign'}
          onCancel={() => !deleting && setDeleteTarget(null)}
          onConfirm={() => void handleDelete()}
        />
      )}
    </>
  );
}

export default CampaignList;