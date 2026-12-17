const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function getTenantBaseUrl(): URL {
  const configuredDomain = import.meta.env.VITE_TENANT_BASE_DOMAIN?.trim();
  if (!configuredDomain) return new URL(window.location.origin);

  const normalizedDomain = /^https?:\/\//i.test(configuredDomain)
    ? configuredDomain
    : `${window.location.protocol}//${configuredDomain}`;
  return new URL(normalizedDomain);
}

export function tenantUrlPreview(subdomain: string): string {
  const url = getTenantBaseUrl();
  url.hostname = `${subdomain}.${url.hostname}`;
  url.pathname = '';
  url.search = '';
  url.hash = '';
  return url.origin;
}

export function isTenantSubdomainHost(): boolean {
  const baseUrl = getTenantBaseUrl();
  const suffix = `.${baseUrl.hostname}`;
  const hostname = window.location.hostname.toLowerCase();
  if (!hostname.endsWith(suffix) || window.location.port !== baseUrl.port) {
    return false;
  }

  const subdomain = hostname.slice(0, -suffix.length);
  return SUBDOMAIN_PATTERN.test(subdomain);
}

export function createTenantHandoffUrl(
  tenantUrl: string,
  accessToken: string,
  refreshToken?: string,
): string {
  const destination = new URL('/auth/sso', tenantUrl);
  const handoff = new URLSearchParams({ access_token: accessToken });
  if (refreshToken) handoff.set('refresh_token', refreshToken);
  destination.hash = handoff.toString();
  return destination.toString();
}
