import client from './client'

export interface ActivityLogEntry {
  id: number
  entity_type: 'coaster' | 'brewery'
  entity_id: number
  action: 'create' | 'update' | 'delete'
  summary: string
  undone_at: string | null
  created_at: string
  undoable: boolean
}

export interface ActivityListResponse {
  items: ActivityLogEntry[]
  total: number
  page: number
  page_size: number
}

export const listActivity = (params?: { page?: number; page_size?: number }) =>
  client.get<ActivityListResponse>('/activity', { params }).then((r) => r.data)

export const undoActivity = (id: number) =>
  client.post<ActivityLogEntry>(`/activity/${id}/undo`).then((r) => r.data)
