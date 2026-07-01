import { useState, useEffect } from 'react'
import { updateCoaster, deleteCoaster, imageUrl, type Coaster } from '../../api/coasters'
import { listBreweries, type Brewery } from '../../api/breweries'
import styles from './CoasterDetailModal.module.css'

const SHAPES: { code: string; label: string }[] = [
  { code: 'R', label: 'Rund' },
  { code: 'E', label: 'Eckig' },
  { code: 'O', label: 'Oval' },
  { code: 'X', label: 'Unförmig' },
]

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

interface Props {
  coaster: Coaster
  onClose: () => void
  onUpdated: (coaster: Coaster) => void
  onDeleted: (id: number) => void
}

export function CoasterDetailModal({ coaster, onClose, onUpdated, onDeleted }: Props) {
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [shape, setShape] = useState(coaster.shape ?? '')
  const [country, setCountry] = useState(coaster.country ?? '')
  const [notes, setNotes] = useState(coaster.notes ?? '')
  const [breweryId, setBreweryId] = useState(coaster.brewery_id)
  const [breweryName, setBreweryName] = useState(coaster.brewery_name ?? '')
  const [breweryQuery, setBreweryQuery] = useState('')
  const [breweryResults, setBreweryResults] = useState<Brewery[]>([])

  useEffect(() => {
    if (!editing || breweryQuery.trim().length < 2) {
      setBreweryResults([])
      return
    }
    const handle = setTimeout(() => {
      listBreweries({ q: breweryQuery, page_size: 8 }).then((res) => setBreweryResults(res.items))
    }, 250)
    return () => clearTimeout(handle)
  }, [breweryQuery, editing])

  const startEdit = () => {
    setShape(coaster.shape ?? '')
    setCountry(coaster.country ?? '')
    setNotes(coaster.notes ?? '')
    setBreweryId(coaster.brewery_id)
    setBreweryName(coaster.brewery_name ?? '')
    setBreweryQuery('')
    setBreweryResults([])
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const updated = await updateCoaster(coaster.id, {
        shape: shape || undefined,
        country: country || undefined,
        notes: notes || undefined,
        brewery_id: breweryId !== coaster.brewery_id ? breweryId : undefined,
      })
      onUpdated({ ...updated, brewery_name: breweryName })
      setEditing(false)
    } catch {
      setError('Speichern fehlgeschlagen')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    setSaving(true)
    setError(null)
    try {
      await deleteCoaster(coaster.id)
      onDeleted(coaster.id)
    } catch {
      setError('Löschen fehlgeschlagen')
      setSaving(false)
    }
  }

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

        {!editing ? (
          <div className={styles.modalInfo}>
            <h3 className={styles.modalBrewery}>{coaster.brewery_name || '–'}</h3>
            <div className={styles.modalMeta}>
              {coaster.shape && <span className="shape-badge">{coaster.shape}</span>}
              {coaster.country && <span className={styles.metaItem}>{coaster.country}</span>}
              <span className={styles.metaItem}>#{coaster.id}</span>
              <span className={styles.metaItem}>{formatDate(coaster.created_at)}</span>
            </div>
            {coaster.notes && <p className={styles.modalNotes}>{coaster.notes}</p>}

            {!confirmingDelete ? (
              <div className={styles.actions}>
                <button className="btn btn-secondary" onClick={startEdit}>✏️ Bearbeiten</button>
                <button className="btn btn-danger" onClick={() => setConfirmingDelete(true)}>🗑️ Löschen</button>
              </div>
            ) : (
              <div className={styles.confirmBar}>
                <span style={{ flex: 1, fontSize: 14 }}>Wirklich löschen?</span>
                <button className="btn btn-secondary" onClick={() => setConfirmingDelete(false)} disabled={saving}>
                  Abbrechen
                </button>
                <button className="btn btn-danger" onClick={remove} disabled={saving}>
                  {saving ? '…' : 'Löschen'}
                </button>
              </div>
            )}
            {error && <p style={{ color: 'var(--danger)', fontSize: 13, marginTop: 8 }}>{error}</p>}
          </div>
        ) : (
          <div className={styles.modalInfo}>
            <div className={styles.field}>
              <span className={styles.label}>Shape</span>
              <div className={styles.shapeRow}>
                {SHAPES.map((s) => (
                  <button
                    key={s.code}
                    type="button"
                    className={`${styles.shapeBtn} ${shape === s.code ? styles.shapeBtnActive : ''}`}
                    title={s.label}
                    onClick={() => setShape(s.code)}
                  >
                    {s.code}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.label}>Brauerei</span>
              <input
                className="input"
                value={breweryQuery || breweryName}
                placeholder="Brauerei suchen…"
                onChange={(e) => {
                  setBreweryQuery(e.target.value)
                  setBreweryName(e.target.value)
                }}
              />
              {breweryResults.length > 0 && (
                <div className={styles.breweryResults}>
                  {breweryResults.map((b) => (
                    <div
                      key={b.id}
                      className={styles.breweryResultItem}
                      onClick={() => {
                        setBreweryId(b.id)
                        setBreweryName(b.name)
                        setBreweryQuery('')
                        setBreweryResults([])
                      }}
                    >
                      {b.name}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.field}>
              <span className={styles.label}>Land</span>
              <input className="input" value={country} onChange={(e) => setCountry(e.target.value)} />
            </div>

            <div className={styles.field}>
              <span className={styles.label}>Notizen</span>
              <textarea
                className="input"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {error && <p style={{ color: 'var(--danger)', fontSize: 13, marginBottom: 8 }}>{error}</p>}

            <div className={styles.actions}>
              <button className="btn btn-secondary" onClick={() => setEditing(false)} disabled={saving}>
                Abbrechen
              </button>
              <button className="btn btn-primary" onClick={save} disabled={saving}>
                {saving ? 'Speichern…' : 'Speichern'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
