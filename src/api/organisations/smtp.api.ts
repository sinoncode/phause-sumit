import { apiClient } from '../client';
import { getAppToken } from '../../stores/auth.store';

export interface OrganizationSmtpConfiguration {
  configured: boolean;
  host?: string;
  port?: number;
  username?: string;
  fromEmail?: string;
  fromName?: string | null;
  passwordConfigured: boolean;
}

export interface UpdateOrganizationSmtpInput {
  host: string;
  port: number;
  username: string;
  password?: string;
  fromEmail: string;
  fromName?: string;
}

export interface OrganizationSmtpTestResult {
  connected: true;
  testEmailSent: true;
  testEmailTo: string;
}

export interface DomainVerificationChallenge {
  domain: string;
  recordName: string;
  recordType: 'TXT';
  recordValue: string;
  expiresAt: string;
}

const endpoint = (organizationId: string) =>
  `/api/organizations/${encodeURIComponent(organizationId)}/smtp`;

const domainsEndpoint = (organizationId: string) =>
  `/api/organizations/${encodeURIComponent(organizationId)}/smtp/domains`;

export const organizationSmtpApi = {
  get(organizationId: string): Promise<OrganizationSmtpConfiguration> {
    return apiClient.get(endpoint(organizationId), getAppToken);
  },

  update(
    organizationId: string,
    configuration: UpdateOrganizationSmtpInput,
  ): Promise<OrganizationSmtpConfiguration> {
    return apiClient.patch(endpoint(organizationId), getAppToken, configuration);
  },

  test(organizationId: string): Promise<OrganizationSmtpTestResult> {
    return apiClient.post(`${endpoint(organizationId)}/test`, getAppToken);
  },

  listVerifiedDomains(
    organizationId: string,
  ): Promise<{ verifiedDomains: string[] }> {
    return apiClient.get(domainsEndpoint(organizationId), getAppToken);
  },

  startDomainVerification(
    organizationId: string,
    domain: string,
  ): Promise<DomainVerificationChallenge> {
    return apiClient.post(
      `${domainsEndpoint(organizationId)}/verification`,
      getAppToken,
      { domain },
    );
  },

  verifyDomain(
    organizationId: string,
    domain: string,
  ): Promise<{ verified: true; domain: string; verifiedDomains: string[] }> {
    return apiClient.post(
      `${domainsEndpoint(organizationId)}/verification/verify`,
      getAppToken,
      { domain },
    );
  },
};
