import { useEffect, useState } from 'react';
import { X, UploadCloud, Image, PenTool, CheckCircle2, LoaderCircle } from 'lucide-react';
import { API_BASE_URL } from '../../api/client';
import { getAppToken, useAuthStore } from '../../stores/auth.store';

type BrandingType = 'logo' | 'signature';

interface BrandingUploadResponse {
  message?: string;
  success?: boolean;
  url?: string;
  data?: {
    url?: string;
    message?: string;
  };
}

interface CertificateBrandingModalProps {
  onClose: () => void;
  onSuccess?: () => void;
}

export function CertificateBrandingModal({
  onClose,
  onSuccess,
}: CertificateBrandingModalProps) {
  const [logo, setLogo] = useState<File | null>(null);
  const [signature, setSignature] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [busy, onClose]);

  function validateFile(file: File, label: string): string {
    if (!file.type.startsWith('image/')) {
      return `${label} must be an image file.`;
    }

    return '';
  }

  function handleFileChange(
    type: BrandingType,
    file?: File,
  ) {
    if (!file) return;

    const validation = validateFile(
      file,
      type === 'logo' ? 'Logo' : 'Signature',
    );

    if (validation) {
      setError(validation);
      return;
    }

    setError('');
    setSuccess('');

    if (type === 'logo') {
      setLogo(file);
    } else {
      setSignature(file);
    }
  }

  async function uploadBranding(
    type: BrandingType,
    file: File,
  ) {
    const token = getAppToken();

    if (!token) {
      throw new Error('Your session has expired. Please sign in again.');
    }

    const orgId = useAuthStore.getState().orgId;

    if (!orgId) {
      throw new Error('Your organisation could not be identified. Please sign in again.');
    }

    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(
      `${API_BASE_URL}/api/training/certificate-branding/${type}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'x-tenant-id': orgId,
        },
        body: formData,
      },
    );

    const responseText = await response.text();

    let result: BrandingUploadResponse = {};

    try {
      result = responseText ? JSON.parse(responseText) : {};
    } catch {
      if (response.ok) return;
      throw new Error('The server returned an unreadable response.');
    }

    if (!response.ok) {
      throw new Error(
        result.message ||
        result.data?.message ||
        `Unable to upload ${type} (${response.status}).`,
      );
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');
    setSuccess('');

    if (!logo || !signature) {
      setError('Please select both your organisation logo and signature.');
      return;
    }

    setBusy(true);

    try {
      await uploadBranding('logo', logo);
      await uploadBranding('signature', signature);

      setSuccess('Certificate branding uploaded successfully.');
      onSuccess?.();

      window.setTimeout(onClose, 1000);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to upload certificate branding. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  function UploadCard({
    type,
    file,
    onChange,
  }: {
    type: BrandingType;
    file: File | null;
    onChange: (file?: File) => void;
  }) {
    const isLogo = type === 'logo';

    return (
      <div className="ax-certificate-upload-card">
        <div className="ax-certificate-upload-card__icon">
          {isLogo ? <Image size={21} /> : <PenTool size={21} />}
        </div>

        <div className="ax-certificate-upload-card__heading">
          <h3>{isLogo ? 'Organisation logo' : 'Authorised signature'}</h3>
          <p>
            {isLogo
              ? 'This logo will appear on your organisation certificates.'
              : 'Upload the signature that should appear on issued certificates.'}
          </p>
        </div>

        <label className="ax-certificate-dropzone">
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) => {
              onChange(event.target.files?.[0]);
              event.currentTarget.value = '';
            }}
            disabled={busy}
          />

          {file ? (
            <>
              <CheckCircle2 size={22} />
              <strong>{file.name}</strong>
              <span>
                {(file.size / 1024 / 1024).toFixed(2)} MB · Selected
              </span>
            </>
          ) : (
            <>
              <UploadCloud size={24} />
              <strong>Choose an image</strong>
              <span>PNG, JPG or WebP</span>
            </>
          )}
        </label>

        {file && (
          <button
            type="button"
            className="ax-certificate-remove"
            onClick={() => onChange(undefined)}
            disabled={busy}
          >
            Remove selected file
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className="ax-certificate-modal-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="ax-certificate-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="certificate-branding-title"
      >
        <header className="ax-certificate-modal__header">
          <div>
            <span className="ax-certificate-modal__eyebrow">
              CERTIFICATE CUSTOMISATION
            </span>
            <h2 id="certificate-branding-title">
              Make certificates yours
            </h2>
            <p>
              Add your organisation identity to the certificates issued
              to your employees.
            </p>
          </div>

          <button
            type="button"
            className="ax-certificate-modal__close"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
          >
            <X size={19} />
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          <div className="ax-certificate-modal__body">
            <div className="ax-certificate-upload-grid">
              <UploadCard
                type="logo"
                file={logo}
                onChange={(file) => handleFileChange('logo', file)}
              />

              <UploadCard
                type="signature"
                file={signature}
                onChange={(file) => handleFileChange('signature', file)}
              />
            </div>

            {error && (
              <div className="ax-certificate-message ax-certificate-message--error" role="alert">
                {error}
              </div>
            )}

            {success && (
              <div className="ax-certificate-message ax-certificate-message--success" role="status">
                <CheckCircle2 size={17} />
                {success}
              </div>
            )}

            <div className="ax-certificate-modal__note">
              <CheckCircle2 size={17} />
              Both images are required to complete certificate branding.
            </div>
          </div>

          <footer className="ax-certificate-modal__footer">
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
              disabled={busy || !logo || !signature}
            >
              {busy ? (
                <>
                  <LoaderCircle size={17} className="ax-certificate-spinner" />
                  Uploading...
                </>
              ) : (
                <>
                  <UploadCloud size={17} />
                  Save certificate branding
                </>
              )}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}