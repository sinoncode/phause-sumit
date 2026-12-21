import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHead } from '../../components/shell/PageHead';
import {
  listEmployees,
  listEmployeesForOrganization,
  createEmployee,
  importEmployeesCsv,
  updateEmployee as updateEmployeeApi,
  deleteEmployee as deleteEmployeeApi,
} from '../../api/employees/employees.api';
import {
  listAdminOrganizations,
  type AdminOrganizationOption,
} from '../../api/organisations/orgUsers.api';
import { organizationSmtpApi } from '../../api/organisations/smtp.api';
import { ApiError } from '../../api/client';
import { useApiErrorHandler } from '../../hooks/useApiErrorHandler';
import { useToastFeedback } from '../../hooks/useToastFeedback';
import { useAuthStore } from '../../stores/auth.store';
import { Building2, Edit, Eye, Trash2 } from 'lucide-react';

export type EmployeeSeniority =
  | 'junior'
  | 'mid'
  | 'senior'
  | 'lead'
  | 'critical';

export interface EmployeeRecord {
  id: string;
  organisationId: string;
  email: string;
  firstName: string;
  lastName: string;
  name: string;
  department: string;
  jobRole: string;
  seniority: EmployeeSeniority;
  hasConsent: boolean;
}

export interface EmployeeFormValues {
  email: string;
  firstName: string;
  lastName: string;
  department: string;
  jobRole: string;
  seniority: EmployeeSeniority;
  hasConsent: boolean;
}

const PAGE_SIZE = 10;

const SENIORITY_OPTIONS: Array<{
  value: EmployeeSeniority;
  label: string;
}> = [
  { value: 'junior', label: 'Junior' },
  { value: 'mid', label: 'Mid' },
  { value: 'senior', label: 'Senior' },
  { value: 'lead', label: 'Lead' },
  { value: 'critical', label: 'Critical' },
];

const SAMPLE_CSV = `email,name,department,seniority,hasConsent
bob@acme.com,Bob Jones,HR,junior,true
carol@acme.com,Carol White,IT,senior,true
dave@acme.com,Dave Brown,Finance,lead,true`;

const ICON_PLUS = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const ICON_UPLOAD = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
  </svg>
);

const ICON_CLOSE = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 6 12 12M18 6 6 18" />
  </svg>
);

const ICON_SEARCH = (
  <svg
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4-4" />
  </svg>
);

const ICON_CLEAR = (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="m18 6-12 12M6 6l12 12" />
  </svg>
);

function ConsentBadge({ value }: { value: boolean }) {
  return (
    <span
      className={`ax-badge ax-badge--soft ax-badge--pill ${
        value ? 'ax-badge--success' : 'ax-badge--warning'
      }`}
    >
      <span className="ax-badge__dot" />
      {value ? 'True' : 'False'}
    </span>
  );
}

function getResponseMessage(value: unknown): string | null {
  if (typeof value === 'string') {
    const message = value.trim();

    if (!message) return null;

    try {
      return getResponseMessage(JSON.parse(message));
    } catch {
      return /^(GET|POST|PUT|PATCH|DELETE)\s+\/.*(?:→|->)\s*\d+$/i.test(
        message,
      )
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

function getEmployeeErrorMessage(
  error: unknown,
  fallback: string,
  handleApiError: (error: unknown, fallback: string) => string,
): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return handleApiError(error, fallback);
    }

    return getResponseMessage(error.body) ?? fallback;
  }

  return error instanceof Error
    ? getResponseMessage(error.message) ?? fallback
    : fallback;
}

/* -------------------------------------------------------
   Loading Skeleton
------------------------------------------------------- */

