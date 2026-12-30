/*
 * Phause — Training & Remediation API (Step 11).
 *
 * Requests use the signed-in role's token; platform-admin requests are scoped
 * to the selected tenant by apiClient's x-tenant-id header.
 * Endpoints:
 *   11.1  POST   /api/training/modules              — Create training module
 *         PATCH  /api/training/modules/:id          — Update training module
 *   11.2  GET    /api/training/modules              — List training modules
 *   11.3  GET    /api/training/enrolments           — List training enrolments (who needs to do training)
 *   11.4  POST   /api/training/modules/:id/complete — Record training completion
 *   11.5  GET    /api/training/users/:userId/completions — List completions for an employee
 */

import { API_BASE_URL, ApiError, apiClient } from '../client';
import { getAdminToken, getAppToken, useAuthStore } from '../../stores/auth.store';
import {
  listEmployees,
  listEmployeesForOrganization,
} from '../employees/employees.api';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TrainingModule {
  id: string;
  title: string;
  category: string;
  contentRef: string;
  createdAt: string;
  description?: string;
  banner?: string;
  thumbnailUrl?: string;
  skillLevel?: string;
  completionTime?: number;
  tags?: string[];
  maxAttempts?: number;
  passingMarks?: number;
  attemptUntil?: string;
  totalSections?: number;
  organizationId?: string | null;


  name?: string;
slug?: string;
videos?: TrainingContentItem[];
materials?: TrainingContentItem[];
questions?: TrainingQuestion[];
employeeIds?: string[];
isGlobal?: boolean;
}

export interface TrainingEnrolment {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  moduleId: string;
  moduleTitle: string;
  enrolledAt: string;
  status: 'pending' | 'in_progress' | 'completed';
}

export interface TrainingCompletion {
  id: string;
  employeeId: string;
  moduleId: string;
  moduleTitle: string;
  completedAt: string;
  score: number | null;
}


export interface TrainingQuestion {
  type: 'multiple_choice' | 'true_false';
  question: string;
  options: string[];
  correctAnswer: number | string;
  correctAnswerText?: string;
}

export interface TrainingContentItem {
  title: string;
  type: 'video' | 'pdf' | 'image';
  contentRef: string;
  questions?: TrainingQuestion[];
}

export type TrainingModuleFormValues = Omit<TrainingModule, 'id' | 'createdAt'>;

// ── Adapters ──────────────────────────────────────────────────────────────────

function adaptModule(raw: Record<string, unknown>): TrainingModule {
  const materials = Array.isArray(raw.materials) ? raw.materials : [];
  const sections = raw.totalSections ?? raw.total_sections ?? materials.length;

  return {
    id:              String(raw.id ?? ''),
    title:           String(raw.title ?? raw.name ?? ''),
    category:        String(raw.category ?? ''),
    contentRef:      String(raw.contentRef ?? raw.content_ref ?? ''),
    createdAt:       String(raw.createdAt ?? raw.created_at ?? ''),
    description:     String(raw.description ?? ''),
    banner:          String(raw.banner ?? raw.bannerUrl ?? raw.banner_url ?? ''),
    thumbnailUrl:    String(raw.thumbnailUrl ?? raw.thumbnail_url ?? ''),
    skillLevel:      String(raw.skillLevel ?? raw.skill_level ?? raw.level ?? ''),
    completionTime:  raw.completionTime == null && raw.completion_time == null
      ? undefined
      : Number(raw.completionTime ?? raw.completion_time),
    tags:            Array.isArray(raw.tags)
      ? raw.tags.filter((tag): tag is string => typeof tag === 'string')
      : [],
    maxAttempts:     raw.maxAttempts == null && raw.max_attempts == null
      ? undefined
      : Number(raw.maxAttempts ?? raw.max_attempts),
    passingMarks:    raw.passingMarks == null && raw.passing_marks == null
      ? undefined
      : Number(raw.passingMarks ?? raw.passing_marks),
    attemptUntil:    String(raw.attemptUntil ?? raw.attempt_until ?? ''),
    totalSections:   Number(sections),
    organizationId: raw.organizationId == null && raw.organization_id == null
      ? null
      : String(raw.organizationId ?? raw.organization_id),


      name: String(raw.name ?? raw.title ?? ''),
slug: String(raw.slug ?? ''),
videos: Array.isArray(raw.videos)
  ? raw.videos as TrainingContentItem[]
  : [],
materials: Array.isArray(raw.materials)
  ? raw.materials as TrainingContentItem[]
  : [],
questions: Array.isArray(raw.questions)
  ? raw.questions as TrainingQuestion[]
  : [],
employeeIds: Array.isArray(raw.employeeIds)
  ? raw.employeeIds.map(String)
  : Array.isArray(raw.employee_ids)
    ? raw.employee_ids.map(String)
    : [],
isGlobal: raw.isGlobal === true || raw.is_global === true,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function updateTrainingModule(
  moduleId: string,
  values: Record<string, unknown>,
  organizationId?: string,
): Promise<TrainingModule> {
  const path = `/api/training/modules/${encodeURIComponent(moduleId)}`;
  const { userRole } = useAuthStore.getState();

  if (userRole === 'admin' && organizationId) {
    const token = getAdminToken();
    if (!token) throw new ApiError(401, null, 'Admin sign in is required.');

    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'x-tenant-id': organizationId,
      },
      body: JSON.stringify(values),
    });

    if (!response.ok) {
      const responseText = await response.text();
      let body: unknown = responseText;
      try { body = JSON.parse(responseText) as unknown; } catch { /* Keep the response text for the API error. */ }
      const message =
        body && typeof body === 'object' && 'message' in body &&
        typeof body.message === 'string'
          ? body.message
          : `Unable to update training module (${response.status}).`;
      throw new ApiError(response.status, body, message);
    }

    if (response.status === 204) return adaptModule({});

    const raw: unknown = await response.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('The training module API returned an invalid response.');
    }
    return adaptModule(raw as Record<string, unknown>);
  }

  const raw = await apiClient.patch<Record<string, unknown>>(path, getTrainingToken, values);

  return adaptModule(raw);
}

