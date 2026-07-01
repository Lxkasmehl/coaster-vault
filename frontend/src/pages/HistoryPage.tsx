import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { listActivity, undoActivity, type ActivityLogEntry } from '../api/activity'
import styles from './HistoryPage.module.css'

const ACTION_LABEL: Record<ActivityLogEntry['action'], string> = {
  create: 'Neu',
  update: 'Geändert',
  delete: 'Gelöscht',
}

const ACTION_CLASS: Record<ActivityLogEntry['action'], string> = {
  create: styles.actionCreate,
  update: styles.actionUpdate,
  delete: styles.actionDelete,
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('de-DE', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

export function HistoryPage() {
  const navigate = useNavigate()
  const [entries, setEntries] = useState<ActivityLogEntry[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [undoingId, setUndoingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (p: number) => {
    setLoading(true)
    try {
      const res = await listActivity({ page: p, page_size: 50 })
      setEntries((prev) => (p === 1 ? res.items : [...prev, ...res.items]))
      setTotal(res.total)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(1)
  }, [load])

  const loadMore = () => {
    const next = page + 1
    setPage(next)
    load(next)
  }

  const undo = async (id: number) => {
    setUndoingId(id)
    setError(null)
    try {
      const updated = await undoActivity(id)
      setEntries((prev) => prev.map((e) => (e.id === id ? updated : e)))
    } catch {
      setError('Rückgängig machen fehlgeschlagen – Eintrag ist evtl. nicht mehr aktuell.')
    } finally {
      setUndoingId(null)
    }
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.header}>
        <button className={styles.backBtn} onClick={() => navigate('/settings')}>←</button>
        <span className={styles.headerName}>📜 Verlauf</span>
      </div>

      <div className={styles.content}>
        {error && <p style={{ color: 'var(--danger)', fontSize: 13, marginBottom: 12 }}>{error}</p>}

        {entries.length === 0 && !loading && (
          <div className="empty-state">
            <div className="emoji">📜</div>
            <p>Noch keine Aktivität</p>
          </div>
        )}

        <div className={styles.list}>
          {entries.map((e) => (
            <div key={e.id} className={`card ${styles.entry}`}>
              <span className={`${styles.actionBadge} ${ACTION_CLASS[e.action]}`}>
                {ACTION_LABEL[e.action]}
              </span>
              <div className={styles.entryBody}>
                <div className={`${styles.entrySummary} ${e.undone_at ? styles.entrySummaryUndone : ''}`}>
                  {e.summary}
                </div>
                <div className={styles.entryMeta}>
                  {formatDateTime(e.created_at)}
                  {e.undone_at && ' · rückgängig gemacht'}
                </div>
              </div>
              {e.undoable && (
                <button
                  className="btn btn-secondary"
                  style={{ padding: '8px 12px', fontSize: 13 }}
                  onClick={() => undo(e.id)}
                  disabled={undoingId === e.id}
                >
                  {undoingId === e.id ? '…' : 'Rückgängig'}
                </button>
              )}
            </div>
          ))}
        </div>

        {loading && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
            <div className="spinner" />
          </div>
        )}

        {entries.length < total && !loading && (
          <button className="btn btn-ghost btn-full" style={{ marginTop: 16 }} onClick={loadMore}>
            Mehr laden
          </button>
        )}
      </div>
    </div>
  )
}
