import { AxiosHeaders } from 'axios';
import { BaseService } from '@/lib/services/core';
import type {
  AutomationAuditFilters,
  AutomationAuditPage,
  CleanupAutomationAuditResponse,
  MCPSettings,
} from './types';

export class AutomationService extends BaseService {
  protected static readonly basePath = '/api/v1/admin/automation';

  static getMCPSettings() {
    return this.get<MCPSettings>('/mcp');
  }

  static listAudit(
    filters: AutomationAuditFilters & { page: number; page_size: number },
    signal: AbortSignal,
  ) {
    return this.get<AutomationAuditPage>(
      '/audit-logs',
      { ...filters },
      { headers: new AxiosHeaders(), signal },
    );
  }

  static cleanupAudit(olderThanDays: number) {
    return this.post<CleanupAutomationAuditResponse>('/audit-logs/cleanup', {
      older_than_days: olderThanDays,
    });
  }

  static revokeGrants() {
    return this.delete<void>('/grants');
  }
}