function getTrainingToken(): string | null {
  const { adminToken, orgId, userRole } = useAuthStore.getState();
  if (userRole === 'admin' && (!orgId || orgId === 'all')) {
    throw new Error('Select an organization before accessing training.');
  }
  return userRole === 'admin' ? adminToken : getAppToken();
}

function adaptEnrolment(
  raw: Record<string, unknown>,
  employee?: Awaited<ReturnType<typeof listEmployees>>[number],
  module?: TrainingModule,
): TrainingEnrolment {
  return {
    id:            String(raw.id ?? ''),
    employeeId:    String(raw.userId ?? raw.user_id ?? ''),
    employeeName:  employee?.name ?? '',
    employeeEmail: employee?.email ?? '',
    moduleId:      String(raw.moduleId ?? raw.module_id ?? ''),
    moduleTitle:   module?.title ?? '',
    enrolledAt:    String(raw.enrolledAt ?? raw.enrolled_at ?? ''),
    status:        raw.status === 'completed'
      ? 'completed'
      : raw.status === 'in_progress'
        ? 'in_progress'
        : 'pending',
  };
}

function adaptCompletion(raw: Record<string, unknown>): TrainingCompletion {
  return {
    id:          String(raw.id ?? ''),
    employeeId:  String(raw.employeeId ?? raw.employee_id ?? ''),
    moduleId:    String(raw.moduleId ?? raw.module_id ?? ''),
    moduleTitle: String(raw.moduleTitle ?? raw.module_title ?? raw.title ?? ''),
    completedAt: String(raw.completedAt ?? raw.completed_at ?? new Date().toISOString()),
    score:       raw.quizScore != null ? Number(raw.quizScore) : raw.score != null ? Number(raw.score) : null,
  };
}

// ── API functions ─────────────────────────────────────────────────────────────

/** 11.1 — Create a training module */
export async function createTrainingModule(values: TrainingModuleFormValues): Promise<TrainingModule> {
  const raw = await apiClient.post<Record<string, unknown>>('/api/training/modules', getTrainingToken, {
    name: values.title,
    category: values.category,
    contentRef: values.contentRef,
  });
  return adaptModule(raw);
}

/** 11.2 — List all training modules */
export async function listTrainingModules(): Promise<TrainingModule[]> {
  const raw = await apiClient.get<unknown[]>('/api/training/modules', getTrainingToken);
  if (!Array.isArray(raw)) throw new Error('The training modules API returned an invalid response.');
  return raw.map((r) => adaptModule(r as Record<string, unknown>));
}

export async function getTrainingModulePreview(
  moduleId: string,
): Promise<TrainingModule> {
  const raw = await apiClient.get<unknown>(
    `/api/training/modules/${encodeURIComponent(moduleId)}/preview`,
    getTrainingToken,
  );
  if (!isRecord(raw) || !isRecord(raw.module)) {
    throw new Error('The training preview API returned an invalid response.');
  }
  return adaptModule(raw.module);
}

