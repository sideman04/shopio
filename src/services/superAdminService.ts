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
  return response.data
}
