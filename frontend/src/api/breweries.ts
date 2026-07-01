import client from './client'

export interface Brewery {
  id: number
  name: string
  name_normalized: string
  country: string | null
  description: string | null
  legacy_count: number
  scanned_count: number
  effective_count: number
  created_at: string
  updated_at: string
}

export interface BreweryListResponse {
  items: Brewery[]
  total: number
  page: number
  page_size: number
}

export const listBreweries = (params?: { q?: string; page?: number; page_size?: number }) =>
  client.get<BreweryListResponse>('/breweries', { params }).then((r) => r.data)

export const getBrewery = (id: number) =>
  client.get<Brewery>(`/breweries/${id}`).then((r) => r.data)

export const createBrewery = (data: { name: string; country?: string }) =>
  client.post<Brewery>('/breweries', data).then((r) => r.data)

export const updateBrewery = (id: number, data: Partial<Brewery>) =>
  client.patch<Brewery>(`/breweries/${id}`, data).then((r) => r.data)

export const deleteBrewery = (id: number) =>
  client.delete(`/breweries/${id}`)
