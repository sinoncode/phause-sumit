/*
 * Phause — Employees API (Steps 6.1–6.6 from the Postman collection).
 *
 * All routes use appToken (Bearer).
 * Endpoints:
 *   GET    /api/employees              — list all
 *   GET    /api/employees/:id          — get one
 *   POST   /api/employees              — create single
 *   POST   /api/employees/import/csv   — bulk import via CSV string
 *   PATCH  /api/employees/:id          — update
 *   DELETE /api/employees/:id          — soft-deactivate (204)
 */

import { apiClient, API_BASE_URL, ApiError } from '../client';
import { getAdminToken, getAppToken, useAuthStore } from '../../stores/auth.store';
import type { EmployeeRecord, EmployeeFormValues } from '../../pages/employees/Employees';

const adminEmployeesInFlight = new Map<string, Promise<EmployeeRecord[]>>();

function adapt(raw: Record<string, unknown>): EmployeeRecord {
  const [nameFirst = '', ...nameLastParts] = String(raw.name ?? '').trim().split(/\s+/);
  const firstName = String(raw.firstName ?? nameFirst);
  const lastName = String(raw.lastName ?? nameLastParts.join(' '));
  return {
    id:             String(raw.id ?? ''),
    organisationId: String(raw.organisationId ?? raw.organisation_id ?? raw.organizationId ?? raw.organization_id ?? raw.orgId ?? raw.org_id ?? ''),
    email:          String(raw.email ?? ''),
    firstName,
    lastName,
    name:           String(raw.name ?? [firstName, lastName].filter(Boolean).join(' ')),
    department:     String(raw.department ?? ''),
    jobRole:        String(raw.jobRole ?? ''),
    seniority:      (raw.seniority ?? 'mid') as EmployeeRecord['seniority'],
    hasConsent:     Boolean(raw.hasConsent ?? raw.has_consent ?? true),
  };
}

function adaptEmployeeList(raw: unknown): EmployeeRecord[] {
  if (!Array.isArray(raw)) throw new Error('The employees API returned an invalid response.');
  return raw.map((employee) => adapt(employee as Record<string, unknown>));
}

function getEmployeeRows(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') {
    throw new Error('The employees API returned an invalid response.');
  }

  const response = raw as Record<string, unknown>;
  const data = response.data;
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    const dataResponse = data as Record<string, unknown>;
    if (Array.isArray(dataResponse.employees)) return dataResponse.employees;
  }
  if (Array.isArray(response.employees)) return response.employees;

  throw new Error('The employees API returned an invalid response.');
}

export async function listEmployees(): Promise<EmployeeRecord[]> {
  return adaptEmployeeList(await apiClient.get<unknown[]>('/api/employees', getAppToken));
}

/** Fetch employees across all organisations with one platform-admin request. */
export function listAllAdminEmployees(): Promise<EmployeeRecord[]> {
  const token = getAdminToken();
  if (!token) throw new ApiError(401, null, 'Admin sign in is required.');

  const existingRequest = adminEmployeesInFlight.get(token);
  if (existingRequest) return existingRequest;

  const request = (async () => {
    const response = await fetch(`${API_BASE_URL}/api/admin/employees`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    const responseText = await response.text();
    let body: unknown = responseText;
    if (responseText) {
      try {
        body = JSON.parse(responseText) as unknown;
      } catch {
        if (response.ok) {
          throw new Error('The employees API returned an unreadable response.');
        }
      }
    }

    if (!response.ok) {
      const message =
        body && typeof body === 'object' && 'message' in body &&
        typeof body.message === 'string'
          ? body.message
          : `Unable to load employees across organisations (${response.status}).`;
      throw new ApiError(response.status, body, message);
    }

    return adaptEmployeeList(getEmployeeRows(body));
  })();

  adminEmployeesInFlight.set(token, request);
  request.then(
    () => {
      if (adminEmployeesInFlight.get(token) === request) {
        adminEmployeesInFlight.delete(token);
      }
    },
    () => {
      if (adminEmployeesInFlight.get(token) === request) {
        adminEmployeesInFlight.delete(token);
      }
    },
  );

  return request;
}

/** List employees for one tenant using the platform-admin tenant context. */
export async function listEmployeesForOrganization(organizationId: string): Promise<EmployeeRecord[]> {
  const token = getAdminToken();
  if (!token) throw new ApiError(401, null, 'Admin sign in is required.');

  const response = await fetch(`${API_BASE_URL}/api/employees`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'x-tenant-id': organizationId,
    },
  });

  if (!response.ok) {
    const responseText = await response.text();
    let body: unknown = responseText;
    try { body = JSON.parse(responseText) as unknown; } catch { /* Keep the response text for the API error. */ }
    throw new ApiError(response.status, body, `Unable to load employees for organization ${organizationId}.`);
  }

  return adaptEmployeeList(await response.json()).map((employee) => ({
    ...employee,
    organisationId: employee.organisationId || organizationId,
  }));
}

export async function createEmployee(values: EmployeeFormValues & { organisationId?: string }): Promise<EmployeeRecord> {
  const organizationId = values.organisationId ?? useAuthStore.getState().orgId;
  if (!organizationId) throw new Error('Select an organization before adding an employee.');
  const raw = await apiClient.post<Record<string, unknown>>('/api/employees', getAppToken, {
    email:          values.email,
    firstName:      values.firstName.trim(),
    lastName:       values.lastName.trim(),
    department:     values.department,
    jobRole:        values.jobRole,
    seniority:      values.seniority,
    hasConsent:     values.hasConsent,
    organizationId,
  });
  return adapt(raw);
}

export async function importEmployeesCsv(csv: string): Promise<EmployeeRecord[]> {
  const raw = await apiClient.post<unknown[]>('/api/employees/import/csv', getAppToken, { csv });
  if (!Array.isArray(raw)) return [];
  return raw.map((r) => adapt(r as Record<string, unknown>));
}

export async function updateEmployee(id: string, values: Partial<EmployeeFormValues>): Promise<EmployeeRecord> {
  const raw = await apiClient.patch<Record<string, unknown>>(
    `/api/employees/${encodeURIComponent(id)}`, getAppToken, values,
  );
  return adapt(raw);
}

export async function deleteEmployee(id: string): Promise<void> {
  await apiClient.delete<void>(`/api/employees/${encodeURIComponent(id)}`, getAppToken);
}
