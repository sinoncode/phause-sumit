/*
 * Phause — Organisation user management (route "organisations/org-user").
 *
 * A table of org users (OrgId, Email, Role, Consent) with edit/delete per
 * row, 10-per-page pagination, a running total, and a "Create User" button
 * (top-right) that pops the same four-field form as a modal. The modal is
 * reused for editing an existing row — password is optional there.
 */
import { useEffect, useMemo, useState } from 'react';
import { Search, X, Edit, Trash2, CheckCircle2, AlertCircle, LoaderCircle, Building2 } from 'lucide-react';
// import type { ReactElement } from 'react';
import { PageHead } from '../../components/shell/PageHead';
import { listAdminOrganizations, listAllOrgUsers, listTenantOrgUsers, createOrgUser, updateOrgUser, deleteOrgUser } from '../../api/organisations/orgUsers.api';
import { useAuthStore } from '../../stores/auth.store';
import { useApiErrorHandler } from '../../hooks/useApiErrorHandler';
import { useToastFeedback } from '../../hooks/useToastFeedback';


/* ------------------------------------------------------------------ icons */
const ICON_PLUS = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5l0 14" /><path d="M5 12l14 0" /></svg>
);
const ICON_CLOSE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6l-12 12" /><path d="M6 6l12 12" /></svg>
);
const ICON_CHEV_LEFT = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6l6 6" /></svg>
);
const ICON_CHEV_RIGHT = (
  <svg className="ax-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6l-6 6" /></svg>
);

/* ------------------------------------------------------------------- data */
const ROLES = [
  { value: 'org_admin', label: 'Organisation admin' },
  { value: 'org_manager', label: 'Manager' },
  { value: 'org_member', label: 'Member' },
  { value: 'org_viewer', label: 'Viewer' },
];
const roleLabel = (value: string) => ROLES.find((r) => r.value === value)?.label ?? value;

export interface OrgUserRecord {
  id: string;
  orgId: string;
  email: string;
  role: string;
  active: boolean;
  hasConsent: boolean;
}

const PAGE_SIZE = 10;

/* ------------------------------------------------------------------ modal */
interface CreateFormState {
  email: string;
  password: string;
  role: string;
  hasConsent: boolean;
}

interface EditFormState {
  role?: string;
  active: boolean;
  hasConsent: boolean;
}

type UserModalProps =
  | { mode: 'create'; initial: CreateFormState; allowRoleSelection?: boolean; onCancel: () => void; onSubmit: (values: CreateFormState) => Promise<void> | void }
  | { mode: 'edit'; initial: EditFormState; canAssignRole: boolean; onCancel: () => void; onSubmit: (values: EditFormState) => Promise<void> | void };

