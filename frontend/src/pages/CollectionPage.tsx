import { useState, useEffect, useCallback } from 'react'
import { listCoasters, type Coaster, imageUrl } from '../api/coasters'
import styles from './CollectionPage.module.css'

const SHAPES: { code: string; label: string }[] = [
  { code: 'R', label: 'Rund' },
  { code: 'E', label: 'Eckig' },
  { code: 'O', label: 'Oval' },
  { code: 'X', label: 'Unförmig' },
]

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function CoasterDetail({ coaster, onClose }: { coaster: Coaster; onClose: () => void }) {
  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <button className={styles.closeBtn} onClick={onClose}>✕</button>

        <div className={styles.modalImages}>
          {coaster.front_image && (
            <img src={imageUrl(coaster.front_image)} alt="Vorderseite" className={styles.modalImg} />
          )}
          {coaster.back_image && (
            <img src={imageUrl(coaster.back_image)} alt="Rückseite" className={styles.modalImg} />
          )}
        </div>

        <div className={styles.modalInfo}>
          <h3 className={styles.modalBrewery}>{coaster.brewery_name || '–'}</h3>
          <div className={styles.modalMeta}>
            {coaster.shape && (
              <span className="shape-badge">{coaster.shape}</span>
            )}
            {coaster.country && (
              <span className={styles.metaItem}>{coaster.country}</span>
            )}
            <span className={styles.metaItem}>#{coaster.id}</span>
            <span className={styles.metaItem}>{formatDate(coaster.created_at)}</span>
          </div>
          {coaster.notes && (
            <p className={styles.modalNotes}>{coaster.notes}</p>
          )}
        </div>
      </div>
    </div>
  )
}

export function CollectionPage() {
  const [coasters, setCoasters] = useState<Coaster[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [shapeFilter, setShapeFilter] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<Coaster | null>(null)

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
    <>
      <div className="page-content">
        <div className="section-header">
          <span className="section-title">🗂️ Sammlung</span>
          <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>{total} Bierdeckel</span>
        </div>

        {/* Shape filter */}
        <div className={styles.filters}>
          <button
            className={`btn ${shapeFilter === null ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setShapeFilter(null)}
          >
            Alle
          </button>
          {SHAPES.map(({ code, label }) => (
            <button
              key={code}
              title={label}
              className={`btn ${shapeFilter === code ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setShapeFilter(code)}
            >
              {code}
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
            <div key={c.id} className={styles.card} onClick={() => setSelected(c)}>
              {c.front_image ? (
                <img
                  src={imageUrl(c.front_image)}
                  alt={c.brewery_name || 'Bierdeckel'}
                  className={styles.img}
                />
              ) : (
                <div className={styles.placeholder}>🍺</div>
              )}
              <div className={styles.info}>
                <div className={styles.cardName}>{c.brewery_name || '–'}</div>
                {c.shape && <span className="shape-badge">{c.shape}</span>}
              </div>
              {c.back_image && <div className={styles.backIndicator} title="Hat Rückseite" />}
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

      {selected && <CoasterDetail coaster={selected} onClose={() => setSelected(null)} />}
    </>
  )
}
