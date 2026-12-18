import { api } from './apiClient'

export interface SuperAdminOverview {
  totalUsers: number
  totalSellers: number
  totalProducts: number
  totalOrders: number
  totalRevenue: number
  activeSessions: number
  securityAlerts24h: number
  recentEvents: Array<Record<string, unknown>>
  recentAudit: Array<Record<string, unknown>>
}

export interface DatabaseMonitoring {
  connectionHealthy: boolean
  databaseName: string
  databaseSizeBytes: number
  tableCount: number
  tables: Array<{ name: string; estimatedRows: number; sizeBytes: number }>
  migrationStatus: string
  backupStatus: 'not_configured' | 'healthy' | 'failed'
  lastSuccessfulBackup: string | null
}

export async function fetchSuperAdminOverview(): Promise<SuperAdminOverview> {
  const response = await api.get<SuperAdminOverview>('/super-admin/overview')
  return response.data
}

export async function fetchSuperAdminDatabase(): Promise<DatabaseMonitoring> {
  const response = await api.get<DatabaseMonitoring>('/super-admin/database')
  return response.data
}

export async function fetchSuperAdminLogs(query: { category?: string; severity?: string; page?: number; per_page?: number } = {}) {
  const response = await api.get<Array<Record<string, unknown>>>('/super-admin/logs', { query })
  return {
    items: response.data ?? [],
    total: Number(response.meta?.pagination?.total ?? 0),
  }
}

export interface SuperAdminAuditEvent {
  id: number
  actorUserId: number | null
  actorName: string | null
  actorEmail: string | null
  action: string
  entityType: string
  entityId: number | null
  ipAddress: string | null
  details: Record<string, unknown>
  timestamp: string
}

export interface SuperAdminSecurityEvent {
  id: number
  successful: boolean
  severity: 'INFO' | 'WARNING'
  ipAddress: string | null
  timestamp: string
}

export interface SuperAdminAdministrator {
  id: number
  fullName: string
  email: string
  status: string
  lastLoginAt: string | null
  createdAt: string
  roles: string[]
}

export async function fetchSuperAdminSecurity(query: { q?: string; date_from?: string; page?: number; per_page?: number } = {}) {
  const response = await api.get<SuperAdminSecurityEvent[]>('/super-admin/security', { query })
  return { items: response.data ?? [], total: Number(response.meta?.pagination?.total ?? 0) }
}

export async function fetchSuperAdminAudit(query: { action?: string; entity_type?: string; q?: string; page?: number; per_page?: number } = {}) {
  const response = await api.get<SuperAdminAuditEvent[]>('/super-admin/audit', { query })
  return { items: response.data ?? [], total: Number(response.meta?.pagination?.total ?? 0) }
}

export async function fetchSuperAdminAdministrators(query: { role?: string; status?: string; q?: string; page?: number; per_page?: number } = {}) {
  const response = await api.get<SuperAdminAdministrator[]>('/super-admin/administrators', { query })
  return { items: response.data ?? [], total: Number(response.meta?.pagination?.total ?? 0) }
}

export async function updateSuperAdminAdministratorRoles(userId: number, roles: string[]) {
  const response = await api.put<{ id: number; roles: string[] }>(`/super-admin/administrators/${userId}/roles`, { roles })
  return response.data
}

export interface SecurityEvent {
  id: number
  requestId: string | null
  ruleCode: string
  category: string
  severity: 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  confidence: number
  action: 'ALLOWED' | 'BLOCKED' | 'AUTO_BLOCKED' | 'RATE_LIMITED'
  method: string
  endpoint: string
  queryKeys: string[]
  actorUserId: number | null
  actorName: string | null
  ipAddress: string | null
  userAgent: string | null
  responseStatus: number
  details: Record<string, unknown>
  timestamp: string
}

export interface SecuritySettings {
  monitoring_enabled: boolean
  automatic_blocking_enabled: boolean
  automatic_block_threshold: number
  automatic_block_window_minutes: number
  automatic_block_duration_minutes: number
  automatic_block_confidence_threshold: number
  event_retention_days: number
}

export interface SecurityIpRule {
  id: number
  ip_address: string
  rule_type: 'BLOCK' | 'ALLOWLIST'
  reason: string
  expires_at: string | null
  created_at: string
  updated_at: string
  active: number | boolean
}

export interface SecurityOverview {
  requests24h: number
  events24h: number
  highSeverity24h: number
  blockedRequests24h: number
  activeBlockedIps: number
  eventsByDay: Array<{ date: string; events: number; high_severity: number }>
  topCategories: Array<{ category: string; count: number }>
  topSources: Array<{ ip_address: string; count: number; last_seen: string }>
  settings: SecuritySettings
}

export interface SecurityRouteCoverage {
  method: string
  path: string
  authRequired: boolean
  middleware: string[]
  requests7d: number
  errors7d: number
  lastRequest: string | null
  securityEvents7d: number
  lastSecurityEvent: string | null
  telemetryCoverage: boolean
}

export async function fetchSecurityOverview(): Promise<SecurityOverview> {
  const response = await api.get<SecurityOverview>('/super-admin/security/overview')
  return response.data
}

export async function fetchSecurityEvents(query: {
  q?: string
  category?: string
  severity?: string
  action?: string
  page?: number
  per_page?: number
} = {}) {
  const response = await api.get<SecurityEvent[]>('/super-admin/security/events', { query })
  return { items: response.data ?? [], total: Number(response.meta?.pagination?.total ?? 0) }
}

export async function fetchSecurityEvent(id: number): Promise<SecurityEvent & {
  relatedEvents: Array<Record<string, unknown>>
  recentAccountEvents: Array<Record<string, unknown>>
  recentSessions: Array<Record<string, unknown>>
}> {
  const response = await api.get<SecurityEvent & {
    relatedEvents: Array<Record<string, unknown>>
    recentAccountEvents: Array<Record<string, unknown>>
    recentSessions: Array<Record<string, unknown>>
  }>(`/super-admin/security/events/${id}`)
  return response.data
}

export async function fetchSecurityIpRules(): Promise<SecurityIpRule[]> {
  const response = await api.get<SecurityIpRule[]>('/super-admin/security/ip-rules')
  return response.data ?? []
}

export async function createSecurityIpRule(input: {
  ip: string
  type: 'BLOCK' | 'ALLOWLIST'
  reason: string
  duration_minutes: number | null
}): Promise<SecurityIpRule> {
  const response = await api.post<SecurityIpRule>('/super-admin/security/ip-rules', input)
  return response.data
}

export async function deleteSecurityIpRule(id: number): Promise<void> {
  await api.delete(`/super-admin/security/ip-rules/${id}`)
}

export async function fetchSecurityRouteCoverage(): Promise<SecurityRouteCoverage[]> {
  const response = await api.get<SecurityRouteCoverage[]>('/super-admin/security/coverage')
  return response.data ?? []
}

export async function fetchSecuritySettings(): Promise<SecuritySettings> {
  const response = await api.get<SecuritySettings>('/super-admin/security/settings')
  return response.data
}

export async function updateSecuritySettings(settings: Partial<SecuritySettings>): Promise<SecuritySettings> {
  const response = await api.put<SecuritySettings>('/super-admin/security/settings', settings)
  return response.data
}
