import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getBrewery, updateBrewery, deleteBrewery, type Brewery } from '../api/breweries'
import { listCoasters, type Coaster, imageUrl } from '../api/coasters'
import { CoasterDetailModal } from '../components/Coaster/CoasterDetailModal'
import styles from './BreweryDetailPage.module.css'

export function BreweryDetailPage() {
  const { breweryId } = useParams<{ breweryId: string }>()
  const navigate = useNavigate()
  const id = Number(breweryId)

  const [brewery, setBrewery] = useState<Brewery | null>(null)
  const [coasters, setCoasters] = useState<Coaster[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Coaster | null>(null)

  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [country, setCountry] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    Promise.all([getBrewery(id), listCoasters({ brewery_id: id, page_size: 200 })])
      .then(([b, c]) => {
        setBrewery(b)
        setCoasters(c.items)
        setTotal(c.total)
      })
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    if (!breweryId) return
    load()
  }, [breweryId, load])

  const startEdit = () => {
    if (!brewery) return
    setName(brewery.name)
    setCountry(brewery.country ?? '')
    setDescription(brewery.description ?? '')
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const updated = await updateBrewery(id, { name, country: country || undefined, description: description || undefined })
      setBrewery(updated)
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
      await deleteBrewery(id)
      navigate('/breweries')
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status
      setError(status === 409 ? 'Brauerei hat noch Bierdeckel – erst diese entfernen.' : 'Löschen fehlgeschlagen')
      setSaving(false)
      setConfirmingDelete(false)
    }
  }

  if (loading && !brewery) {
    return (
      <div className={styles.wrapper}>
        <div className={styles.content} style={{ display: 'flex', justifyContent: 'center', paddingTop: 48 }}>
          <div className="spinner" />
        </div>
      </div>
    )
  }

  return (
    <>
      <div className={styles.wrapper}>
        <div className={styles.header}>
          <button className={styles.backBtn} onClick={() => navigate('/breweries')}>←</button>
          <span className={styles.headerName}>{brewery?.name ?? '…'}</span>
        </div>

        <div className={styles.content}>
          {!editing ? (
            <>
              <div className="card" style={{ marginBottom: 16 }}>
                <div className={styles.field}>
                  <span className={styles.label}>Anzahl</span>
                  <span>{brewery?.effective_count}×</span>
                </div>
                {brewery?.country && (
                  <div className={styles.field}>
                    <span className={styles.label}>Land</span>
                    <span>{brewery.country}</span>
                  </div>
                )}
                {brewery?.description && (
                  <div className={styles.field}>
                    <span className={styles.label}>Beschreibung</span>
                    <span>{brewery.description}</span>
                  </div>
                )}
              </div>

              {!confirmingDelete ? (
                <div className={styles.actions}>
                  <button className="btn btn-secondary" onClick={startEdit}>✏️ Bearbeiten</button>
                  <button className="btn btn-danger" onClick={() => setConfirmingDelete(true)}>🗑️ Löschen</button>
                </div>
              ) : (
                <div className={styles.confirmBar}>
                  <span style={{ flex: 1, fontSize: 14 }}>Brauerei wirklich löschen?</span>
                  <button className="btn btn-secondary" onClick={() => setConfirmingDelete(false)} disabled={saving}>
                    Abbrechen
                  </button>
                  <button className="btn btn-danger" onClick={remove} disabled={saving}>
                    {saving ? '…' : 'Löschen'}
                  </button>
                </div>
              )}
              {error && <p style={{ color: 'var(--danger)', fontSize: 13, marginBottom: 16 }}>{error}</p>}
            </>
          ) : (
            <div className="card" style={{ marginBottom: 20 }}>
              <div className={styles.field}>
                <span className={styles.label}>Name</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className={styles.field}>
                <span className={styles.label}>Land</span>
                <input className="input" value={country} onChange={(e) => setCountry(e.target.value)} />
              </div>
              <div className={styles.field}>
                <span className={styles.label}>Beschreibung</span>
                <textarea
                  className="input"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              {error && <p style={{ color: 'var(--danger)', fontSize: 13, marginBottom: 8 }}>{error}</p>}
              <div className={styles.actions} style={{ marginBottom: 0 }}>
                <button className="btn btn-secondary" onClick={() => setEditing(false)} disabled={saving}>
                  Abbrechen
                </button>
                <button className="btn btn-primary" onClick={save} disabled={saving}>
                  {saving ? 'Speichern…' : 'Speichern'}
                </button>
              </div>
            </div>
          )}

          {coasters.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 0' }}>
              <div className="emoji">🍺</div>
              <p>Noch keine Bierdeckel</p>
            </div>
          ) : (
            <>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
                Bierdeckel ({total}):
              </p>
              <div className={styles.grid}>
                {coasters.map((c) => (
                  <div key={c.id} className={styles.card} onClick={() => setSelected(c)}>
                    {c.front_image ? (
                      <img src={imageUrl(c.front_image)} alt="Vorderseite" className={styles.thumb} />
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

      {selected && (
        <CoasterDetailModal
          coaster={selected}
          onClose={() => setSelected(null)}
          onUpdated={(updated) => {
            if (updated.brewery_id !== id) {
              setCoasters((prev) => prev.filter((c) => c.id !== updated.id))
              setTotal((t) => Math.max(0, t - 1))
              setSelected(null)
            } else {
              setCoasters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
              setSelected(updated)
            }
          }}
          onDeleted={(cid) => {
            setCoasters((prev) => prev.filter((c) => c.id !== cid))
            setTotal((t) => Math.max(0, t - 1))
            setSelected(null)
          }}
        />
      )}
    </>
  )
}
