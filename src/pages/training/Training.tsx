import { useEffect, useState } from 'react';
import { PageHead } from '../../components/shell/PageHead';
import { useNavigate } from 'react-router-dom';

import {
  createTrainingModule,
  listTrainingModules,
  listTrainingEnrolments,
  recordTrainingCompletion,
  listCompletionsForEmployee,
  type TrainingModule,
  type TrainingEnrolment,
  type TrainingCompletion,
  type TrainingModuleFormValues,
} from '../../api/training/training.api';

import { useApiErrorHandler } from '../../hooks/useApiErrorHandler';
import { useToastFeedback } from '../../hooks/useToastFeedback';

import './Training.css';

// ─────────────────────────────────────────────────────────────
// Icons
// ─────────────────────────────────────────────────────────────

const Icon = {
  plus: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),

  settings: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 2.94-.08-.02a1.7 1.7 0 0 0-1.76.34l-.06.06h-3.4l-.06-.08a1.7 1.7 0 0 0-1.76-.34l-.08.02-1.7-2.94.06-.06A1.7 1.7 0 0 0 9.6 15l-.08-.06v-3.4l.08-.06a1.7 1.7 0 0 0-.34-1.76l-.06-.08 1.7-2.94.08.02a1.7 1.7 0 0 0 1.76-.34l.06-.06h3.4l.06.08a1.7 1.7 0 0 0 1.76.34l.08-.02 1.7 2.94-.06.08a1.7 1.7 0 0 0-.34 1.76l.08.06v3.4z" />
    </svg>
  ),

  eye: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),

  trash: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" />
    </svg>
  ),

  book: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
      <path d="M4 17a2.5 2.5 0 0 1 2.5-2.5H20" />
    </svg>
  ),

  check: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12 4 4L19 6" />
    </svg>
  ),

  clock: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  ),

  refresh: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 11a8 8 0 1 0-1.985 5.2" />
      <path d="M20 4v7h-7" />
    </svg>
  ),
};

// ─────────────────────────────────────────────────────────────
// Training card visual configuration
// ─────────────────────────────────────────────────────────────

const TRAINING_THEMES = [
  {
    background: 'linear-gradient(135deg, #142b50 0%, #245c91 55%, #42a5c8 100%)',
    accent: '#9de7ff',
    label: 'SECURITY AWARENESS',
  },
  {
    background: 'linear-gradient(135deg, #30205e 0%, #6444a5 55%, #a17bd8 100%)',
    accent: '#e0caff',
    label: 'LEARNING PROGRAM',
  },
  {
    background: 'linear-gradient(135deg, #164b45 0%, #16816f 55%, #55bba0 100%)',
    accent: '#b8ffe7',
    label: 'PROFESSIONAL DEVELOPMENT',
  },
  {
    background: 'linear-gradient(135deg, #59351e 0%, #a66a37 55%, #d6a15e 100%)',
    accent: '#ffe0ad',
    label: 'TRAINING & REMEDIATION',
  },
];