function UserModal(props: UserModalProps) {
  const { mode, onCancel } = props;

  // Create-mode fields.
  const [email, setEmail] = useState(props.mode === 'create' ? props.initial.email : '');
  const [password, setPassword] = useState('');

  // Shared / edit-mode fields.
  const [role, setRole] = useState(props.initial.role ?? 'viewer');
  const [hasConsent, setHasConsent] = useState(props.initial.hasConsent);
  const [active, setActive] = useState(props.mode === 'edit' ? props.initial.active : true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useToastFeedback('', 'error');

  const titleId = 'user-modal-title';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (props.mode === 'create') {
        await props.onSubmit({ email: email.trim(), password, role, hasConsent });
      } else {
        await props.onSubmit({
          ...(props.canAssignRole ? { role } : {}),
          active,
          hasConsent,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  };

  return (
    <div
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--ax-space-4)',
        background: 'rgba(15, 18, 25, 0.5)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{
          width: '100%',
          maxWidth: 440,
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--ax-surface, #fff)',
          borderRadius: 'var(--ax-radius-lg, 12px)',
          border: '1px solid var(--ax-border)',
          boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
        }}
      >
        <div className="ax-card__header">
          <div className="ax-card__titles">
            <h2 className="ax-card__title" id={titleId}>{mode === 'create' ? 'Add a user' : 'Edit user'}</h2>
          </div>
          <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" aria-label="Close" onClick={onCancel}>
            {ICON_CLOSE}
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="ax-card__body" style={{ paddingTop: 0, display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)' }}>
            {mode === 'create' && (
              <>
                <div className="ax-field">
                  <label className="ax-field__label" htmlFor="um-email">Email</label>
                  <input
                    id="um-email"
                    className="ax-input"
                    type="email"
                    placeholder="orgadmin@yourcompany.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="ax-field">
                  <label className="ax-field__label" htmlFor="um-password">Password</label>
                  <input
                    id="um-password"
                    className="ax-input"
                    type="password"
                    placeholder="SecurePass@1"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            {(mode === 'edit' && props.canAssignRole) || (mode === 'create' && props.allowRoleSelection) ? (
              <div className="ax-field">
                <label className="ax-field__label" htmlFor="um-role">Role</label>
                <select id="um-role" className="ax-select" value={role} onChange={(e) => setRole(e.target.value)}>
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
            ) : (
              <p style={{ margin: 0, color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-xs)' }}>
                New users will be created with the Viewer role. Role assignment requires additional permission.
              </p>
            )}

            {mode === 'edit' && (
              <div className="ax-field">
                <label className="ax-field__label" htmlFor="um-active">Active</label>
                <select
                  id="um-active"
                  className="ax-select"
                  value={active ? 'true' : 'false'}
                  onChange={(e) => setActive(e.target.value === 'true')}
                >
                  <option value="true">True</option>
                  <option value="false">False</option>
                </select>
              </div>
            )}

            <div className="ax-field">
              <label className="ax-field__label" htmlFor="um-consent">Consent</label>
              <select
                id="um-consent"
                className="ax-select"
                value={hasConsent ? 'true' : 'false'}
                onChange={(e) => setHasConsent(e.target.value === 'true')}
              >
                <option value="true">True</option>
                <option value="false">False</option>
              </select>
            </div>

            {error && <p className="ax-field__error">{error}</p>}
          </div>

          <div className="ax-card__footer ax-cluster" style={{ justifyContent: 'flex-end', gap: 'var(--ax-space-3)' }}>
            <button type="button" className="ax-btn ax-btn--secondary" onClick={onCancel}>Cancel</button>
            <button type="submit" className="ax-btn ax-btn--primary" disabled={busy}>
              <span className="ax-btn__label">{busy ? 'Saving…' : mode === 'create' ? 'Create user' : 'Save changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- page */
export function OrgUser() {
  const orgId = useAuthStore((state) => state.orgId);
  const userRole = useAuthStore((state) => state.userRole);
  const permissions = useAuthStore((state) => state.permissions);
  const setOrgId = useAuthStore((state) => state.setOrgId);
  const isPlatformAdmin = userRole === 'admin';
  const canCreateOrgUser = isPlatformAdmin || permissions.includes('org-user:create');
  const canReadOrgUsers = isPlatformAdmin || permissions.includes('org-user');
  const canAssignUserRoles = isPlatformAdmin || (
    permissions.includes('org_admin') || permissions.includes('role:assign')
  );
  const canUpdateOrgUsers = isPlatformAdmin || permissions.includes('org-user:update') || canAssignUserRoles;
  const [organizations, setOrganizations] = useState<Array<{ id: string; name: string; region: string }>>([]);
  // allUsers holds the full unfiltered list fetched once on mount
  const [allUsers, setAllUsers] = useState<OrgUserRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [toasts, setToasts] = useState<Array<{ id: number; type: 'success' | 'error'; message: string }>>([]);
  // filterOrgId = '' means "All organizations"
  const [filterOrgId, setFilterOrgId] = useState<string>('');

  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<{ mode: 'create' } | { mode: 'edit'; userId: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OrgUserRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const handleApiError = useApiErrorHandler();

  const notify = (type: 'success' | 'error', message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((current) => [...current, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 3600);
  };

  // Load the organisation list and users. Keep the skeleton visible until the user request settles.
  useEffect(() => {
    let active = true;
    setIsLoading(true);

    if (isPlatformAdmin) {
      listAdminOrganizations()
        .then((result) => { if (active) setOrganizations(result); })
        .catch((err: unknown) => {
          if (active) notify('error', handleApiError(err, 'Unable to load organizations.'));
        });
    }

    if (!canReadOrgUsers) {
      setAllUsers([]);
      setIsLoading(false);
      return () => { active = false; };
    }

    const request = isPlatformAdmin ? listAllOrgUsers() : listTenantOrgUsers();
    request
      .then((result) => { if (active) setAllUsers(result); })
      .catch((err: unknown) => {
        if (active) notify('error', handleApiError(err, 'Unable to load organization users.'));
      })
      .finally(() => { if (active) setIsLoading(false); });

    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlatformAdmin, canReadOrgUsers]);

  // Organisation name lookup helper for table display and search.
  const orgName = (id: string) => organizations.find((o) => o.id === id)?.name ?? id;

  // Apply organisation filter first, then search across all visible user fields.
  const users = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allUsers.filter((user) => {
      const matchesOrg = !filterOrgId || user.orgId === filterOrgId;
      if (!matchesOrg) return false;
      if (!query) return true;

      const searchable = [
        user.id,
        user.orgId,
        orgName(user.orgId),
        user.email,
        user.role,
        roleLabel(user.role),
        user.hasConsent ? 'true yes consent given' : 'false no consent not given',
        user.active ? 'active enabled' : 'inactive disabled',
      ].join(' ').toLowerCase();

      return searchable.includes(query);
    });
  }, [allUsers, filterOrgId, search, organizations]);

  const total = users.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = (page - 1) * PAGE_SIZE;
  const rows = useMemo(() => users.slice(start, start + PAGE_SIZE), [users, start]);

  const editingUser = modal?.mode === 'edit' ? allUsers.find((u) => u.id === modal.userId) : undefined;

  const goToPage = (p: number) => setPage(Math.min(Math.max(1, p), pageCount));

  // When filter changes, reset to page 1
  const handleFilterChange = (newOrgId: string) => {
    setFilterOrgId(newOrgId);
    setPage(1);
    // Keep auth store orgId in sync for create/edit/delete operations
    if (newOrgId) setOrgId(newOrgId);
  };

  const createUser = async (values: CreateFormState) => {
    const targetOrgId = filterOrgId || orgId;
    if (!targetOrgId) {
      notify('error', 'Please select an organization before creating a user.');
      return;
    }
    try {
      const created = await createOrgUser(values);
      if (canReadOrgUsers) setAllUsers((prev) => [created, ...prev]);
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Unable to create organization user.');
      return;
    }
    setPage(1);
    setModal(null);
    notify('success', 'Organisation user created successfully.');
  };

  const saveEdit = async (userId: string, values: EditFormState) => {
    try {
      const updated = await updateOrgUser(userId, values);
      setAllUsers((prev) => prev.map((u) => u.id === userId ? { ...u, ...updated } : u));
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Unable to update organization user.');
      return;
    }
    setModal(null);
    notify('success', 'Organisation user updated successfully.');
  };

  /* Delete permanently removes the user via DELETE /api/admin/users/:id. */
  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrgUser(deleteTarget.id);
      setAllUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      setDeleteTarget(null);
      notify('success', 'Organisation user deleted successfully.');
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Unable to delete organization user.');
    } finally {
      setDeleting(false);
    }
  };
const SkeletonRow = () => (
  <tr className="ax-table__row">
    {isPlatformAdmin && (
      <td className="ax-table__td">
        <span className="org-user-skeleton org-user-skeleton--text" />
      </td>
    )}

    <td className="ax-table__td">
      <span className="org-user-skeleton org-user-skeleton--email" />
    </td>

    <td className="ax-table__td">
      <span className="org-user-skeleton org-user-skeleton--text" />
    </td>

    <td className="ax-table__td">
      <span className="org-user-skeleton org-user-skeleton--badge" />
    </td>

    {(isPlatformAdmin || canUpdateOrgUsers) && (
      <td className="ax-table__td ax-table__td--num">
        <span className="org-user-skeleton org-user-skeleton--actions" />
      </td>
    )}
  </tr>
);

  return (
    <>

    <style>
                        {`
                        /* =========================================
   ORGANISATION USER ACTION BUTTONS
========================================= */

.org-user-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 7px;
  white-space: nowrap;
}

.org-user-actions .ax-btn {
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

.org-user-actions .ax-btn svg {
  transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
}

/* Hover effect */
.org-user-actions .ax-btn:hover {
  transform: translateY(-2px);
  border-color: var(--ax-accent);
  background: color-mix(in srgb, var(--ax-accent) 8%, var(--ax-surface));
  color: var(--ax-accent);
  box-shadow: 0 5px 13px rgba(15, 23, 42, 0.08);
}

.org-user-actions .ax-btn:hover svg {
  transform: scale(1.12);
}

/* Delete button */
.org-user-actions .ax-btn:last-child:hover {
  border-color: var(--ax-danger);
  background: color-mix(in srgb, var(--ax-danger) 8%, var(--ax-surface));
  color: var(--ax-danger) !important;
}

/* Keyboard accessibility */
.org-user-actions .ax-btn:focus-visible {
  outline: 3px solid color-mix(in srgb, var(--ax-accent) 35%, transparent);
  outline-offset: 2px;
}

/* Active state */
.org-user-actions .ax-btn:active {
  transform: scale(0.94);
}

/* Responsive */
@media (max-width: 640px) {
  .org-user-actions {
    gap: 5px;
  }

  .org-user-actions .ax-btn {
    width: 32px;
    height: 32px;
  }
}

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  .org-user-actions .ax-btn,
  .org-user-actions .ax-btn svg {
    transition: none;
  }
}`}
                      </style>
      <PageHead
        title="Organisation Users"
        subtitle={isPlatformAdmin
          ? 'Manage users across your organizations.'
          : canReadOrgUsers
            ? 'Users in your organization.'
            : 'Create users in your organization.'}
        actions={canCreateOrgUser ? (
          <button type="button" className="ax-btn ax-btn--primary" onClick={() => setModal({ mode: 'create' })}>
            {ICON_PLUS}<span className="ax-btn__label">Create User</span>
          </button>
        ) : undefined}
      />


      <div className="ax-dash-grid">
        <section className="ax-card ax-col--12" role="region" aria-label="Organisation Users">
          <div className="ax-card__header org-user-toolbar">
            <div className="ax-card__titles">
              <h2 className="ax-card__title">Organisation Users</h2>
              <p className="ax-card__subtitle">
                {!isPlatformAdmin
                  ? `${total.toLocaleString()} user${total === 1 ? '' : 's'} in your organization`
                  : filterOrgId
                    ? `${total.toLocaleString()} user${total === 1 ? '' : 's'} in ${orgName(filterOrgId)}`
                    : `${total.toLocaleString()} total user${total === 1 ? '' : 's'} across all organizations`}
              </p>
            </div>
            <div className="org-user-tools">
              {isPlatformAdmin && (
                <label className="org-user-filter" htmlFor="org-user-tenant">
                  <Building2 size={16} aria-hidden="true" />
                  <select
                    id="org-user-tenant"
                    className="ax-select"
                    value={filterOrgId}
                    onChange={(e) => handleFilterChange(e.target.value)}
                    aria-label="Filter by organisation"
                  >
                    <option value="">All organisations ({allUsers.length})</option>
                    {organizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name} ({allUsers.filter((u) => u.orgId === organization.id).length})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="org-user-search" htmlFor="org-user-global-search">
                <Search size={17} aria-hidden="true" />
                <input
                  id="org-user-global-search"
                  type="search"
                  value={search}
                  onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                  placeholder="Search users, email, role..."
                  aria-label="Search organisation users"
                />
                {search && (
                  <button type="button" aria-label="Clear search" onClick={() => { setSearch(''); setPage(1); }}>
                    <X size={15} />
                  </button>
                )}
              </label>
            </div>
          </div>

          {canReadOrgUsers ? (
            <>
          <div className="ax-table-wrap">
            <table className="ax-table ax-table--hover">
              <thead className="ax-table__head">
                <tr>
                  {/* <th className="ax-table__th" scope="col">User ID</th> */}
                  {isPlatformAdmin && <th className="ax-table__th" scope="col">Organization</th>}
                  <th className="ax-table__th" scope="col">Email</th>
                  <th className="ax-table__th" scope="col">Role</th>
                  <th className="ax-table__th" scope="col">Consent</th>
                  {(isPlatformAdmin || canUpdateOrgUsers) && <th className="ax-table__th ax-table__th--num" scope="col">Actions</th>}
                </tr>
              </thead>
              <tbody>
  {isLoading ? (
    Array.from({ length: PAGE_SIZE }).map((_, index) => (
      <SkeletonRow key={`skeleton-${index}`} />
    ))
  ) : (
    rows.map((u) => (
                  <tr key={u.id} className="ax-table__row">
                    {/* <td className="ax-table__td ax-num" style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>{u.id}</td> */}
                   {isPlatformAdmin && (
  <td className="ax-table__td">
    <span style={{ color: 'var(--ax-text-strong)', fontWeight: 500 }}>
      {orgName(u.orgId)}
    </span>
  </td>
)}
                    <td className="ax-table__td" style={{ color: 'var(--ax-text-strong)' }}>{u.email}</td>
                    <td className="ax-table__td">{roleLabel(u.role)}</td>
                    <td className="ax-table__td">
                      <span className={`ax-badge ax-badge--soft ax-badge--pill ${u.hasConsent ? 'ax-badge--success' : 'ax-badge--warning'}`}>
                        <span className="ax-badge__dot" />{u.hasConsent ? 'True' : 'False'}
                      </span>
                    </td>
                    {(isPlatformAdmin || canUpdateOrgUsers) && <td className="ax-table__td ax-table__td--num">

                      <div className="org-user-actions">
                        {canUpdateOrgUsers && (
                          <button
                            type="button"
                            className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
                            aria-label={`Edit ${u.email}`}
                            onClick={() => setModal({ mode: 'edit', userId: u.id })}
                          >
                            <Edit size={16} strokeWidth={1.9} />
                          </button>
                        )}
                        {isPlatformAdmin && (
                          <button
                            type="button"
                            className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
                            aria-label={`Delete ${u.email}`}
                            onClick={() => setDeleteTarget(u)}
                            style={{ color: 'var(--ax-danger)' }}
                          >
                            <Trash2 size={16} strokeWidth={1.9} />
                          </button>
                        )}
                      </div>
                    </td>}
                  </tr>
                ))
  )}

  {!isLoading && rows.length === 0 && (
    <tr>
      <td
        className="ax-table__td"
        colSpan={isPlatformAdmin ? 5 : canUpdateOrgUsers ? 4 : 3}
        style={{
          textAlign: 'center',
          color: 'var(--ax-text-subtle)',
          padding: 'var(--ax-space-6)',
        }}
      >
        {search
          ? 'No users match your search.'
          : filterOrgId
            ? 'No users found for this organisation.'
            : 'No users yet.'}
      </td>
    </tr>
  )}
</tbody>
            </table>
          </div>

          <div className="ax-card__footer ax-cluster" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>
              {isLoading ? 'Loading users…' : total === 0 ? 'Showing 0 of 0' : `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, total)} of ${total}`}
            </span>
            <div className="ax-cluster" style={{ gap: 'var(--ax-space-2)' }}>
              <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" aria-label="Previous page" onClick={() => goToPage(page - 1)} disabled={isLoading || page <= 1}>
                {ICON_CHEV_LEFT}
              </button>
              <span className="ax-num" style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-strong)', minWidth: 64, textAlign: 'center' }}>
                Page {page} of {pageCount}
              </span>
              <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" aria-label="Next page" onClick={() => goToPage(page + 1)} disabled={isLoading || page >= pageCount}>
                {ICON_CHEV_RIGHT}
              </button>
            </div>
          </div>
            </>
          ) : (
            <div className="ax-card__body" role="note" style={{ color: 'var(--ax-text-muted)' }}>
              You can create users, but need the <code>org-user</code> permission to view the existing user list.
            </div>
          )}
        </section>
      </div>

      <div className="org-user-toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div key={toast.id} className={`org-user-toast org-user-toast--${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'}>
            {toast.type === 'success' ? <CheckCircle2 size={19} /> : <AlertCircle size={19} />}
            <span>{toast.message}</span>
            <button type="button" aria-label="Dismiss notification" onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}>
              <X size={16} />
            </button>
          </div>
        ))}
      </div>

      <style>{`
        .org-user-spin { animation: org-user-spin 1s linear infinite; vertical-align: middle; }\n        @keyframes org-user-spin { to { transform: rotate(360deg); } }\n        .org-user-toolbar { align-items: center; gap: 20px; flex-wrap: wrap; }
        .org-user-tools { display: flex; align-items: center; gap: 10px; width: min(100%, 650px); }
        .org-user-filter, .org-user-search {
          min-height: 42px; display: flex; align-items: center; gap: 10px;
          border: 1px solid var(--ax-border); border-radius: 10px;
          background: var(--ax-surface, #fff); color: var(--ax-text-muted);
          padding: 0 12px; transition: border-color .2s ease, box-shadow .2s ease;
        }
        .org-user-filter { flex: 0 1 245px; }
        .org-user-filter:focus-within, .org-user-search:focus-within {
          border-color: var(--ax-accent, #2780c3); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ax-accent, #2780c3) 13%, transparent);
        }
        .org-user-filter select { border: 0; outline: 0; box-shadow: none; background: transparent; min-width: 0; width: 100%; padding: 0; color: var(--ax-text); }
        .org-user-search { flex: 1 1 260px; }
        .org-user-search input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ax-text-strong); font: inherit; font-size: 13px; }
        .org-user-search input::placeholder { color: var(--ax-text-subtle); }
        .org-user-search button, .org-user-toast button { border: 0; background: transparent; color: inherit; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 4px; border-radius: 6px; }
        .org-user-search button:hover, .org-user-toast button:hover { background: var(--ax-surface-muted, rgba(127,127,127,.12)); }
        .org-user-actions { display: inline-flex; align-items: center; justify-content: flex-end; gap: 8px; }
        .org-user-icon-btn {
          width: 34px; height: 34px; display: inline-flex; align-items: center; justify-content: center;
          border: 1px solid var(--ax-border); border-radius: 9px; background: var(--ax-surface, #fff);
          color: var(--ax-text-muted); cursor: pointer;
          transition: transform .22s ease, color .22s ease, background .22s ease, border-color .22s ease, box-shadow .22s ease;
        }
        .org-user-icon-btn:hover { transform: translateY(-2px) scale(1.045); box-shadow: 0 5px 14px rgba(15,23,42,.10); }
        .org-user-icon-btn:active { transform: translateY(0) scale(.96); }
        .org-user-icon-btn--edit:hover { color: var(--ax-accent, #2780c3); border-color: color-mix(in srgb, var(--ax-accent, #2780c3) 40%, var(--ax-border)); background: color-mix(in srgb, var(--ax-accent, #2780c3) 8%, var(--ax-surface, #fff)); }
        .org-user-icon-btn--delete:hover { color: var(--ax-danger, #dc2626); border-color: color-mix(in srgb, var(--ax-danger, #dc2626) 38%, var(--ax-border)); background: color-mix(in srgb, var(--ax-danger, #dc2626) 7%, var(--ax-surface, #fff)); }
        .org-user-icon-btn svg { transition: transform .22s ease; }
        .org-user-icon-btn--edit:hover svg { transform: rotate(-8deg) scale(1.08); }
        .org-user-icon-btn--delete:hover svg { transform: rotate(-8deg) scale(1.08); }
        .org-user-skeleton { display: block; height: 12px; max-width: 100%; border-radius: 999px; background: linear-gradient(100deg, var(--ax-border, #e5e7eb) 25%, color-mix(in srgb, var(--ax-border, #e5e7eb) 45%, white) 40%, var(--ax-border, #e5e7eb) 55%); background-size: 220% 100%; animation: org-user-shimmer 1.35s ease-in-out infinite; }
        .org-user-skeleton--short { width: 76px; }
        .org-user-skeleton--badge { width: 58px; height: 22px; }
        .org-user-skeleton--actions { width: 78px; height: 30px; margin-left: auto; }
        @keyframes org-user-shimmer { 0% { background-position: 100% 0; } 100% { background-position: -100% 0; } }
        .org-user-toast-stack { position: fixed; z-index: 1200; top: 22px; right: 22px; display: grid; gap: 10px; width: min(390px, calc(100vw - 32px)); pointer-events: none; }
        .org-user-toast { pointer-events: auto; display: flex; align-items: center; gap: 11px; padding: 13px 14px; border: 1px solid var(--ax-border); border-radius: 12px; background: var(--ax-surface, #fff); color: var(--ax-text-strong); box-shadow: 0 12px 35px rgba(15,23,42,.14); font-size: 13px; animation: org-user-toast-in .24s ease-out both; }
        .org-user-toast span { flex: 1; line-height: 1.45; }
        .org-user-toast--success > svg { color: #16a34a; flex: 0 0 auto; }
        .org-user-toast--error > svg { color: var(--ax-danger, #dc2626); flex: 0 0 auto; }
        .org-user-toast button { flex: 0 0 auto; }
        @keyframes org-user-toast-in { from { opacity: 0; transform: translateY(-8px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @media (max-width: 760px) {
          .org-user-tools { width: 100%; flex-direction: column; align-items: stretch; }
          .org-user-filter, .org-user-search { width: 100%; flex-basis: auto; box-sizing: border-box; }
          .org-user-toast-stack { top: 12px; right: 12px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .org-user-skeleton, .org-user-toast { animation: none; }
          .org-user-icon-btn, .org-user-icon-btn svg { transition: none; }
        }
      `}</style>

      {canCreateOrgUser && modal?.mode === 'create' && (
        <UserModal
          mode="create"
          initial={{ email: '', password: '', role: isPlatformAdmin ? ROLES[0].value : 'viewer', hasConsent: true }}
          allowRoleSelection={isPlatformAdmin}
          onCancel={() => setModal(null)}
          onSubmit={createUser}
        />
      )}

      {canUpdateOrgUsers && modal?.mode === 'edit' && editingUser && (
        <UserModal
          mode="edit"
          initial={{ role: editingUser.role, active: editingUser.active, hasConsent: editingUser.hasConsent }}
          canAssignRole={canAssignUserRoles}
          onCancel={() => setModal(null)}
          onSubmit={(values) => saveEdit(editingUser.id, values)}
        />
      )}

      {isPlatformAdmin && deleteTarget && (
        <div
          role="presentation"
          onMouseDown={(e) => { if (e.target === e.currentTarget && !deleting) setDeleteTarget(null); }}
          style={{
            position: 'fixed', inset: 0, zIndex: 1000,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 'var(--ax-space-4)',
            background: 'rgba(15, 18, 25, 0.55)',
            backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)',
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-user-title"
            style={{
              width: '100%', maxWidth: 420,
              background: 'var(--ax-surface, #fff)',
              borderRadius: 'var(--ax-radius-lg, 12px)',
              border: '1px solid var(--ax-border)',
              boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
            }}
          >
            <div className="ax-card__header">
              <div className="ax-card__titles">
                <h2 className="ax-card__title" id="delete-user-title" style={{ color: 'var(--ax-danger)' }}>
                  Delete user?
                </h2>
              </div>
              <button
                type="button"
                className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm"
                aria-label="Close"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6l-12 12" /><path d="M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="ax-card__body">
              <p style={{ margin: 0, color: 'var(--ax-text)', lineHeight: 1.6 }}>
                You are about to permanently delete{' '}
                <strong style={{ color: 'var(--ax-text-strong)' }}>{deleteTarget.email}</strong>.
              </p>
              <p style={{ marginTop: 'var(--ax-space-2)', marginBottom: 0, fontSize: 'var(--ax-text-sm)', color: 'var(--ax-danger)' }}>
                This action cannot be undone.
              </p>
            </div>
            <div className="ax-card__footer ax-cluster" style={{ justifyContent: 'flex-end', gap: 'var(--ax-space-3)' }}>
              <button
                type="button"
                className="ax-btn ax-btn--secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ax-btn ax-btn--danger"
                onClick={() => void handleDelete()}
                disabled={deleting}
                aria-busy={deleting}
              >
                <span className="ax-btn__label">{deleting ? <><LoaderCircle size={15} className="org-user-spin" /> Deleting…</> : 'Delete user'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default OrgUser;