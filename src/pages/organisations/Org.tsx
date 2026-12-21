/*

 * Phause — Organisation overview (route "organisations/org").

 *

 * Same shell as OrgUser: an 11-column table (Id, Name, Domain Records,

 * Plan, Auth Ref, Auth Accept, Auth Signature, Auth At, Region, Disclaimer

 * Enabled, Action), 10-per-page pagination, a running total, and a

 * "Create Organisation" button (top-right) that pops a form as a centered,

 * blurred modal with Cancel. The eye-icon action hands the row to

 * `onViewOrganisation` so the host app can route to the detail page.

 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { useNavigate } from 'react-router-dom';

import { PageHead } from '../../components/shell/PageHead';

import { listOrganisations, createOrganisation as createOrganisationApi, recordAuthorization, deleteOrganisation } from '../../api/organisations/organisations.api';

import { useAuthStore } from '../../stores/auth.store';

import { useApiErrorHandler } from '../../hooks/useApiErrorHandler';

import { useToastFeedback } from '../../hooks/useToastFeedback';
import { Search, X, Eye, ShieldCheck, Trash2, Building2, LoaderCircle, CheckCircle2, AlertCircle } from 'lucide-react';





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

const ICON_CHECK = (

  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5l9 -9" /></svg>

);

/* ------------------------------------------------------------------- data */

export interface OrganisationRecord {

  id: string;

  name: string;

  verifyDomain: string[];

  plan: string;

  authRef: { label: string; url: string };

  authAccept: boolean;

  authSignature: string;

  authAt: string; // ISO timestamp

  region: string;

  disclaimerEnabled: boolean;

}



const PAGE_SIZE = 10;



const REGIONS = ['United States', 'United Kingdom', 'Germany', 'India', 'Canada', 'Australia', 'Singapore', 'Brazil'];



const formatDate = (iso: string) =>

  new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });



/* ---------------------------------------------------------------- modal */

interface CreateOrgFormState {

  name: string;

  region: string;

  disclaimerEnabled: boolean;

}



