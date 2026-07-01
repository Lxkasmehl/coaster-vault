import client from './client'

export interface Coaster {
  id: number
  brewery_id: number
  brewery_name: string | null
  shape: string | null
  country: string | null
  description: string | null
  front_image: string | null
  back_image: string | null
  source: string
  notes: string | null
  created_at: string
}

export interface CoasterListResponse {
  items: Coaster[]
  total: number
  page: number
  page_size: number
}

export interface ScanResult {
  status: 'duplicate' | 'existing_brewery' | 'new_brewery'
  confidence: number
  duplicate_coaster_id: number | null
  matched_brewery: { id: number; name: string } | null
  detected: {
    brewery_name: string | null
    shape: string | null
    country: string | null
    description: string | null
  }
  scan_token: string
  match_source: 'clip_full' | 'clip_partial' | 'ocr' | 'none' | null
}

export const listCoasters = (params?: { brewery_id?: number; shape?: string; page?: number; page_size?: number }) =>
  client.get<CoasterListResponse>('/coasters', { params }).then((r) => r.data)

export const getCoaster = (id: number) =>
  client.get<Coaster>(`/coasters/${id}`).then((r) => r.data)

export const deleteCoaster = (id: number) =>
  client.delete(`/coasters/${id}`)

export const updateCoaster = (
  id: number,
  data: Partial<Pick<Coaster, 'brewery_id' | 'shape' | 'country' | 'description' | 'notes'>>
) => client.patch<Coaster>(`/coasters/${id}`, data).then((r) => r.data)

export const analyzeScan = (front: Blob, back?: Blob | null): Promise<ScanResult> => {
  const form = new FormData()
  form.append('front', front, 'front.jpg')
  if (back) form.append('back', back, 'back.jpg')
  return client.post<ScanResult>('/scan/analyze', form).then((r) => r.data)
}

export const confirmScan = (payload: {
  scan_token: string
  action: 'mark_duplicate' | 'add_to_brewery' | 'create_brewery'
  brewery_id?: number
  brewery_name?: string
  overrides?: { shape?: string; country?: string; notes?: string }
}) => client.post<Coaster>('/scan/confirm', payload).then((r) => r.data)

export const importExcel = (file: File) => {
  const form = new FormData()
  form.append('file', file)
  return client.post('/import/excel', form).then((r) => r.data)
}

export const imageUrl = (filename: string) => `/api/coasters/image/${filename}`
