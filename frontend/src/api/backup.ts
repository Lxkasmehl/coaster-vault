import client from './client'

export interface BackupStatus {
  enabled: boolean
  last_run_at: string | null
  last_status: 'success' | 'error' | null
  last_detail: string | null
  next_run_at: string | null
  include_images: boolean
}

export const getBackupStatus = () =>
  client.get<BackupStatus>('/backup/status').then((r) => r.data)

export const runBackupNow = () =>
  client.post<BackupStatus>('/backup/run').then((r) => r.data)
