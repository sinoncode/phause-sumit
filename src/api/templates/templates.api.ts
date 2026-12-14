/*
 * Phause — Templates API (Steps 7.1–7.4 from the Postman collection).
 *
 * All routes use appToken (Bearer).
 * Endpoints:
 *   GET    /api/templates          — list all
 *   GET    /api/templates/:id      — get one
 *   POST   /api/templates          — create
 *   PATCH  /api/templates/:id      — update (not in Postman but standard REST)
 *   DELETE /api/templates/:id      — delete
 */

import { apiClient } from '../client';
import { getAppToken } from '../../stores/auth.store';
import type { PhishingTemplate } from '../../pages/templates/Templates';

function booleanValue(value: unknown): boolean {
  return value === true || value === 1 || value === 'true' || value === '1';
}

function adapt(
  raw: Record<string, unknown>,
  fallback?: Pick<TemplateInput, 'isGlobal' | 'isCustom'>,
): PhishingTemplate {
  const isGlobal = raw.isGlobal ?? raw.is_global;
  const isCustom = raw.isCustom ?? raw.is_custom;
  return {
    id:                 String(raw.id ?? ''),
    name:               String(raw.name ?? ''),
    subject:            String(raw.subject ?? ''),
    htmlBody:           String(raw.htmlBody ?? raw.html_body ?? raw.body ?? ''),
    textBody:           String(raw.textBody ?? raw.text_body ?? ''),
    lureType:           (raw.lureType ?? raw.lure_type ?? 'urgency') as PhishingTemplate['lureType'],
    category:           (raw.category ?? 'credential-harvest') as PhishingTemplate['category'],
    difficulty:         (raw.difficulty ?? 'medium') as PhishingTemplate['difficulty'],
    disclaimerEnabled:  Boolean(raw.disclaimerEnabled ?? raw.disclaimer_enabled ?? false),
    isPremium:          booleanValue(raw.isPremium ?? raw.is_premium),
    requiresUpgrade:    booleanValue(raw.requiresUpgrade ?? raw.requires_upgrade),
    isGlobal:           isGlobal == null ? fallback?.isGlobal ?? false : booleanValue(isGlobal),
    isCustom:           isCustom == null ? fallback?.isCustom ?? false : booleanValue(isCustom),
  };
}

export type TemplateInput = Omit<PhishingTemplate, 'id' | 'requiresUpgrade'>;

export async function listTemplates(): Promise<PhishingTemplate[]> {
  const raw = await apiClient.get<unknown[]>('/api/templates', getAppToken);
  if (!Array.isArray(raw)) throw new Error('The templates API returned an invalid response.');
  return raw.map((r) => adapt(r as Record<string, unknown>));
}

export async function createTemplate(values: TemplateInput): Promise<PhishingTemplate> {
  const raw = await apiClient.post<Record<string, unknown>>('/api/templates', getAppToken, values);
  return adapt(raw, values);
}

export async function updateTemplate(id: string, values: TemplateInput): Promise<PhishingTemplate> {
  const raw = await apiClient.patch<Record<string, unknown>>(
    `/api/templates/${encodeURIComponent(id)}`, getAppToken, values,
  );
  return adapt(raw, values);
}

export async function deleteTemplate(id: string): Promise<void> {
  await apiClient.delete<void>(`/api/templates/${encodeURIComponent(id)}`, getAppToken);
}
