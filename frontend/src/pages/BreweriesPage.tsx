import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { listBreweries, type Brewery } from '../api/breweries'
import styles from './BreweriesPage.module.css'

export function BreweriesPage() {
  const [breweries, setBreweries] = useState<Brewery[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(false)

  const load = useCallback(async (search: string, p: number) => {
    setLoading(true)
    try {
      const res = await listBreweries({ q: search, page: p, page_size: 50 })
      if (p === 1) setBreweries(res.items)
      else setBreweries((prev) => [...prev, ...res.items])
      setTotal(res.total)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setPage(1)
    load(q, 1)
  }, [q, load])

  const loadMore = () => {
    const next = page + 1
    setPage(next)
    load(q, next)
  }

  const hasMore = breweries.length < total

  return (
    <div className="page-content">
      <div className="section-header">
        <span className="section-title">🍺 Brauereien</span>
        <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>{total} gesamt</span>
      </div>

      <input
        className="input"
        placeholder="Suche..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
        style={{ marginBottom: 16 }}
      />

      {breweries.length === 0 && !loading && (
        <div className="empty-state">
          <div className="emoji">🍺</div>
          <p>Keine Brauereien gefunden</p>
        </div>
      )}

      <div className={styles.list}>
        {breweries.map((b) => (
          <Link key={b.id} to={`/breweries/${b.id}`} className={`card ${styles.row}`}>
            <div className={styles.name}>{b.name}</div>
            <div className={styles.meta}>
              {b.country && <span>{b.country}</span>}
              <span className={styles.count}>{b.effective_count}×</span>
            </div>
          </Link>
        ))}
      </div>

      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
          <div className="spinner" />
        </div>
      )}

      {hasMore && !loading && (
        <button className="btn btn-ghost btn-full" style={{ marginTop: 16 }} onClick={loadMore}>
          Mehr laden
        </button>
      )}
    </div>
  )
}