function getTrainingTheme(title: string) {
  const value = title.toLowerCase();

  if (value.includes('phish')) return TRAINING_THEMES[0];
  if (value.includes('password')) return TRAINING_THEMES[1];
  if (value.includes('privacy')) return TRAINING_THEMES[2];

  const index = title.split('').reduce(
    (total, char) => total + char.charCodeAt(0),
    0,
  ) % TRAINING_THEMES.length;

  return TRAINING_THEMES[index];
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

function getModuleLevel(module: TrainingModule): string {
  return (module as TrainingModule & { level?: string }).level || 'Beginner';
}

function getPassingMarks(module: TrainingModule): string {
  const value = (module as TrainingModule & {
    passingMarks?: number;
    passingScore?: number;
  }).passingMarks ??
    (module as TrainingModule & { passingScore?: number }).passingScore;

  return value != null ? `${value}%` : '—';
}

function getTotalSections(module: TrainingModule): number {
  const value = (module as TrainingModule & {
    totalSections?: number;
    sections?: unknown[];
    modules?: unknown[];
  });

  return value.totalSections ??
    value.sections?.length ??
    value.modules?.length ??
    0;
}

function formatDate(date: string) {
  return new Date(date).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

// ─────────────────────────────────────────────────────────────
// Status badge
// ─────────────────────────────────────────────────────────────

const STATUS_COLOURS: Record<string, { bg: string; fg: string }> = {
  pending: {
    bg: 'color-mix(in oklch,var(--ax-text-subtle) 15%,transparent)',
    fg: 'var(--ax-text-muted)',
  },
  in_progress: {
    bg: 'color-mix(in oklch,var(--ax-viz-cyan) 15%,transparent)',
    fg: 'var(--ax-viz-cyan)',
  },
  completed: {
    bg: 'color-mix(in oklch,var(--ax-viz-emerald) 15%,transparent)',
    fg: 'var(--ax-viz-emerald)',
  },
  overdue: {
    bg: 'color-mix(in oklch,var(--ax-danger-500) 15%,transparent)',
    fg: 'var(--ax-danger-500)',
  },
};

function StatusBadge({ status }: { status: string }) {
  const colour = STATUS_COLOURS[status] ?? STATUS_COLOURS.pending;

  const label = status
    .replace('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

  return (
    <span
      className="ax-training-status"
      style={{
        background: colour.bg,
        color: colour.fg,
      }}
    >
      <span className="ax-training-status__dot" />
      {label}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────
// Modal wrapper
// ─────────────────────────────────────────────────────────────

function ModalWrap({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="ax-training-modal-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Training card
// ─────────────────────────────────────────────────────────────

function TrainingCard({
  module,
  onConfigure,
  onPreview,
  onDelete,
}: {
  module: TrainingModule;
  onConfigure: () => void;
  onPreview: () => void;
  onDelete: () => void;
}) {
  const theme = getTrainingTheme(module.title);

  return (
    <article className="ax-training-card">
      <div
        className="ax-training-card__banner"
        style={{ background: theme.background }}
      >
        <div className="ax-training-card__banner-content">
          <span
            className="ax-training-card__eyebrow"
            style={{ color: theme.accent }}
          >
            {theme.label}
          </span>

          <div className="ax-training-card__banner-icon">
            {Icon.book}
          </div>
        </div>

        <div className="ax-training-card__banner-decoration ax-training-card__banner-decoration--one" />
        <div className="ax-training-card__banner-decoration ax-training-card__banner-decoration--two" />
      </div>

      <div className="ax-training-card__content">
        <div className="ax-training-card__heading">
          <div>
            <span className="ax-training-card__category">
              {module.category || 'General Training'}
            </span>

            <h3 className="ax-training-card__title">
              {module.title}
            </h3>
          </div>
        </div>

        <div className="ax-training-card__metadata">
          <div className="ax-training-card__meta">
            <span className="ax-training-card__meta-label">LEVEL</span>
            <span className="ax-training-card__meta-value">
              {getModuleLevel(module)}
            </span>
          </div>

          <div className="ax-training-card__meta">
            <span className="ax-training-card__meta-label">PASSING MARKS</span>
            <span className="ax-training-card__meta-value">
              {getPassingMarks(module)}
            </span>
          </div>

          <div className="ax-training-card__meta">
            <span className="ax-training-card__meta-label">TOTAL SECTIONS</span>
            <span className="ax-training-card__meta-value">
              {getTotalSections(module)}
            </span>
          </div>
        </div>

        <div className="ax-training-card__footer">
          <button
            type="button"
            className="ax-training-action ax-training-action--configure"
            onClick={onConfigure}
          >
            {Icon.settings}
            <span>Configure</span>
          </button>

          <button
            type="button"
            className="ax-training-action ax-training-action--preview"
            onClick={onPreview}
          >
            {Icon.eye}
            <span>Preview</span>
          </button>

          <button
            type="button"
            className="ax-training-action ax-training-action--delete"
            onClick={onDelete}
            aria-label={`Delete ${module.title}`}
            title="Delete training"
          >
            {Icon.trash}
          </button>
        </div>

        <div className="ax-training-card__date">
          Created {formatDate(module.createdAt)}
        </div>
      </div>
    </article>
  );
}

// ─────────────────────────────────────────────────────────────
// Create Module modal
// ─────────────────────────────────────────────────────────────

function CreateModuleModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (module: TrainingModule) => void;
}) {
  const EMPTY: TrainingModuleFormValues = {
    title: '',
    category: '',
    contentRef: '',
  };

  const [form, setForm] = useState<TrainingModuleFormValues>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useToastFeedback('', 'error');

  const set = <K extends keyof TrainingModuleFormValues>(
    key: K,
    value: TrainingModuleFormValues[K],
  ) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);

    try {
      onSave(await createTrainingModule(form));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to create training module.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalWrap onClose={onClose}>
      <div
        className="ax-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tm-modal-title"
        style={{
          width: '100%',
          maxWidth: 500,
          maxHeight: '90vh',
          overflowY: 'auto',
        }}
      >
        <div className="ax-card__header">
          <div className="ax-card__titles">
            <h2 className="ax-card__title" id="tm-modal-title">
              Create Training Module
            </h2>
          </div>

          <button
            type="button"
            className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <form onSubmit={submit}>
          <div
            className="ax-card__body"
            style={{
              display: 'grid',
              gap: 'var(--ax-space-4)',
            }}
          >
            <div className="ax-field">
              <label className="ax-label" htmlFor="tm-title">
                Title
              </label>

              <input
                id="tm-title"
                className="ax-input"
                value={form.title}
                placeholder="Enter training title"
                onChange={(event) => set('title', event.target.value)}
                required
              />

              <p className="ax-field__hint">
                To show this module on a campaign, its title must match
                the campaign name.
              </p>
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="tm-cat">
                Category
              </label>

              <input
                id="tm-cat"
                className="ax-input"
                value={form.category}
                placeholder="e.g. Phishing"
                onChange={(event) => set('category', event.target.value)}
                required
              />
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="tm-content-ref">
                Content reference
              </label>

              <input
                id="tm-content-ref"
                className="ax-input"
                value={form.contentRef}
                placeholder="YouTube, Vimeo, or direct video URL"
                onChange={(event) => set('contentRef', event.target.value)}
                required
              />

              <p className="ax-field__hint">
                The URL must be publicly playable or embeddable.
              </p>
            </div>

            {error && (
              <p role="alert" className="ax-field__error">
                {error}
              </p>
            )}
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
            >
              Cancel
            </button>

            <button
              type="submit"
              className={`ax-btn ax-btn--primary${saving ? ' is-loading' : ''}`}
              aria-busy={saving}
              disabled={saving}
            >
              <span className="ax-btn__spinner" aria-hidden="true" />
              <span className="ax-btn__label">
                Save module
              </span>
            </button>
          </div>
        </form>
      </div>
    </ModalWrap>
  );
}

// ─────────────────────────────────────────────────────────────
// Record Completion modal
// ─────────────────────────────────────────────────────────────

function RecordCompletionModal({
  modules,
  onClose,
  onSave,
}: {
  modules: TrainingModule[];
  onClose: () => void;
  onSave: (completion: TrainingCompletion) => void;
}) {
  const [employeeId, setEmployeeId] = useState('');
  const [moduleId, setModuleId] = useState(modules[0]?.id ?? '');
  const [score, setScore] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useToastFeedback('', 'error');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);

    try {
      onSave(
        await recordTrainingCompletion({
          employeeId,
          moduleId,
          score: score ? Number(score) : undefined,
        }),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to record completion.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalWrap onClose={onClose}>
      <div
        className="ax-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rc-modal-title"
        style={{
          width: '100%',
          maxWidth: 460,
          maxHeight: '90vh',
          overflowY: 'auto',
        }}
      >
        <div className="ax-card__header">
          <div className="ax-card__titles">
            <h2 className="ax-card__title" id="rc-modal-title">
              Record Completion
            </h2>
          </div>

          <button
            type="button"
            className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <form onSubmit={submit}>
          <div
            className="ax-card__body"
            style={{
              display: 'grid',
              gap: 'var(--ax-space-4)',
            }}
          >
            <div className="ax-field">
              <label className="ax-label" htmlFor="rc-emp">
                Employee ID
              </label>

              <input
                id="rc-emp"
                className="ax-input"
                placeholder="e.g. EMP-1001"
                value={employeeId}
                onChange={(event) => setEmployeeId(event.target.value)}
                required
              />
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="rc-mod">
                Module
              </label>

              <select
                id="rc-mod"
                className="ax-select"
                value={moduleId}
                onChange={(event) => setModuleId(event.target.value)}
              >
                {modules.map((module) => (
                  <option key={module.id} value={module.id}>
                    {module.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="rc-score">
                Quiz score (optional)
              </label>

              <input
                id="rc-score"
                className="ax-input"
                type="number"
                min={0}
                max={100}
                placeholder="0–100"
                value={score}
                onChange={(event) => setScore(event.target.value)}
              />
            </div>

            {error && (
              <p role="alert" className="ax-field__error">
                {error}
              </p>
            )}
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
            >
              Cancel
            </button>

            <button
              type="submit"
              className={`ax-btn ax-btn--primary${saving ? ' is-loading' : ''}`}
              disabled={saving}
              aria-busy={saving}
            >
              <span className="ax-btn__spinner" aria-hidden="true" />
              <span className="ax-btn__label">Record</span>
            </button>
          </div>
        </form>
      </div>
    </ModalWrap>
  );
}

// ─────────────────────────────────────────────────────────────
// Employee history modal
// ─────────────────────────────────────────────────────────────

function EmployeeHistoryModal({
  employeeId,
  onClose,
}: {
  employeeId: string;
  onClose: () => void;
}) {
  const [completions, setCompletions] = useState<TrainingCompletion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listCompletionsForEmployee(employeeId)
      .then(setCompletions)
      .finally(() => setLoading(false));
  }, [employeeId]);

  return (
    <ModalWrap onClose={onClose}>
      <div
        className="ax-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="eh-modal-title"
        style={{
          width: '100%',
          maxWidth: 560,
          maxHeight: '90vh',
          overflowY: 'auto',
        }}
      >
        <div className="ax-card__header">
          <div className="ax-card__titles">
            <h2 className="ax-card__title" id="eh-modal-title">
              Completion History
            </h2>

            <p className="ax-card__subtitle">
              {employeeId}
            </p>
          </div>

          <button
            type="button"
            className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="ax-card__body">
          {loading ? (
            <div className="ax-training-empty">
              Loading history…
            </div>
          ) : completions.length === 0 ? (
            <div className="ax-training-empty">
              No completions recorded for this employee.
            </div>
          ) : (
            <div className="ax-table-wrap">
              <table className="ax-table ax-table--hover">
                <thead className="ax-table__head">
                  <tr>
                    <th className="ax-table__th">Module</th>
                    <th className="ax-table__th">Completed</th>
                    <th className="ax-table__th">Score</th>
                  </tr>
                </thead>

                <tbody>
                  {completions.map((completion) => (
                    <tr key={completion.id} className="ax-table__row">
                      <td className="ax-table__td">
                        {completion.moduleTitle || completion.moduleId}
                      </td>

                      <td className="ax-table__td">
                        {formatDate(completion.completedAt)}
                      </td>

                      <td className="ax-table__td">
                        {completion.score != null
                          ? `${completion.score}%`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </ModalWrap>
  );
}

// ─────────────────────────────────────────────────────────────
// Main Training page
// ─────────────────────────────────────────────────────────────

type Tab = 'modules' | 'enrolments' | 'completions';

type Modal =
  | 'create-module'
  | 'record-completion'
  | { history: string }
  | null;

export function Training() {
  const navigate = useNavigate();

  const [tab, setTab] = useState<Tab>('modules');
  const [modal, setModal] = useState<Modal>(null);

  const [modules, setModules] = useState<TrainingModule[]>([]);
  const [modLoading, setModLoading] = useState(true);

  const [enrolments, setEnrolments] = useState<TrainingEnrolment[]>([]);
  const [enrolLoading, setEnrolLoading] = useState(true);

  const [searchEmpId, setSearchEmpId] = useState('');
  const [completions, setCompletions] = useState<TrainingCompletion[]>([]);
  const [compLoading, setCompLoading] = useState(false);
  const [compSearched, setCompSearched] = useState(false);

  const [loadError, setLoadError] = useToastFeedback('', 'error');

  const handleApiError = useApiErrorHandler();

  useEffect(() => {
    listTrainingModules()
      .then(setModules)
      .catch((error: unknown) => {
        setLoadError(
          handleApiError(error, 'Unable to load training modules.'),
        );
      })
      .finally(() => setModLoading(false));

    listTrainingEnrolments()
      .then(setEnrolments)
      .catch((error: unknown) => {
        setLoadError(
          handleApiError(error, 'Unable to load enrolments.'),
        );
      })
      .finally(() => setEnrolLoading(false));

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onModuleSaved(module: TrainingModule) {
    setModules((previous) => [module, ...previous]);
    setModal(null);
  }

  function onCompletionRecorded(completion: TrainingCompletion) {
    setCompletions((previous) => [completion, ...previous]);
    setModal(null);
    setCompSearched(true);
  }

  async function searchCompletions(event: React.FormEvent) {
    event.preventDefault();

    if (!searchEmpId.trim()) return;

    setCompLoading(true);
    setCompSearched(true);

    try {
      setCompletions(
        await listCompletionsForEmployee(searchEmpId.trim()),
      );
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to load training completions.',
      );
    } finally {
      setCompLoading(false);
    }
  }

  function configureModule(module: TrainingModule) {
    navigate(`/training/edit/${module.id}`, {
      state: { module },
    });
  }

  function previewModule(module: TrainingModule) {
    navigate(`/training/preview/${module.id}`, {
      state: { module },
    });
  }

  function deleteModule(module: TrainingModule) {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${module.title}"?`,
    );

    if (!confirmed) return;

    // Connect this action to your deleteTrainingModule API function.
    // The module is deliberately not removed locally until the server
    // confirms successful deletion.
    window.alert(
      'Connect the deleteTrainingModule API endpoint to complete this action.',
    );
  }

  const pendingCount = enrolments.filter(
    (item) =>
      item.status === 'pending' || item.status === 'in_progress',
  ).length;

  const doneCount = enrolments.filter(
    (item) => item.status === 'completed',
  ).length;

  return (
    <>
      {modal === 'create-module' && (
        <CreateModuleModal
          onClose={() => setModal(null)}
          onSave={onModuleSaved}
        />
      )}

      {modal === 'record-completion' && (
        <RecordCompletionModal
          modules={modules}
          onClose={() => setModal(null)}
          onSave={onCompletionRecorded}
        />
      )}

      {modal !== null &&
        typeof modal === 'object' &&
        'history' in modal && (
          <EmployeeHistoryModal
            employeeId={modal.history}
            onClose={() => setModal(null)}
          />
        )}

      <PageHead
        title="Training & Remediation"
        subtitle="Manage security awareness modules, track enrolments and record completions."
        actions={
          <>
            {tab === 'modules' && (
              <button
                type="button"
                className="ax-btn ax-btn--primary"
                onClick={() => navigate('/training/new')}
              >
                {Icon.plus}
                <span className="ax-btn__label">New Training</span>
              </button>
            )}

            {tab === 'completions' && (
              <button
                type="button"
                className="ax-btn ax-btn--primary"
                onClick={() => setModal('record-completion')}
              >
                {Icon.check}
                <span className="ax-btn__label">
                  Record Completion
                </span>
              </button>
            )}
          </>
        }
      />

      {loadError && (
        <div role="alert" className="ax-alert ax-alert--danger">
          <p className="ax-alert__message">{loadError}</p>
        </div>
      )}

      {/* KPI Cards */}

      <div className="ax-training-kpis">
        <div className="ax-card ax-kpi">
          <div className="ax-card__body">
            <div className="ax-kpi__label">Total Training</div>
            <div className="ax-kpi__value ax-num">
              {modules.length}
            </div>
          </div>
        </div>

        <div className="ax-card ax-kpi">
          <div className="ax-card__body">
            <div className="ax-kpi__label">Pending / Active</div>
            <div className="ax-kpi__value ax-num">
              {pendingCount}
            </div>
          </div>
        </div>

        <div className="ax-card ax-kpi">
          <div className="ax-card__body">
            <div className="ax-kpi__label">Completed</div>
            <div className="ax-kpi__value ax-num">
              {doneCount}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}

      <div className="ax-dash-grid">
        <div
          className="ax-card ax-col--12"
          style={{ minInlineSize: 0 }}
        >
          <div className="ax-card__header ax-training-tabs-header">
            <div role="tablist" className="ax-training-tabs">
              {(['modules', 'enrolments', 'completions'] as Tab[]).map(
                (item) => (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    aria-selected={tab === item}
                    onClick={() => setTab(item)}
                    className={`ax-training-tab ${
                      tab === item ? 'is-active' : ''
                    }`}
                  >
                    {item === 'modules'
                      ? 'Training Modules'
                      : item === 'enrolments'
                        ? 'Enrolments'
                        : 'Completions'}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Modules Card View */}

          {tab === 'modules' && (
            <div className="ax-training-module-panel" role="tabpanel">
              {modLoading ? (
                <div className="ax-training-grid">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <div
                      className="ax-training-skeleton"
                      key={index}
                    >
                      <div className="ax-training-skeleton__banner" />
                      <div className="ax-training-skeleton__body">
                        <span />
                        <span />
                        <span />
                      </div>
                    </div>
                  ))}
                </div>
              ) : modules.length === 0 ? (
                <div className="ax-training-empty-state">
                  <div className="ax-training-empty-state__icon">
                    {Icon.book}
                  </div>

                  <h3>No training modules yet</h3>

                  <p>
                    Create your first training program to get started.
                  </p>

                  <button
                    type="button"
                    className="ax-btn ax-btn--primary"
                    onClick={() => navigate('/training/new')}
                  >
                    {Icon.plus}
                    <span className="ax-btn__label">
                      Create Training
                    </span>
                  </button>
                </div>
              ) : (
                <div className="ax-training-grid">
                  {modules.map((module) => (
                    <TrainingCard
                      key={module.id}
                      module={module}
                      onConfigure={() => configureModule(module)}
                      onPreview={() => previewModule(module)}
                      onDelete={() => deleteModule(module)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Enrolments */}

          {tab === 'enrolments' && (
            <div className="ax-table-wrap">
              <table className="ax-table ax-table--hover">
                <thead className="ax-table__head">
                  <tr>
                    <th className="ax-table__th">Employee</th>
                    <th className="ax-table__th">Module</th>
                    <th className="ax-table__th">Status</th>
                    <th className="ax-table__th">Enrolled</th>
                    <th className="ax-table__th">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {enrolLoading ? (
                    <tr className="ax-table__row">
                      <td className="ax-table__td" colSpan={5}>
                        Loading enrolments…
                      </td>
                    </tr>
                  ) : enrolments.length === 0 ? (
                    <tr className="ax-table__row">
                      <td
                        className="ax-table__td"
                        colSpan={5}
                        style={{ textAlign: 'center', padding: 40 }}
                      >
                        No enrolments found.
                      </td>
                    </tr>
                  ) : (
                    enrolments.map((enrolment) => (
                      <tr
                        key={enrolment.id}
                        className="ax-table__row"
                      >
                        <td className="ax-table__td">
                          <div className="ax-training-table-primary">
                            {enrolment.employeeName ||
                              enrolment.employeeId}
                          </div>

                          <div className="ax-training-table-secondary">
                            {enrolment.employeeEmail}
                          </div>
                        </td>

                        <td className="ax-table__td">
                          {enrolment.moduleTitle ||
                            enrolment.moduleId}
                        </td>

                        <td className="ax-table__td">
                          <StatusBadge status={enrolment.status} />
                        </td>

                        <td className="ax-table__td">
                          {formatDate(enrolment.enrolledAt)}
                        </td>

                        <td className="ax-table__td">
                          <button
                            type="button"
                            className="ax-btn ax-btn--ghost ax-btn--sm"
                            onClick={() =>
                              setModal({
                                history: enrolment.employeeId,
                              })
                            }
                          >
                            {Icon.clock}
                            <span className="ax-btn__label">
                              History
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Completions */}

          {tab === 'completions' && (
            <div role="tabpanel">
              <div className="ax-card__body ax-training-search">
                <form
                  onSubmit={searchCompletions}
                  className="ax-training-search__form"
                >
                  <div className="ax-field">
                    <label
                      className="ax-label"
                      htmlFor="comp-empid"
                    >
                      Employee ID
                    </label>

                    <input
                      id="comp-empid"
                      className="ax-input"
                      placeholder="e.g. EMP-1001"
                      value={searchEmpId}
                      onChange={(event) =>
                        setSearchEmpId(event.target.value)
                      }
                    />
                  </div>

                  <button
                    type="submit"
                    className={`ax-btn ax-btn--primary ${
                      compLoading ? 'is-loading' : ''
                    }`}
                    disabled={compLoading}
                  >
                    <span className="ax-btn__spinner" />
                    {Icon.refresh}
                    <span className="ax-btn__label">Fetch</span>
                  </button>
                </form>
              </div>

              <div className="ax-table-wrap">
                <table className="ax-table ax-table--hover">
                  <thead className="ax-table__head">
                    <tr>
                      <th className="ax-table__th">Module</th>
                      <th className="ax-table__th">Employee ID</th>
                      <th className="ax-table__th">Completed</th>
                      <th className="ax-table__th">Score</th>
                    </tr>
                  </thead>

                  <tbody>
                    {compLoading ? (
                      <tr className="ax-table__row">
                        <td className="ax-table__td" colSpan={4}>
                          Loading completions…
                        </td>
                      </tr>
                    ) : !compSearched ? (
                      <tr className="ax-table__row">
                        <td
                          className="ax-table__td"
                          colSpan={4}
                          style={{
                            textAlign: 'center',
                            padding: 40,
                          }}
                        >
                          Enter an employee ID to load completions.
                        </td>
                      </tr>
                    ) : completions.length === 0 ? (
                      <tr className="ax-table__row">
                        <td
                          className="ax-table__td"
                          colSpan={4}
                          style={{
                            textAlign: 'center',
                            padding: 40,
                          }}
                        >
                          No completions found for {searchEmpId}.
                        </td>
                      </tr>
                    ) : (
                      completions.map((completion) => (
                        <tr
                          key={completion.id}
                          className="ax-table__row"
                        >
                          <td className="ax-table__td">
                            {completion.moduleTitle ||
                              completion.moduleId}
                          </td>

                          <td className="ax-table__td">
                            {completion.employeeId}
                          </td>

                          <td className="ax-table__td">
                            {formatDate(completion.completedAt)}
                          </td>

                          <td className="ax-table__td">
                            {completion.score != null
                              ? `${completion.score}%`
                              : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export default Training;