export async function listAllAdminTrainingModules(
  organizationIds: string[],
): Promise<TrainingModule[]> {
  const token = getAdminToken();
  if (!token) throw new ApiError(401, null, 'Admin sign in is required.');

  const modules = await Promise.all(
    organizationIds.map(async (organizationId) => {
      const response = await fetch(`${API_BASE_URL}/api/training/modules`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          'x-tenant-id': organizationId,
        },
      });
      if (!response.ok) {
        throw new ApiError(
          response.status,
          await response.json().catch(() => null),
          `Unable to load training modules for organization ${organizationId}.`,
        );
      }
      const raw: unknown = await response.json();
      if (!Array.isArray(raw)) {
        throw new Error('The training modules API returned an invalid response.');
      }
      return raw.map((value) =>
        adaptModule({
          ...(value as Record<string, unknown>),
          organizationId:
            (value as Record<string, unknown>).organizationId ??
            (value as Record<string, unknown>).organization_id ??
            organizationId,
        }),
      );
    }),
  );

  const unique = new Map<string, TrainingModule>();
  for (const organizationModules of modules) {
    for (const module of organizationModules) {
      unique.set(module.id || `${module.organizationId}:${module.title}`, module);
    }
  }
  return [...unique.values()];
}

/** 11.3 — List training enrolments (who needs to do training) */
export async function listTrainingEnrolments(): Promise<TrainingEnrolment[]> {
  const { orgId, userRole } = useAuthStore.getState();
  const employeesRequest =
    userRole === 'admin'
      ? orgId
        ? listEmployeesForOrganization(orgId)
        : Promise.reject(new Error('Select an organization before loading training enrolments.'))
      : listEmployees();

  const [raw, employees, modules] = await Promise.all([
    apiClient.get<unknown[]>('/api/training/enrolments', getTrainingToken),
    employeesRequest,
    listTrainingModules(),
  ]);
  if (!Array.isArray(raw)) throw new Error('The training enrolments API returned an invalid response.');
  const employeesById = new Map(employees.map((employee) => [employee.id, employee]));
  const modulesById = new Map(modules.map((module) => [module.id, module]));
  return raw.map((value) => {
    const item = value as Record<string, unknown>;
    const userId = String(item.userId ?? item.user_id ?? '');
    const moduleId = String(item.moduleId ?? item.module_id ?? '');
    return adaptEnrolment(item, employeesById.get(userId), modulesById.get(moduleId));
  });
}

/** 11.4 — Record a training completion */
export async function recordTrainingCompletion(payload: {
  employeeId: string;
  moduleId: string;
  score?: number;
}): Promise<TrainingCompletion> {
  const raw = await apiClient.post<Record<string, unknown>>(
    `/api/training/modules/${encodeURIComponent(payload.moduleId)}/complete`, getTrainingToken, {
      userId: payload.employeeId,
      quizScore: payload.score,
    },
  );
  return adaptCompletion(raw);
}

/** 11.5 — List completions for a specific employee */
export async function listCompletionsForEmployee(employeeId: string): Promise<TrainingCompletion[]> {
  const raw = await apiClient.get<unknown[]>(
    `/api/training/users/${encodeURIComponent(employeeId)}/completions`, getTrainingToken,
  );
  if (!Array.isArray(raw)) throw new Error('The training completions API returned an invalid response.');
  return raw.map((r) => adaptCompletion(r as Record<string, unknown>));
}

export interface PublicTrainingAccess {
  module: Record<string, unknown>;
  employee: {
    id: string;
    name: string;
    email: string;
  };
  status: 'pending' | 'completed';
  expiresAt: string;
}

export async function assignTraining(
  moduleId: string,
  employeeIds: string[],
): Promise<{ assignedCount: number; deliveries: unknown[] }> {
  return apiClient.post(
    `/api/training/modules/${encodeURIComponent(moduleId)}/assign`,
    getTrainingToken,
    { employeeIds },
  );
}

export async function getPublicTraining(token: string): Promise<PublicTrainingAccess> {
  const response = await fetch(
    `${API_BASE_URL}/api/training/access/${encodeURIComponent(token)}`,
    { headers: { Accept: 'application/json' }, cache: 'no-store' },
  );
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      typeof body?.message === 'string'
        ? body.message
        : 'This training link is invalid or has expired.',
    );
  }
  return body as PublicTrainingAccess;
}

export async function completePublicTraining(
  token: string,
  quizScore: number,
): Promise<{ completed: true; quizScore: number }> {
  const response = await fetch(
    `${API_BASE_URL}/api/training/access/${encodeURIComponent(token)}/complete`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ quizScore }),
    },
  );
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      typeof body?.message === 'string'
        ? body.message
        : 'Unable to complete this training.',
    );
  }
  return body as { completed: true; quizScore: number };
}
