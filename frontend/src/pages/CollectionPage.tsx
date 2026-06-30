import { useState, useEffect, useCallback } from 'react'
import { listCoasters, type Coaster, imageUrl } from '../api/coasters'
import styles from './CollectionPage.module.css'

const SHAPES = ['E', 'R', 'X', 'O']

export function CollectionPage() {
  const [coasters, setCoasters] = useState<Coaster[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [shapeFilter, setShapeFilter] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async (shape: string | null, p: number) => {
    setLoading(true)
    try {
      const res = await listCoasters({ shape: shape || undefined, page: p, page_size: 50 })
      if (p === 1) setCoasters(res.items)
      else setCoasters((prev) => [...prev, ...res.items])
      setTotal(res.total)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setPage(1)
    load(shapeFilter, 1)
  }, [shapeFilter, load])

  const loadMore = () => {
    const next = page + 1
    setPage(next)
    load(shapeFilter, next)
  }

  return (
    <div className="page-content">
      <div className="section-header">
        <span className="section-title">🗂️ Sammlung</span>
        <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>{total} Bierdeckel</span>
      </div>

      <div className={styles.filters}>
        <button
          className={`btn ${shapeFilter === null ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setShapeFilter(null)}
        >
          Alle
        </button>
        {SHAPES.map((s) => (
          <button
            key={s}
            className={`btn ${shapeFilter === s ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setShapeFilter(s)}
          >
            {s}
          </button>
        ))}
      </div>

      {coasters.length === 0 && !loading && (
        <div className="empty-state">
          <div className="emoji">🗂️</div>
          <p>Noch keine Bierdeckel gescannt</p>
        </div>
      )}

      <div className={styles.grid}>
        {coasters.map((c) => (
          <div key={c.id} className={styles.card}>
            {c.front_image ? (
              <img src={imageUrl(c.front_image)} alt={c.brewery_name || 'Bierdeckel'} className={styles.img} />
            ) : (
              <div className={styles.placeholder}>🍺</div>
            )}
            <div className={styles.info}>
              <div className={styles.cardName}>{c.brewery_name || '–'}</div>
              {c.shape && <span className="shape-badge">{c.shape}</span>}
            </div>
          </div>
        ))}
      </div>

      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
          <div className="spinner" />
        </div>
      )}

      {coasters.length < total && !loading && (
        <button className="btn btn-ghost btn-full" style={{ marginTop: 16 }} onClick={loadMore}>
          Mehr laden
        </button>
      )}
    </div>
  )
}