function CreateOrganisationModal({

  onCancel,

  onSubmit,

}: {

  onCancel: () => void;

  onSubmit: (values: CreateOrgFormState) => Promise<void> | void;

}) {

  const [name, setName] = useState('');

  const [region, setRegion] = useState(REGIONS[0]);

  const [disclaimerEnabled, setDisclaimerEnabled] = useState(true);



  const [busy, setBusy] = useState(false);

  const [error, setError] = useToastFeedback('', 'error');



  const titleId = 'org-modal-title';

  const handleSubmit = async (e: React.FormEvent) => {

    e.preventDefault();

    setBusy(true);

    setError('');

    try {

      await onSubmit({

        name: name.trim(),

        region,

        disclaimerEnabled,

      });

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

          maxWidth: 460,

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

            <h2 className="ax-card__title" id={titleId}>Create organisation</h2>

          </div>

          <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" aria-label="Close" onClick={onCancel}>

            {ICON_CLOSE}

          </button>

        </div>



        <form onSubmit={handleSubmit}>

          <div className="ax-card__body" style={{ paddingTop: 0, display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)' }}>

            <div className="ax-field">

              <label className="ax-field__label" htmlFor="co-name">Name</label>

              <input

                id="co-name"

                className="ax-input"

                type="text"

                placeholder="Acme Inc."

                value={name}

                onChange={(e) => setName(e.target.value)}

                required

              />

            </div>



            <p className="ax-field__hint">

              Verify email domains from SMTP Configuration by adding a DNS TXT record.

            </p>



            <div className="ax-field">

              <label className="ax-field__label" htmlFor="co-region">Region</label>

              <select id="co-region" className="ax-select" value={region} onChange={(e) => setRegion(e.target.value)}>

                {REGIONS.map((r) => (

                  <option key={r} value={r}>{r}</option>

                ))}

              </select>

            </div>



            <div className="ax-field">

              <label className="ax-field__label" htmlFor="co-disclaimer">Disclaimer enabled</label>

              <select

                id="co-disclaimer"

                className="ax-select"

                value={disclaimerEnabled ? 'true' : 'false'}

                onChange={(e) => setDisclaimerEnabled(e.target.value === 'true')}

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

              <span className="ax-btn__label">{busy ? 'Creating…' : 'Create organisation'}</span>

            </button>

          </div>

        </form>

      </div>

    </div>

  );

}



/* ---------------------------------------------------------- RoE modal */

function RoEModal({

  org,

  onClose,

  onSuccess,

}: {

  org: OrganisationRecord;

  onClose: () => void;

  onSuccess: (updatedOrg: OrganisationRecord) => void;

}) {

  const [signatory, setSignatory] = useState(org.authSignature);

  const [docRef, setDocRef] = useState(org.authRef.label);

  const [docFile, setDocFile] = useState<string | null>(() => org.authRef.url.startsWith('data:') ? org.authRef.url : null);

  const [docFileName, setDocFileName] = useState(() => org.authRef.url ? 'Previously uploaded authorization document' : '');

  const [dragOver, setDragOver] = useState(false);

  const [fileError, setFileError] = useToastFeedback('', 'error');

  const [busy, setBusy] = useState(false);

  const [error, setError] = useToastFeedback('', 'error');

  const [succeeded, setSucceeded] = useState(false);



  const titleId = 'roe-modal-title';

  const inputRef = useRef<HTMLInputElement>(null);



  const ACCEPTED = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];

  const MAX_BYTES = 5 * 1024 * 1024; // 5 MB



  function processFile(file: File) {

    setFileError('');

    if (!ACCEPTED.includes(file.type)) {

      setFileError('Only PDF, PNG, JPG, WEBP, or GIF files are accepted.');

      return;

    }

    if (file.size > MAX_BYTES) {

      setFileError('File exceeds the 5 MB size limit. Please compress or choose a smaller file.');

      return;

    }

    const reader = new FileReader();

    reader.onload = () => {

      setDocFile(reader.result as string);

      setDocFileName(file.name);

      // Auto-fill docRef from filename (strip extension) if field is empty

      if (!docRef.trim()) {

        setDocRef(file.name.replace(/\.[^.]+$/, ''));

      }

    };

    reader.readAsDataURL(file);

  }



  function onFileInput(e: React.ChangeEvent<HTMLInputElement>) {

    const file = e.target.files?.[0];

    if (file) processFile(file);

    e.target.value = '';

  }



  function onDrop(e: React.DragEvent) {

    e.preventDefault();

    setDragOver(false);

    const file = e.dataTransfer.files?.[0];

    if (file) processFile(file);

  }



  function removeFile() {

    setDocFile(null);

    setDocFileName('');

    setFileError('');

  }



  const handleSubmit = async (e: React.FormEvent) => {

    e.preventDefault();

    setBusy(true);

    setError('');

    try {

      const updatedOrg = await recordAuthorization(org.id, signatory.trim(), docRef.trim(), docFile ?? undefined);

      setSucceeded(true);

      onSuccess(updatedOrg);

    } catch (err) {

      setError(err instanceof Error ? err.message : 'Something went wrong.');

      setBusy(false);

    }

  };



  const isPdf = docFile?.startsWith('data:application/pdf');



  return (

    <div

      role="presentation"

      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}

      style={{

        position: 'fixed', inset: 0, zIndex: 1000,

        display: 'flex', alignItems: 'center', justifyContent: 'center',

        padding: 'var(--ax-space-4)',

        background: 'rgba(15, 18, 25, 0.5)',

        backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)',

      }}

    >

      <div

        role="dialog"

        aria-modal="true"

        aria-labelledby={titleId}

        style={{

          width: '100%', maxWidth: 520,

          maxHeight: '90vh', overflowY: 'auto',

          background: 'var(--ax-surface, #fff)',

          borderRadius: 'var(--ax-radius-lg, 12px)',

          border: '1px solid var(--ax-border)',

          boxShadow: '0 20px 60px rgba(0,0,0,0.35)',

        }}

      >

        <div className="ax-card__header">

          <div className="ax-card__titles">

            <h2 className="ax-card__title" id={titleId}>Record Authorization — {org.name}</h2>

          </div>

          <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" aria-label="Close" onClick={onClose}>

            {ICON_CLOSE}

          </button>

        </div>



        {succeeded ? (

          <>

            <div className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--ax-space-3)', padding: 'var(--ax-space-6)', color: 'var(--ax-viz-emerald)', textAlign: 'center' }}>

              <span style={{ width: 48, height: 48 }}>{ICON_CHECK}</span>

              <p style={{ fontWeight: 'var(--ax-weight-medium)', color: 'var(--ax-text-strong)' }}>

                Authorization recorded successfully.

              </p>

            </div>

            <div className="ax-card__footer ax-cluster" style={{ justifyContent: 'flex-end' }}>

              <button type="button" className="ax-btn ax-btn--primary" onClick={onClose}>Done</button>

            </div>

          </>

        ) : (

          <form onSubmit={handleSubmit}>

            <div className="ax-card__body" style={{ paddingTop: 0, display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)' }}>



              {/* Signatory */}

              <div className="ax-field">

                <label className="ax-field__label" htmlFor="roe-signatory">Signatory name <span style={{ color: 'var(--ax-danger-500)' }}>*</span></label>

                <input id="roe-signatory" className="ax-input" type="text" placeholder="Jane Smith"

                  value={signatory} onChange={(e) => setSignatory(e.target.value)} required autoFocus />

              </div>



              {/* Doc ref */}

              <div className="ax-field">

                <label className="ax-field__label" htmlFor="roe-docref">Authorization document reference</label>

                <input id="roe-docref" className="ax-input" type="text" placeholder="e.g. SOW-2024-001"

                  value={docRef} onChange={(e) => setDocRef(e.target.value)} />

              </div>



              {/* File upload dropzone */}

              <div className="ax-field">

                <label className="ax-field__label">

                  Authorization document

                  <span style={{ marginLeft: 6, fontWeight: 400, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>

                    PDF or image, max 5 MB (optional)

                  </span>

                </label>



                {/* hidden file input */}

                <input ref={inputRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.gif" style={{ display: 'none' }}

                  onChange={onFileInput} />



                {docFile ? (

                  /* ── File preview ── */

                  <div style={{ border: '1px solid var(--ax-border)', borderRadius: 'var(--ax-radius-md)', overflow: 'hidden' }}>

                    {isPdf ? (

                      /* PDF preview via iframe */

                      <div style={{ position: 'relative', height: 220, background: 'var(--ax-surface-subtle)' }}>

                        <iframe

                          src={docFile}

                          title="Authorization document preview"

                          style={{ width: '100%', height: '100%', border: 'none' }}

                        />

                      </div>

                    ) : (

                      /* Image preview */

                      <div style={{ position: 'relative', maxHeight: 220, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ax-surface-subtle)' }}>

                        <img src={docFile} alt="Authorization document preview"

                          style={{ maxWidth: '100%', maxHeight: 220, objectFit: 'contain', display: 'block' }} />

                      </div>

                    )}

                    {/* File name bar + remove button */}

                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--ax-space-2)', padding: 'var(--ax-space-2) var(--ax-space-3)', background: 'var(--ax-surface-raised)', borderTop: '1px solid var(--ax-border)' }}>

                      <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, color: 'var(--ax-accent)' }} aria-hidden="true">

                        <path d="M14 3v4a1 1 0 0 0 1 1h4" /><path d="M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z" />

                      </svg>

                      <span style={{ flex: 1, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{docFileName}</span>

                      <button type="button" onClick={removeFile} aria-label="Remove file"

                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ax-danger-500)', padding: 0, lineHeight: 1, flexShrink: 0 }}>

                        {ICON_CLOSE}

                      </button>

                    </div>

                  </div>

                ) : (

                  /* ── Dropzone ── */

                  <div

                    role="button"

                    tabIndex={0}

                    aria-label="Click or drag a file here to upload"

                    onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}

                    onDragLeave={() => setDragOver(false)}

                    onDrop={onDrop}

                    onClick={() => inputRef.current?.click()}

                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}

                    style={{

                      border: `2px dashed ${dragOver ? 'var(--ax-accent)' : 'var(--ax-border-strong)'}`,

                      borderRadius: 'var(--ax-radius-md)',

                      padding: 'var(--ax-space-6)',

                      textAlign: 'center',

                      cursor: 'pointer',

                      background: dragOver ? 'color-mix(in oklch,var(--ax-accent) 6%,transparent)' : 'var(--ax-surface-subtle)',

                      transition: 'border-color .15s, background .15s',

                      outline: 'none',

                    }}

                  >

                    <svg viewBox="0 0 24 24" width={32} height={32} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"

                      style={{ margin: '0 auto var(--ax-space-2)', color: 'var(--ax-text-subtle)' }} aria-hidden="true">

                      <path d="M14 3v4a1 1 0 0 0 1 1h4" />

                      <path d="M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z" />

                      <path d="M12 11v6" /><path d="M9.5 13.5l2.5 -2.5l2.5 2.5" />

                    </svg>

                    <p style={{ margin: 0, fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>

                      <span style={{ color: 'var(--ax-accent)', fontWeight: 600 }}>Click to browse</span> or drag &amp; drop

                    </p>

                    <p style={{ margin: '4px 0 0', fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>

                      PDF, PNG, JPG, WEBP, GIF — max 5 MB

                    </p>

                  </div>

                )}



                {fileError && (

                  <p className="ax-field__error" role="alert" style={{ marginTop: 'var(--ax-space-1)' }}>{fileError}</p>

                )}

              </div>



              {error && <p className="ax-field__error" role="alert">{error}</p>}

            </div>



            <div className="ax-card__footer ax-cluster" style={{ justifyContent: 'flex-end', gap: 'var(--ax-space-3)' }}>

              <button type="button" className="ax-btn ax-btn--secondary" onClick={onClose}>Cancel</button>

              <button type="submit" className={`ax-btn ax-btn--primary${busy ? ' is-loading' : ''}`} aria-busy={busy} disabled={busy}>

                <span className="ax-btn__spinner" aria-hidden="true" />

                <span className="ax-btn__label">Record authorization</span>

              </button>

            </div>

          </form>

        )}

      </div>

    </div>

  );

}



/* ------------------------------------------------------------------- page */

interface Props {

  /** Wire this to your router — receives the row so the detail page can load it. */

  onViewOrganisation?: (org: OrganisationRecord) => void;

}



type ToastState = { type: 'success' | 'error'; message: string } | null;

function OrganisationToast({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onClose, 4200);
    return () => window.clearTimeout(timer);
  }, [toast, onClose]);

  if (!toast) return null;
  const Icon = toast.type === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <div className={`org-toast org-toast--${toast.type}`} role="status" aria-live="polite">
      <span className="org-toast__icon"><Icon size={19} /></span>
      <span className="org-toast__message">{toast.message}</span>
      <button type="button" className="org-toast__close" onClick={onClose} aria-label="Dismiss notification"><X size={16} /></button>
    </div>
  );
}

