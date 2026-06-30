import { useState, useEffect } from 'react'
import { useParams, useLocation, useNavigate } from 'react-router-dom'
import { getBrewery, type Brewery } from '../api/breweries'
import { listCoasters, type Coaster, imageUrl } from '../api/coasters'
import styles from './IntakeDetailPage.module.css'

function CoasterModal({ coaster, onClose }: { coaster: Coaster; onClose: () => void }) {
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
        <div style={{ padding: '0 4px' }}>
          {coaster.shape && <span className="shape-badge">{coaster.shape}</span>}
          {coaster.notes && (
            <p style={{ marginTop: 8, fontSize: 14, color: 'var(--text-muted)', fontStyle: 'italic' }}>
              {coaster.notes}
            </p>
          )}
          <p style={{ marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>
            #{coaster.id} · {new Date(coaster.created_at).toLocaleDateString('de-DE')}
          </p>
        </div>
      </div>
    </div>
  )
}

export function IntakeDetailPage() {
  const { breweryId } = useParams<{ breweryId: string }>()
  const location = useLocation()
  const navigate = useNavigate()

  const [brewery, setBrewery] = useState<Brewery | null>(null)
  const [coasters, setCoasters] = useState<Coaster[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Coaster | null>(null)

  const initialName = (location.state as { name?: string } | null)?.name

  useEffect(() => {
    if (!breweryId) return
    const id = Number(breweryId)
    setLoading(true)
    Promise.all([
      getBrewery(id),
      listCoasters({ brewery_id: id, page_size: 200 }),
    ])
      .then(([b, c]) => {
        setBrewery(b)
        setCoasters(c.items)
        setTotal(c.total)
      })
      .finally(() => setLoading(false))
  }, [breweryId])

  const name = brewery?.name ?? initialName ?? '…'
  const legacyCount = brewery?.legacy_count ?? 0
  const scannedCount = brewery?.scanned_count ?? 0
  const remaining = Math.max(0, legacyCount - scannedCount)
  const pct = legacyCount > 0 ? Math.min(100, Math.round((scannedCount / legacyCount) * 100)) : 0

  return (
    <>
      <div className={styles.wrapper}>
        {/* Header */}
        <div className={styles.header}>
          <button className={styles.backBtn} onClick={() => navigate('/intake')}>←</button>
          <span className={styles.headerName}>{name}</span>
        </div>

        <div className={styles.content}>
          {/* Progress card */}
          <div className="card" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontWeight: 600 }}>{scannedCount} von {legacyCount} Fotos</span>
              {remaining > 0 && (
                <span style={{ color: 'var(--accent)', fontSize: 14 }}>{remaining} offen</span>
              )}
              {remaining === 0 && (
                <span style={{ color: 'var(--success)', fontSize: 14 }}>✓ Vollständig</span>
              )}
            </div>
            <div className={styles.bar}>
              <div className={styles.barFill} style={{ width: `${pct}%` }} />
            </div>
          </div>

          {/* CTA button */}
          <button
            className="btn btn-primary btn-full"
            style={{ marginBottom: 20 }}
            onClick={() =>
              navigate(`/intake/${breweryId}/scan`, { state: { name } })
            }
          >
            {remaining > 0 ? `📷 Fotos hinzufügen (${remaining} offen)` : '📷 Weiteres Foto hinzufügen'}
          </button>

          {/* Already uploaded section */}
          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}>
              <div className="spinner" />
            </div>
          ) : coasters.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 0' }}>
              <div className="emoji">📷</div>
              <p>Noch keine Fotos hochgeladen</p>
            </div>
          ) : (
            <>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
                Bereits eingelegt ({total}):
              </p>
              <div className={styles.grid}>
                {coasters.map((c) => (
                  <div
                    key={c.id}
                    className={styles.card}
                    onClick={() => setSelected(c)}
                  >
                    {c.front_image ? (
                      <img
                        src={imageUrl(c.front_image)}
                        alt="Vorderseite"
                        className={styles.thumb}
                      />
                    ) : (
                      <div className={styles.placeholder}>🍺</div>
                    )}
                    {c.back_image && <div className={styles.backDot} />}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {selected && <CoasterModal coaster={selected} onClose={() => setSelected(null)} />}
    </>
  )
}