function EmployeeTableSkeleton() {
  return (
    <>
      <style>
        {`
          @keyframes employeeSkeletonPulse {
            0% { opacity: .45; }
            50% { opacity: 1; }
            100% { opacity: .45; }
          }

          .employee-skeleton {
            display: block;
            height: 13px;
            border-radius: 6px;
            background: var(--ax-border, #e5e7eb);
            animation: employeeSkeletonPulse 1.4s ease-in-out infinite;
          }

          .employee-skeleton--email {
            width: 155px;
            max-width: 100%;
          }

          .employee-skeleton--name {
            width: 115px;
            max-width: 100%;
          }

          .employee-skeleton--department {
            width: 85px;
          }

          .employee-skeleton--badge {
            width: 65px;
            height: 23px;
            border-radius: 20px;
          }

          .employee-skeleton--action {
            width: 30px;
            height: 30px;
            border-radius: 8px;
          }

          .employee-skeleton-row td {
            padding-block: 18px;
          }

          @media (prefers-reduced-motion: reduce) {
            .employee-skeleton {
              animation: none;
            }
          }
        `}
      </style>

      <tbody aria-label="Loading employees">
        {Array.from({ length: 7 }).map((_, index) => (
          <tr key={index} className="employee-skeleton-row">
            <td className="ax-table__td">
              <span className="emp-skeleton emp-skeleton--email" />
            </td>

            <td className="ax-table__td">
              <span className="emp-skeleton emp-skeleton--name" />

            </td>

            <td className="ax-table__td">
              <span className="emp-skeleton emp-skeleton--department" />
            </td>

            <td className="ax-table__td">
              <span className="emp-skeleton emp-skeleton--badge" />
            </td>

            <td className="ax-table__td">
              <span className="emp-skeleton emp-skeleton--badge" />
            </td>

            <td className="ax-table__td">
              <div className="ax-cluster" style={{ gap: 8 }}>
                <span className="emp-skeleton emp-skeleton--action" />
                <span className="emp-skeleton emp-skeleton--action" />
                <span className="emp-skeleton emp-skeleton--action" />
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </>
  );
}

/* -------------------------------------------------------
   Employee Modal
------------------------------------------------------- */

function EmployeeModal({
  initial,
  title,
  onCancel,
  onSubmit,
}: {
  initial?: EmployeeFormValues;
  title: string;
  onCancel: () => void;
  onSubmit: (values: EmployeeFormValues) => void;
}) {
  const [form, setForm] = useState<EmployeeFormValues>(
    initial ?? {
      email: '',
      firstName: '',
      lastName: '',
      department: '',
      jobRole: '',
      seniority: 'mid',
      hasConsent: false,
    },
  );

  const set = <K extends keyof EmployeeFormValues>(
    key: K,
    value: EmployeeFormValues[K],
  ) => {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    onSubmit(form);
  };

  return (
    <div
      role="presentation"
      onMouseDown={(event) =>
        event.target === event.currentTarget && onCancel()
      }
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--ax-space-4)',
        background: 'rgba(15,18,25,.5)',
        backdropFilter: 'blur(4px)',
      }}
    >
      <div
        className="ax-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="employee-modal-title"
        style={{
          width: '100%',
          maxWidth: 520,
          maxHeight: '90vh',
          overflowY: 'auto',
        }}
      >
        <div className="ax-card__header">
          <div className="ax-card__titles">
            <h2 className="ax-card__title" id="employee-modal-title">
              {title}
            </h2>
          </div>

          <button
            type="button"
            className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
            aria-label="Close"
            onClick={onCancel}
          >
            {ICON_CLOSE}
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
              <label className="ax-label" htmlFor="employee-email">
                Email
              </label>
              <input
                id="employee-email"
                className="ax-input"
                type="email"
                value={form.email}
                onChange={(event) => set('email', event.target.value)}
                required
              />
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="employee-first-name">
                First name
              </label>
              <input
                id="employee-first-name"
                className="ax-input"
                autoComplete="given-name"
                value={form.firstName}
                onChange={(event) => set('firstName', event.target.value)}
                required
              />
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="employee-last-name">
                Last name
              </label>
              <input
                id="employee-last-name"
                className="ax-input"
                autoComplete="family-name"
                value={form.lastName}
                onChange={(event) => set('lastName', event.target.value)}
                required
              />
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="employee-department">
                Department
              </label>
              <input
                id="employee-department"
                className="ax-input"
                value={form.department}
                onChange={(event) => set('department', event.target.value)}
                required
              />
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="employee-job-role">
                Job role
              </label>
              <input
                id="employee-job-role"
                className="ax-input"
                value={form.jobRole}
                onChange={(event) => set('jobRole', event.target.value)}
                required
              />
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="employee-seniority">
                Seniority
              </label>
              <select
                id="employee-seniority"
                className="ax-select"
                value={form.seniority}
                onChange={(event) =>
                  set('seniority', event.target.value as EmployeeSeniority)
                }
              >
                {SENIORITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="ax-field">
              <label className="ax-label" htmlFor="employee-consent">
                Has consent
              </label>
              <select
                id="employee-consent"
                className="ax-select"
                value={String(form.hasConsent)}
                onChange={(event) =>
                  set('hasConsent', event.target.value === 'true')
                }
              >
                <option value="true">True</option>
                <option value="false">False</option>
              </select>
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
              onClick={onCancel}
            >
              Cancel
            </button>

            <button type="submit" className="ax-btn ax-btn--primary">
              Save employee
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* -------------------------------------------------------
   CSV Parser
------------------------------------------------------- */

function parseCsv(csv: string): EmployeeFormValues[] {
  const lines = csv.trim().split(/\r?\n/).filter(Boolean);

  if (lines.length < 2) {
    throw new Error(
      'The CSV must include a header and at least one employee.',
    );
  }

  const headers = lines[0].split(',').map((header) =>
    header.trim().toLowerCase(),
  );

  const required = [
    'email',
    'name',
    'department',
    'seniority',
    'hasconsent',
  ];

  if (required.some((header) => !headers.includes(header))) {
    throw new Error(
      'CSV headers must be email,name,department,seniority,hasConsent.',
    );
  }

  return lines.slice(1).map((line, index) => {
    const values = line.split(',').map((value) => value.trim());

    const row = Object.fromEntries(
      headers.map((header, valueIndex) => [
        header,
        values[valueIndex] ?? '',
      ]),
    );

    const seniority = row.seniority.toLowerCase() as EmployeeSeniority;

    if (
      !row.email ||
      !row.name ||
      !row.department ||
      !SENIORITY_OPTIONS.some((option) => option.value === seniority) ||
      !['true', 'false'].includes(row.hasconsent.toLowerCase())
    ) {
      throw new Error(`Invalid employee data on CSV row ${index + 2}.`);
    }

    const [firstName, ...lastNameParts] = row.name.trim().split(/\s+/);

    return {
      email: row.email,
      firstName,
      lastName: lastNameParts.join(' '),
      department: row.department,
      jobRole: '',
      seniority,
      hasConsent: row.hasconsent.toLowerCase() === 'true',
    };
  });
}

/* -------------------------------------------------------
   Main Employees Page
------------------------------------------------------- */

export function Employees() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [organizations, setOrganizations] = useState<
    AdminOrganizationOption[]
  >([]);

  const [filterOrgId, setFilterOrgId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const userRole = useAuthStore((state) => state.userRole);
  const isPlatformAdmin = userRole === 'admin';
  const organizationId = useAuthStore((state) => state.orgId);
  const [smtpStatus, setSmtpStatus] = useState<
    'checking' | 'configured' | 'missing' | 'error'
  >(isPlatformAdmin ? 'configured' : 'checking');
  const [smtpCheckError, setSmtpCheckError] = useState('');

  const [modal, setModal] = useState<
    'create' | 'import' | { edit: EmployeeRecord } | { view: EmployeeRecord } | null
  >(null);

  const [, setErrorToast] = useToastFeedback('', 'error');

  const [loading, setLoading] = useState(true);

  const fileInput = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | null>(null);

  const handleApiError = useApiErrorHandler();

  /* -------------------------------------------------------
     Toast
  ------------------------------------------------------- */

  const showErrorToast = (message: string) => {
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current);
    }

    setErrorToast(message);

    toastTimer.current = window.setTimeout(() => {
      setErrorToast('');
      toastTimer.current = null;
    }, 4000);
  };

  /* -------------------------------------------------------
     Load Employees
  ------------------------------------------------------- */

  useEffect(() => {
    let cancelled = false;

    setLoading(true);

    const loadEmployees = async () => {
      if (!isPlatformAdmin) {
        return {
          employees: await listEmployees(),
          organizations: [],
        };
      }

      const loadedOrganizations = await listAdminOrganizations();

      const employeesByOrganization = await Promise.all(
        loadedOrganizations.map((organization) =>
          listEmployeesForOrganization(organization.id),
        ),
      );

      return {
        employees: employeesByOrganization.flat(),
        organizations: loadedOrganizations,
      };
    };

    loadEmployees()
      .then(({ employees: loadedEmployees, organizations: loadedOrganizations }) => {
        if (cancelled) return;

        setEmployees(loadedEmployees);
        setOrganizations(loadedOrganizations);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          showErrorToast(
            getEmployeeErrorMessage(
              error,
              'Unable to load employees.',
              handleApiError,
            ),
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlatformAdmin]);

  useEffect(() => {
    let active = true;

    if (isPlatformAdmin) {
      setSmtpStatus('configured');
      setSmtpCheckError('');
      return () => {
        active = false;
      };
    }

    if (!organizationId) {
      setSmtpStatus('error');
      setSmtpCheckError(
        'Your organization could not be identified. Please sign in again.',
      );
      return () => {
        active = false;
      };
    }

    setSmtpStatus('checking');
    setSmtpCheckError('');

    organizationSmtpApi.get(organizationId)
      .then((configuration) => {
        if (active) {
          setSmtpStatus(configuration.configured ? 'configured' : 'missing');
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setSmtpStatus('error');
        setSmtpCheckError(
          getEmployeeErrorMessage(
            error,
            'Unable to verify your SMTP configuration.',
            handleApiError,
          ),
        );
      });

    return () => {
      active = false;
    };
  }, [handleApiError, isPlatformAdmin, organizationId]);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
      }
    },
    [],
  );

  /* -------------------------------------------------------
     Global Search + Organisation Filter
  ------------------------------------------------------- */

  const filteredEmployees = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return employees.filter((employee) => {
      const matchesOrganization =
        !isPlatformAdmin ||
        !filterOrgId ||
        employee.organisationId === filterOrgId;

      const matchesSearch =
        !query ||
        [
          employee.name,
          employee.firstName,
          employee.lastName,
          employee.email,
          employee.department,
          employee.jobRole,
          employee.seniority,
          employee.organisationId,
        ].some((value) => value?.toLowerCase().includes(query));

      return matchesOrganization && matchesSearch;
    });
  }, [employees, filterOrgId, searchQuery, isPlatformAdmin]);

  /* -------------------------------------------------------
     Pagination
  ------------------------------------------------------- */

  const pageCount = Math.max(
    1,
    Math.ceil(filteredEmployees.length / PAGE_SIZE),
  );

  const rows = useMemo(
    () =>
      filteredEmployees.slice(
        (page - 1) * PAGE_SIZE,
        page * PAGE_SIZE,
      ),
    [filteredEmployees, page],
  );

  // Keep the current page valid when search/filter changes.
  useEffect(() => {
    if (page > pageCount) {
      setPage(pageCount);
    }
  }, [page, pageCount]);

  const handleFilterChange = (organizationId: string) => {
    setFilterOrgId(organizationId);
    setPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setPage(1);
  };

  const openSmtpSettings = () => {
    navigate('/smtp-configuration', {
      state: {
        smtpNotice: smtpStatus === 'missing'
          ? 'Enter your SMTP details first.'
          : 'We could not verify your SMTP details. Please review your SMTP configuration before adding employees.',
      },
    });
  };

  const canManageEmployees = () =>
    isPlatformAdmin || smtpStatus === 'configured';

  /* -------------------------------------------------------
     Create / Import Employees
  ------------------------------------------------------- */

  const addEmployees = async (values: EmployeeFormValues[]) => {
    if (!canManageEmployees()) {
      openSmtpSettings();
      return;
    }

    try {
      if (values.length === 1) {
        const created = await createEmployee(values[0]);

        setEmployees((current) => [created, ...current]);
      } else {
        const header = 'email,name,department,seniority,hasConsent';

        const csvRows = values.map(
          (value) =>
            `${value.email},${[
              value.firstName,
              value.lastName,
            ]
              .filter(Boolean)
              .join(' ')},${value.department},${value.seniority},${value.hasConsent}`,
        );

        const created = await importEmployeesCsv(
          [header, ...csvRows].join('\n'),
        );

        setEmployees((current) => [...created, ...current]);
      }

      setPage(1);
      setModal(null);
    } catch (error) {
      showErrorToast(
        getEmployeeErrorMessage(
          error,
          'Unable to save employees.',
          handleApiError,
        ),
      );
    }
  };

  const handleFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];

    if (!file) return;
    if (!canManageEmployees()) {
      event.target.value = '';
      openSmtpSettings();
      return;
    }

    try {
      const csvText = await file.text();

      // Validate the CSV before sending it to the API.
      parseCsv(csvText);

      const created = await importEmployeesCsv(csvText);

      setEmployees((current) => [...created, ...current]);
      setPage(1);
      setModal(null);
    } catch (error) {
      showErrorToast(
        getEmployeeErrorMessage(
          error,
          'Unable to import CSV.',
          handleApiError,
        ),
      );
    }

    event.target.value = '';
  };

  /* -------------------------------------------------------
     Update Employee
  ------------------------------------------------------- */

  const updateEmployee = async (values: EmployeeFormValues) => {
    if (!modal || typeof modal !== 'object' || !('edit' in modal)) {
      return;
    }

    const employeeId = modal.edit.id;

    try {
      const updated = await updateEmployeeApi(employeeId, values);

      setEmployees((current) =>
        current.map((employee) =>
          employee.id === employeeId ? updated : employee,
        ),
      );

      setModal(null);
    } catch (error) {
      showErrorToast(
        getEmployeeErrorMessage(
          error,
          'Unable to update employee.',
          handleApiError,
        ),
      );
    }
  };

  /* -------------------------------------------------------
     Delete Employee
  ------------------------------------------------------- */

  const deleteEmployee = async (id: string) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this employee?',
    );

    if (!confirmed) return;

    try {
      await deleteEmployeeApi(id);

      setEmployees((current) =>
        current.filter((employee) => employee.id !== id),
      );
    } catch (error) {
      showErrorToast(
        getEmployeeErrorMessage(
          error,
          'Unable to delete employee.',
          handleApiError,
        ),
      );
    }
  };

  /* -------------------------------------------------------
     Render
  ------------------------------------------------------- */

  return (
    <>
    <style>
      {
        `
        /* Employee action buttons */
.emp-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 7px;
  white-space: nowrap;
}

.emp-action-btn {
  position: relative;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--ax-border);
  border-radius: 9px;
  background: var(--ax-surface);
  color: var(--ax-text-muted);
  cursor: pointer;
  font-size: 10px;
  transition:
    transform .2s ease,
    border-color .2s ease,
    background .2s ease,
    color .2s ease,
    box-shadow .2s ease;
}

.emp-action-btn svg {
  transition: transform .22s cubic-bezier(.2, .8, .2, 1);
}

.emp-action-btn:hover {
  transform: translateY(-2px);
  border-color: var(--ax-accent);
  background: color-mix(in srgb, var(--ax-accent) 8%, var(--ax-surface));
  color: var(--ax-accent);
  box-shadow: 0 5px 13px rgba(15, 23, 42, .08);
}

.emp-action-btn:hover svg {
  transform: scale(1.12);
}

.emp-action-btn--view:hover {
  border-color: var(--ax-accent);
  color: var(--ax-accent);
}

.emp-action-btn--edit:hover {
  border-color: #15966d;
  color: #15966d;
  background: rgba(21, 150, 109, .08);
}

.emp-action-btn--delete:hover {
  border-color: var(--ax-danger);
  color: var(--ax-danger);
  background: color-mix(in srgb, var(--ax-danger) 8%, var(--ax-surface));
}

.emp-action-btn:focus-visible,
.emp-search__clear:focus-visible {
  outline: 3px solid color-mix(in srgb, var(--ax-accent) 35%, transparent);
  outline-offset: 2px;
}

/* Employee loading skeleton */
.emp-skeleton {
  display: block;
  height: 12px;
  border-radius: 6px;
  background: linear-gradient(
    90deg,
    var(--ax-surface-raised) 20%,
    color-mix(in srgb, var(--ax-border) 65%, white) 38%,
    var(--ax-surface-raised) 58%
  );
  background-size: 220% 100%;
  animation: emp-shimmer 1.35s ease-in-out infinite;
}

.emp-skeleton--name {
  width: 112px;
}

.emp-skeleton--email {
  width: 155px;
  max-width: 100%;
}

.emp-skeleton--cell {
  width: 76px;
}

.emp-skeleton--badge {
  width: 65px;
  height: 23px;
  border-radius: 20px;
}

.emp-skeleton--action {
  width: 88px;
  height: 28px;
  margin-left: auto;
}

@keyframes emp-shimmer {
  0% {
    background-position: 100% 0;
  }

  100% {
    background-position: -100% 0;
  }
}

/* Employee search */
.emp-search {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
}

.emp-search__icon {
  position: absolute;
  left: 13px;
  display: flex;
  align-items: center;
  color: var(--ax-text-muted);
  pointer-events: none;
}

.emp-search__input {
  width: 100%;
  min-height: 44px;
  padding-left: 42px;
  padding-right: 42px;
}

.emp-search__clear {
  position: absolute;
  right: 10px;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ax-text-muted);
  cursor: pointer;
  transition: background .2s ease, color .2s ease;
}

.emp-search__clear:hover {
  background: var(--ax-surface-raised);
  color: var(--ax-text-strong);
}

/* Employee toast */
.emp-toast {
  position: fixed;
  z-index: 1200;
  top: 22px;
  right: 22px;
  display: flex;
  align-items: center;
  gap: 11px;
  max-width: min(420px, calc(100vw - 32px));
  padding: 13px 14px;
  border: 1px solid var(--ax-border);
  border-radius: 12px;
  background: var(--ax-surface, #fff);
  color: var(--ax-text-strong);
  box-shadow: 0 14px 40px rgba(15, 23, 42, .16);
  animation: emp-toast-in .25s ease-out;
}

@keyframes emp-toast-in {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Accessibility */
@media (prefers-reduced-motion: reduce) {
  .emp-skeleton {
    animation: none;
  }

  .emp-action-btn,
  .emp-action-btn svg,
  .emp-search__clear {
    transition: none;
  }
}

/* Responsive */
@media (max-width: 640px) {
  .emp-actions {
    gap: 5px;
  }

  .emp-action-btn {
    width: 32px;
    height: 32px;
  }

  .emp-toast {
    top: 12px;
    right: 12px;
  }
}`
      }
    </style>
      <PageHead
        title="Employees"
        subtitle="Manage employees eligible for authorised phishing simulations."
        actions={<div
        className="ax-cluster"
        style={{
          justifyContent: 'space-between',
          gap: 'var(--ax-space-3)',
          marginBlockEnd: 'var(--ax-space-5)',
          flexWrap: 'wrap',
          flexDirection: 'row-reverse',
        }}
      >
        <div
          className="ax-cluster"
          style={{
            gap: 'var(--ax-space-2)',
          }}
        >
          {isPlatformAdmin || smtpStatus === 'configured' ? (
            <>
              <button
                type="button"
                className="ax-btn ax-btn--primary"
                onClick={() => setModal('create')}
              >
                {ICON_PLUS}
                <span className="ax-btn__label">Create Employee</span>
              </button>

              <button
                type="button"
                className="ax-btn ax-btn--secondary py-3"
                onClick={() => setModal('import')}
              >
                {ICON_UPLOAD}
                <span className="ax-btn__label">Bulk Import (CSV)</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className="ax-btn ax-btn--primary"
              onClick={openSmtpSettings}
              disabled={smtpStatus === 'checking'}
            >
              {smtpStatus === 'checking'
                ? 'Checking SMTP settings…'
                : smtpStatus === 'missing'
                  ? 'Configure SMTP to add employees'
                  : 'Review SMTP settings'}
            </button>
          )}

          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={handleFile}
          />
        </div>
      </div>}
      />
      {smtpCheckError && (
        <div className="ax-alert ax-alert--danger" role="alert">
          <p className="ax-alert__message">{smtpCheckError}</p>
        </div>
      )}

      {/* Action Buttons */}


      {/* Search + Organisation Filter */}


      {/* Employee Table */}
      <div className="ax-dash-grid">
        <section
          className="ax-card ax-col--12"
          role="region"
          aria-label="Employees"
        >
          <div className="ax-card__header">
            <div className="ax-card__titles">
              <h2 className="ax-card__title">Employees</h2>

              <p className="ax-card__subtitle">
                {loading
                  ? 'Loading employee records...'
                  : `${filteredEmployees.length.toLocaleString()} total employees`}
              </p>
            </div>
 <div

      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isPlatformAdmin
              ? 'minmax(220px, 0.8fr) minmax(280px, 1.2fr)'
              : 'minmax(280px, 1fr)',
            gap: 'var(--ax-space-4)',
            alignItems: 'end',
          }}
        >
          {/* Organisation Filter - Left */}
          {isPlatformAdmin && (
            <div className="ax-field">
              {/* <label
                className="ax-label"
                htmlFor="employee-organization-filter"
              >
                Filter by organisation
              </label> */}

              <select
                id="employee-organization-filter"
                className="ax-select"
                value={filterOrgId}
                onChange={(event) =>
                  handleFilterChange(event.target.value)
                }
                style={{
                  width: '100%',
                  minHeight: 44,
                }}
                disabled={loading}
              >
                                  <Building2 size={16} aria-hidden="true" />

                <option value="">
                  All organisations ({employees.length})
                </option>

                {organizations.map((organization) => (
                  <option
                    key={organization.id}
                    value={organization.id}
                  >
                    {organization.name} (
                    {
                      employees.filter(
                        (employee) =>
                          employee.organisationId === organization.id,
                      ).length
                    }
                    )
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Global Search - Right */}
          <div className="ax-field">
            {/* <label
              className="ax-label"
              htmlFor="employee-global-search"
            >
              Search employees
            </label> */}

            <div className="emp-search">
  <span className="emp-search__icon">
    {ICON_SEARCH}
  </span>

  <input
    id="employee-global-search"
    type="search"
    className="ax-input emp-search__input"
    placeholder="Search by name, email, department..."
    value={searchQuery}
    onChange={(event) => handleSearchChange(event.target.value)}
  />

  {searchQuery && (
    <button
      type="button"
      className="emp-search__clear"
      aria-label="Clear search"
      onClick={() => handleSearchChange('')}
    >
      {ICON_CLEAR}
    </button>
  )}
</div>
          </div>
        </div>

        {/* Search Summary */}
        {(searchQuery || filterOrgId) && (
          <div
            className="ax-cluster"
            style={{
              marginBlockStart: 'var(--ax-space-3)',
              justifyContent: 'space-between',
              gap: 'var(--ax-space-2)',
            }}
          >
            <span
              style={{
                fontSize: 'var(--ax-text-sm)',
                color: 'var(--ax-text-muted)',
              }}
            >
              {loading
                ? 'Searching employees...'
                : `${filteredEmployees.length} employee${
                    filteredEmployees.length === 1 ? '' : 's'
                  } found`}
            </span>

            <button
              type="button"
              className="ax-btn ax-btn--ghost ax-btn--sm"
              onClick={() => {
                setSearchQuery('');
                setFilterOrgId('');
                setPage(1);
              }}
            >
              Clear filters
            </button>
          </div>
        )}
      </div>
            {/* {!loading && (
              <span className="ax-badge ax-badge--soft ax-badge--pill">
                {filteredEmployees.length} records
              </span>
            )} */}
          </div>

          <div
            className="ax-table-wrap"
            style={{
              overflowX: 'auto',
            }}
          >
            <table className="ax-table ax-table--hover">
              <thead className="ax-table__head">
                <tr>
                  {[
                    'Email',
                    'Name',
                    'Department',
                    'Seniority',
                    'Has consent',
                    'Action',
                  ].map((heading) => (
                    <th
                      key={heading}
                      className="ax-table__th"
                      scope="col"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              {loading ? (
                <EmployeeTableSkeleton />
              ) : (
                <tbody>
                  {rows.length ? (
                    rows.map((employee) => (
                      <tr
                        key={employee.id}
                        className="ax-table__row"
                      >
                        <td className="ax-table__td">
                          {employee.email}
                        </td>

                        <td
                          className="ax-table__td"
                          style={{
                            color: 'var(--ax-text-strong)',
                            fontWeight: 'var(--ax-weight-medium)',
                          }}
                        >
                          {employee.name}
                        </td>

                        <td className="ax-table__td">
                          {employee.department}
                        </td>

                        <td className="ax-table__td">
                          <span className="ax-badge ax-badge--soft ax-badge--pill">
                            {employee.seniority}
                          </span>
                        </td>

                        <td className="ax-table__td">
                          <ConsentBadge value={employee.hasConsent} />
                        </td>

                        <td className="ax-table__td">
                          <div className="emp-actions">
  <button
    type="button"
    className="emp-action-btn emp-action-btn--view"
    aria-label={`View ${employee.name}`}
    onClick={() => setModal({ view: employee })}
  >
    <Eye size={16} />
  </button>

  <button
    type="button"
    className="emp-action-btn emp-action-btn--edit"
    aria-label={`Edit ${employee.name}`}
    onClick={() => setModal({ edit: employee })}
  >
    <Edit size={16} />
  </button>

  <button
    type="button"
    className="emp-action-btn emp-action-btn--delete"
    aria-label={`Delete ${employee.name}`}
    onClick={() => deleteEmployee(employee.id)}
  >
    <Trash2 size={16} />
  </button>
</div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        className="ax-table__td"
                        colSpan={6}
                        style={{
                          textAlign: 'center',
                          paddingBlock: '48px',
                        }}
                      >
                        <div
                          style={{
                            display: 'grid',
                            justifyItems: 'center',
                            gap: 8,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 15,
                              fontWeight: 600,
                              color: 'var(--ax-text-strong)',
                            }}
                          >
                            No employees found
                          </span>

                          <span
                            style={{
                              fontSize: 'var(--ax-text-sm)',
                              color: 'var(--ax-text-muted)',
                            }}
                          >
                            {searchQuery
                              ? 'Try searching with a different name, email or department.'
                              : 'There are no employees available for this organisation.'}
                          </span>

                          {searchQuery && (
                            <button
                              type="button"
                              className="ax-btn ax-btn--secondary ax-btn--sm"
                              onClick={() => handleSearchChange('')}
                            >
                              Clear search
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              )}
            </table>
          </div>

          {/* Pagination */}
          <div
            className="ax-card__footer ax-cluster"
            style={{
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 'var(--ax-space-3)',
            }}
          >
            <span
              style={{
                color: 'var(--ax-text-muted)',
                fontSize: 'var(--ax-text-sm)',
              }}
            >
              Showing{' '}
              {rows.length ? (page - 1) * PAGE_SIZE + 1 : 0}
              {'–'}
              {Math.min(
                page * PAGE_SIZE,
                filteredEmployees.length,
              )}{' '}
              of {filteredEmployees.length}
            </span>

            <div
              className="ax-cluster"
              style={{
                gap: 'var(--ax-space-2)',
              }}
            >
              <button
                type="button"
                className="ax-btn ax-btn--ghost ax-btn--sm"
                disabled={page === 1 || loading}
                onClick={() => setPage((current) => current - 1)}
              >
                Previous
              </button>

              <span className="ax-num">
                Page {page} of {pageCount}
              </span>

              <button
                type="button"
                className="ax-btn ax-btn--ghost ax-btn--sm"
                disabled={page === pageCount || loading}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Create Employee Modal */}
      {modal === 'create' && (
        <EmployeeModal
          title="Create employee"
          onCancel={() => setModal(null)}
          onSubmit={(values) => addEmployees([values])}
        />
      )}

      {/* Bulk Import Modal */}
      {modal === 'import' && (
        <div
          role="presentation"
          onMouseDown={(event) =>
            event.target === event.currentTarget &&
            setModal(null)
          }
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(15,18,25,.5)',
            padding: 'var(--ax-space-4)',
          }}
        >
          <div
            className="ax-card"
            role="dialog"
            aria-modal="true"
            style={{
              width: '100%',
              maxWidth: 520,
            }}
          >
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <h2 className="ax-card__title">
                  Bulk import employees
                </h2>

                <p className="ax-card__subtitle">
                  CSV columns: email,name,department,seniority,hasConsent
                </p>
              </div>

              <button
                type="button"
                className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
                aria-label="Close"
                onClick={() => setModal(null)}
              >
                {ICON_CLOSE}
              </button>
            </div>

            <div className="ax-card__body">
              <p
                style={{
                  color: 'var(--ax-text-muted)',
                  fontSize: 'var(--ax-text-sm)',
                }}
              >
                Organisation ID is assigned from the current
                organisation context during import.
              </p>

              <button
                type="button"
                className="ax-btn ax-btn--primary"
                onClick={() => fileInput.current?.click()}
              >
                {ICON_UPLOAD}
                <span className="ax-btn__label">
                  Choose CSV file
                </span>
              </button>

              <pre
                style={{
                  marginBlockStart: 'var(--ax-space-4)',
                  overflowX: 'auto',
                  fontSize: 'var(--ax-text-xs)',
                  color: 'var(--ax-text-muted)',
                }}
              >
                {SAMPLE_CSV}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Edit Employee Modal */}
      {modal &&
        typeof modal === 'object' &&
        'edit' in modal && (
          <EmployeeModal
            title="Edit employee"
            initial={{
              email: modal.edit.email,
              firstName: modal.edit.firstName,
              lastName: modal.edit.lastName,
              department: modal.edit.department,
              jobRole: modal.edit.jobRole,
              seniority: modal.edit.seniority,
              hasConsent: modal.edit.hasConsent,
            }}
            onCancel={() => setModal(null)}
            onSubmit={updateEmployee}
          />
        )}

      {/* View Employee Modal */}
      {modal &&
        typeof modal === 'object' &&
        'view' in modal && (
          <div
            role="presentation"
            onMouseDown={(event) =>
              event.target === event.currentTarget &&
              setModal(null)
            }
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(15,18,25,.5)',
              padding: 'var(--ax-space-4)',
            }}
          >
            <div
              className="ax-card"
              role="dialog"
              aria-modal="true"
              style={{
                width: '100%',
                maxWidth: 520,
              }}
            >
              <div className="ax-card__header">
                <div className="ax-card__titles">
                  <h2 className="ax-card__title">
                    Employee details
                  </h2>
                </div>

                <button
                  type="button"
                  className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
                  aria-label="Close"
                  onClick={() => setModal(null)}
                >
                  {ICON_CLOSE}
                </button>
              </div>

              <dl
                className="ax-card__body"
                style={{
                  display: 'grid',
                  gap: 'var(--ax-space-3)',
                  margin: 0,
                }}
              >
                {Object.entries(modal.view).map(([key, value]) => (
                  <div
                    key={key}
                    className="ax-cluster"
                    style={{
                      justifyContent: 'space-between',
                      gap: 'var(--ax-space-4)',
                    }}
                  >
                    <dt
                      style={{
                        color: 'var(--ax-text-muted)',
                        textTransform: 'capitalize',
                      }}
                    >
                      {key.replace(/([A-Z])/g, ' $1')}
                    </dt>

                    <dd
                      style={{
                        margin: 0,
                        color: 'var(--ax-text-strong)',
                      }}
                    >
                      {typeof value === 'boolean' ? (
                        <ConsentBadge value={value} />
                      ) : (
                        String(value)
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}
    </>
  );
}

export default Employees;