function OrganisationTableSkeleton() {
  return (
    <>
      {Array.from({ length: 6 }).map((_, rowIndex) => (
        <tr className="org-skeleton-row" key={`org-skeleton-${rowIndex}`} aria-hidden="true">
          {Array.from({ length: 10 }).map((__, cellIndex) => (
            <td className="ax-table__td" key={cellIndex}>
              <span className={`org-skeleton org-skeleton--${cellIndex === 0 ? 'name' : cellIndex === 10 ? 'action' : 'cell'}`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function Org({ onViewOrganisation }: Props) {
  const navigate = useNavigate();
  const userRole = useAuthStore((s) => s.userRole);
  const isAdmin = userRole === 'admin' || userRole === null;
  const [orgs, setOrgs] = useState<OrganisationRecord[]>([]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [roeOrg, setRoeOrg] = useState<OrganisationRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OrganisationRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const handleApiError = useApiErrorHandler();

  const notify = (type: 'success' | 'error', message: string) => setToast({ type, message });

  useEffect(() => {
    let active = true;
    setLoading(true);
    listOrganisations()
      .then((data) => { if (active) setOrgs(data); })
      .catch((err: unknown) => {
        if (active) notify('error', handleApiError(err, 'Unable to load organisations.'));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredOrgs = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return orgs;
    return orgs.filter((org) => [
      org.id, org.name, ...(org.verifyDomain ?? []), org.plan,
      org.authRef?.label, org.authSignature, org.region,
      org.authAccept ? 'accepted true yes' : 'not accepted false',
      org.disclaimerEnabled ? 'disclaimer enabled true' : 'disclaimer disabled false',
      org.authAt,
    ].filter(Boolean).join(' ').toLowerCase().includes(query));
  }, [orgs, search]);

  const total = filteredOrgs.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * PAGE_SIZE;
  const rows = useMemo(() => filteredOrgs.slice(start, start + PAGE_SIZE), [filteredOrgs, start]);

  const goToPage = (p: number) => setPage(Math.min(Math.max(1, p), pageCount));

  const createOrganisation = async (values: CreateOrgFormState) => {
    try {
      const created = await createOrganisationApi(values);
      setOrgs((prev) => [created, ...prev]);
      setSearch('');
      setPage(1);
      setCreateOpen(false);
      notify('success', `${created.name} has been created successfully.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to create organisation.';
      notify('error', message);
      throw err;
    }
  };

  const handleView = (org: OrganisationRecord) => {
    if (onViewOrganisation) {
      onViewOrganisation(org);
      return;
    }
    navigate(`/organisations/org/${encodeURIComponent(org.id)}`, { state: { organisation: org } });
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const deletedName = deleteTarget.name;
      await deleteOrganisation(deleteTarget.id);
      setOrgs((prev) => prev.filter((org) => org.id !== deleteTarget.id));
      setDeleteTarget(null);
      notify('success', `${deletedName} has been deleted.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete organisation.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <style>{`
        .org-list-toolbar{display:flex;align-items:center;justify-content:space-between;gap:18px;width:100%;flex-wrap:wrap}
        .org-search{position:relative;display:flex;align-items:center;width:min(100%,360px);min-width:220px}
        .org-search__icon{position:absolute;left:13px;color:var(--ax-text-subtle);pointer-events:none;transition:color .2s ease}
        .org-search:focus-within .org-search__icon{color:var(--ax-accent)}
        .org-search__input{width:100%;height:40px;padding:0 38px 0 39px;border:1px solid var(--ax-border);border-radius:10px;background:var(--ax-surface-subtle);color:var(--ax-text-strong);font:inherit;font-size:13px;outline:none;transition:border-color .2s ease,box-shadow .2s ease,background .2s ease}
        .org-search__input:focus{border-color:var(--ax-accent);background:var(--ax-surface);box-shadow:0 0 0 3px color-mix(in srgb,var(--ax-accent) 13%,transparent)}
        .org-search__clear{position:absolute;right:8px;display:grid;place-items:center;width:26px;height:26px;border:0;border-radius:7px;background:transparent;color:var(--ax-text-muted);cursor:pointer;transition:background .2s,color .2s}
        .org-search__clear:hover{background:var(--ax-surface-raised);color:var(--ax-text-strong)}
        .org-actions{display:flex;align-items:center;justify-content:flex-end;gap:7px;white-space:nowrap}
        .org-action-btn{position:relative;display:grid;place-items:center;width:34px;height:34px;border:1px solid var(--ax-border);border-radius:9px;background:var(--ax-surface);color:var(--ax-text-muted);cursor:pointer;transition:transform .2s ease,border-color .2s ease,background .2s ease,color .2s ease,box-shadow .2s ease}
        .org-action-btn svg{transition:transform .22s cubic-bezier(.2,.8,.2,1)}
        .org-action-btn:hover{transform:translateY(-2px);border-color:var(--ax-accent);background:color-mix(in srgb,var(--ax-accent) 8%,var(--ax-surface));color:var(--ax-accent);box-shadow:0 5px 13px rgba(15,23,42,.08)}
        .org-action-btn:hover svg{transform:scale(1.12)}
        .org-action-btn--auth:hover{border-color:#15966d;color:#15966d;background:rgba(21,150,109,.08)}
        .org-action-btn--delete:hover{border-color:var(--ax-danger);color:var(--ax-danger);background:color-mix(in srgb,var(--ax-danger) 8%,var(--ax-surface))}
        .org-action-btn:focus-visible,.org-search__clear:focus-visible{outline:3px solid color-mix(in srgb,var(--ax-accent) 35%,transparent);outline-offset:2px}
        .org-skeleton{display:block;height:12px;border-radius:6px;background:linear-gradient(90deg,var(--ax-surface-raised) 20%,color-mix(in srgb,var(--ax-border) 65%,white) 38%,var(--ax-surface-raised) 58%);background-size:220% 100%;animation:org-shimmer 1.35s ease-in-out infinite}
        .org-skeleton--name{width:112px}.org-skeleton--cell{width:76px}.org-skeleton--action{width:88px;height:28px;margin-left:auto}
        @keyframes org-shimmer{0%{background-position:100% 0}100%{background-position:-100% 0}}
        .org-toast{position:fixed;z-index:1200;top:22px;right:22px;display:flex;align-items:center;gap:11px;max-width:min(420px,calc(100vw - 32px));padding:13px 14px;border:1px solid var(--ax-border);border-radius:12px;background:var(--ax-surface, #fff);color:var(--ax-text-strong);box-shadow:0 14px 40px rgba(15,23,42,.16);animation:org-toast-in .25s ease-out}
        .org-toast--success .org-toast__icon{color:#15966d}.org-toast--error .org-toast__icon{color:var(--ax-danger)}
        .org-toast__message{flex:1;font-size:13px;line-height:1.5}.org-toast__close{display:grid;place-items:center;width:27px;height:27px;border:0;border-radius:7px;background:transparent;color:var(--ax-text-muted);cursor:pointer}
        .org-toast__close:hover{background:var(--ax-surface-raised)}
        @keyframes org-toast-in{from{opacity:0;transform:translateY(-8px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}
        @media(max-width:640px){.org-list-toolbar{align-items:stretch}.org-search{width:100%;min-width:0}.org-toast{top:12px;right:12px}}
        @media(prefers-reduced-motion:reduce){.org-skeleton{animation:none}.org-action-btn,.org-action-btn svg,.org-search__input{transition:none}.org-toast{animation:none}}
      `}</style>

      <OrganisationToast toast={toast} onClose={() => setToast(null)} />

      <PageHead
        title="Organisations"
        subtitle="Every organisation on the platform and its authorization status."
        actions={userRole === 'admin' ? (
          <button type="button" className="ax-btn ax-btn--primary" onClick={() => setCreateOpen(true)}>
            {ICON_PLUS}<span className="ax-btn__label">Create Organisation</span>
          </button>
        ) : null}
      />

      <div className="ax-dash-grid">
        <section className="ax-card ax-col--12" role="region" aria-label="Organisations">
          <div className="ax-card__header">
            <div className="org-list-toolbar">
              <div className="ax-card__titles">
                <h2 className="ax-card__title">Organisations</h2>
                <p className="ax-card__subtitle">
                  {loading ? 'Loading organisations…' : `${total.toLocaleString()} of ${orgs.length.toLocaleString()} organisation${orgs.length === 1 ? '' : 's'}`}
                </p>
              </div>
              <label className="org-search" aria-label="Search organisations">
                <Search className="org-search__icon" size={17} />
                <input className="org-search__input" type="search" placeholder="Search organisations…" value={search}
                  onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
                {search && <button type="button" className="org-search__clear" onClick={() => { setSearch(''); setPage(1); }} aria-label="Clear search"><X size={15} /></button>}
              </label>
            </div>
          </div>

          <div className="ax-table-wrap" style={{ overflowX: 'auto' }}>
            <table className="ax-table ax-table--hover">
              <thead className="ax-table__head">
                <tr>
                  <th className="ax-table__th" scope="col">Name</th>
                  <th className="ax-table__th" scope="col">Domain records</th>
                  <th className="ax-table__th" scope="col">Plan</th>
                  <th className="ax-table__th" scope="col">Auth ref</th>
                  <th className="ax-table__th" scope="col">Auth accept</th>
                  <th className="ax-table__th" scope="col">Auth signature</th>
                  <th className="ax-table__th" scope="col">Auth at</th>
                  <th className="ax-table__th" scope="col">Region</th>
                  <th className="ax-table__th" scope="col">Disclaimer</th>
                  <th className="ax-table__th ax-table__th--num" scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? <OrganisationTableSkeleton /> : rows.map((o) => (
                  <tr key={o.id} className="ax-table__row">
                    <td className="ax-table__td" style={{ color: 'var(--ax-text-strong)', fontWeight: 'var(--ax-weight-medium)' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Building2 size={15} style={{ color: 'var(--ax-text-subtle)', flexShrink: 0 }} />{o.name}</span>
                    </td>
                    <td className="ax-table__td">
                      <div className="ax-cluster" style={{ gap: 'var(--ax-space-1)', flexWrap: 'wrap' }}>
                        {(o.verifyDomain ?? []).length ? o.verifyDomain.map((d) => <span key={d} className="ax-badge ax-badge--soft ax-badge--pill" style={{ fontSize: 'var(--ax-text-xs)' }}>{d}</span>) : <span style={{ color: 'var(--ax-text-subtle)' }}>—</span>}
                      </div>
                    </td>
                    <td className="ax-table__td">{o.plan ? `${o.plan} months` : '—'}</td>
                    <td className="ax-table__td">
                      {(() => {
                        const { label, url } = o.authRef ?? { label: '', url: '' };
                        if (!label) return <span style={{ color: 'var(--ax-text-subtle)' }}>—</span>;
                        if (url.startsWith('data:')) {
                          const handleDataUrl = () => {
                            const parts = url.match(/^data:([^;]+);base64,(.+)$/);
                            if (!parts) return;
                            const [, mimeType, b64] = parts;
                            const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
                            const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
                            window.open(blobUrl, '_blank', 'noopener,noreferrer');
                            setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
                          };
                          return <button type="button" onClick={handleDataUrl} className="ax-cluster" style={{ gap: 6, color: 'var(--ax-accent)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 'var(--ax-weight-medium)', whiteSpace: 'nowrap', padding: 0, font: 'inherit' }}><span aria-hidden="true">↗</span>{label}</button>;
                        }
                        if (url) return <a href={url} target="_blank" rel="noreferrer" className="ax-cluster" style={{ gap: 6, color: 'var(--ax-accent)', textDecoration: 'none', fontWeight: 'var(--ax-weight-medium)', whiteSpace: 'nowrap' }}>↗ {label}</a>;
                        return <span style={{ color: 'var(--ax-text-muted)', whiteSpace: 'nowrap' }}>{label}</span>;
                      })()}
                    </td>
                    <td className="ax-table__td"><span className={`ax-badge ax-badge--soft ax-badge--pill ${o.authAccept ? 'ax-badge--success' : 'ax-badge--warning'}`}><span className="ax-badge__dot" />{o.authAccept ? 'True' : 'False'}</span></td>
                    <td className="ax-table__td" style={{ fontStyle: 'italic', color: 'var(--ax-text-muted)' }}>{o.authSignature || '—'}</td>
                    <td className="ax-table__td" style={{ color: 'var(--ax-text-muted)', whiteSpace: 'nowrap' }}>{o.authAt ? formatDate(o.authAt) : '—'}</td>
                    <td className="ax-table__td" style={{ whiteSpace: 'nowrap' }}>{o.region || '—'}</td>
                    <td className="ax-table__td"><span className={`ax-badge ax-badge--soft ax-badge--pill ${o.disclaimerEnabled ? 'ax-badge--success' : 'ax-badge--warning'}`}><span className="ax-badge__dot" />{o.disclaimerEnabled ? 'Enabled' : 'Disabled'}</span></td>
                    <td className="ax-table__td ax-table__td--num">
                      <div className="org-actions">
                        <button type="button" className="org-action-btn" aria-label={`View ${o.name}`} title="View organisation" onClick={() => handleView(o)}><Eye size={16} /></button>
                        <button type="button" className="org-action-btn org-action-btn--auth" aria-label={`Record authorization for ${o.name}`} title="Record authorization" onClick={() => setRoeOrg(o)}><ShieldCheck size={16} /></button>
                        {isAdmin && <button type="button" className="org-action-btn org-action-btn--delete" aria-label={`Delete ${o.name}`} title="Delete organisation" onClick={() => setDeleteTarget(o)}><Trash2 size={16} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && rows.length === 0 && (
                  <tr><td className="ax-table__td" colSpan={10} style={{ textAlign: 'center', color: 'var(--ax-text-subtle)', padding: 'var(--ax-space-7)' }}>
                    <div style={{ display: 'grid', justifyItems: 'center', gap: 8 }}>
                      <Search size={23} />
                      <strong style={{ color: 'var(--ax-text-strong)' }}>{search ? 'No matching organisations' : 'No organisations yet'}</strong>
                      <span>{search ? 'Try a different name, domain, plan or region.' : 'Create an organisation to get started.'}</span>
                      {search && <button type="button" className="ax-btn ax-btn--secondary ax-btn--sm" onClick={() => setSearch('')}>Clear search</button>}
                    </div>
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="ax-card__footer ax-cluster" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>
              {loading ? 'Loading records…' : total === 0 ? 'Showing 0 of 0' : `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, total)} of ${total}`}
            </span>
            <div className="ax-cluster" style={{ gap: 'var(--ax-space-2)' }}>
              <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" aria-label="Previous page" onClick={() => goToPage(safePage - 1)} disabled={loading || safePage <= 1}>{ICON_CHEV_LEFT}</button>
              <span className="ax-num" style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-strong)', minWidth: 64, textAlign: 'center' }}>Page {safePage} of {pageCount}</span>
              <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" aria-label="Next page" onClick={() => goToPage(safePage + 1)} disabled={loading || safePage >= pageCount}>{ICON_CHEV_RIGHT}</button>
            </div>
          </div>
        </section>
      </div>

      {createOpen && <CreateOrganisationModal onCancel={() => setCreateOpen(false)} onSubmit={createOrganisation} />}

      {roeOrg && <RoEModal key={roeOrg.id} org={roeOrg} onClose={() => setRoeOrg(null)} onSuccess={(updatedOrg) => {
        setOrgs((prev) => prev.map((org) => org.id === updatedOrg.id ? updatedOrg : org));
        setRoeOrg(null);
        notify('success', `Authorization for ${updatedOrg.name} was recorded successfully.`);
      }} />}

      {deleteTarget && (
        <div role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !deleting) setDeleteTarget(null); }}
          style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'var(--ax-space-4)', background: 'rgba(15, 18, 25, 0.55)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}>
          <div role="dialog" aria-modal="true" aria-labelledby="delete-org-title" style={{ width: '100%', maxWidth: 420, background: 'var(--ax-surface, #fff)', borderRadius: 'var(--ax-radius-lg, 12px)', border: '1px solid var(--ax-border)', boxShadow: '0 20px 60px rgba(0,0,0,0.35)' }}>
            <div className="ax-card__header"><div className="ax-card__titles"><h2 className="ax-card__title" id="delete-org-title" style={{ color: 'var(--ax-danger)' }}>Delete organisation?</h2></div>
              <button type="button" className="ax-btn ax-btn--ghost ax-btn--icon ax-btn--sm" aria-label="Close" onClick={() => setDeleteTarget(null)} disabled={deleting}>{ICON_CLOSE}</button>
            </div>
            <div className="ax-card__body">
              <p style={{ margin: 0, color: 'var(--ax-text)', lineHeight: 1.6 }}>You are about to permanently delete <strong style={{ color: 'var(--ax-text-strong)' }}>{deleteTarget.name}</strong>. All users, campaigns, employees, and data belonging to this organisation will be lost.</p>
              <p style={{ marginTop: 'var(--ax-space-3)', marginBottom: 0, fontSize: 'var(--ax-text-sm)', color: 'var(--ax-danger)' }}>This action cannot be undone.</p>
            </div>
            <div className="ax-card__footer ax-cluster" style={{ justifyContent: 'flex-end', gap: 'var(--ax-space-3)' }}>
              <button type="button" className="ax-btn ax-btn--secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</button>
              <button type="button" className="ax-btn ax-btn--danger" onClick={() => void handleDelete()} disabled={deleting} aria-busy={deleting}>
                {deleting && <LoaderCircle size={15} className="ax-btn__icon" />}
                <span className="ax-btn__label">{deleting ? 'Deleting…' : 'Delete organisation'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default Org;