import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { getBackupStatus, runBackupNow, type BackupStatus } from '../api/backup'

function formatDateTime(iso: string | null) {
  if (!iso) return '–'
  return new Date(iso).toLocaleString('de-DE', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

function BackupSection() {
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    getBackupStatus().then(setStatus).catch(() => setStatus(null))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const runNow = async () => {
    setRunning(true)
    setError(null)
    try {
      const updated = await runBackupNow()
      setStatus(updated)
      if (updated.last_status === 'error') setError(updated.last_detail || 'Backup fehlgeschlagen')
    } catch {
      setError('Backup fehlgeschlagen')
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <h3 style={{ marginBottom: 8, fontSize: 16 }}>Backup (Google Drive)</h3>

      {!status ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Status wird geladen…</p>
      ) : !status.enabled ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Noch nicht eingerichtet – Google Service Account &amp; Ordner-ID fehlen in der Server-Konfiguration.
        </p>
      ) : (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
          <div>Letzter Lauf: {formatDateTime(status.last_run_at)}
            {status.last_status && (
              <span style={{ color: status.last_status === 'success' ? 'var(--success)' : 'var(--danger)', marginLeft: 6 }}>
                {status.last_status === 'success' ? '✓' : '✗'}
              </span>
            )}
          </div>
          <div>Nächster Lauf: {formatDateTime(status.next_run_at)}</div>
          <div>Bilder-Backup: {status.include_images ? 'aktiv' : 'aus'}</div>
        </div>
      )}

      {error && <p style={{ color: 'var(--danger)', fontSize: 13, marginBottom: 8 }}>{error}</p>}

      <button className="btn btn-secondary btn-full" onClick={runNow} disabled={running || !status?.enabled}>
        {running ? 'Sichere…' : '☁️ Jetzt sichern'}
      </button>
    </div>
  )
}

export function SettingsPage() {
  const { logout } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="page-content">
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 24, color: 'var(--accent)' }}>
        ⚙️ Einstellungen
      </h2>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginBottom: 8, fontSize: 16 }}>Verlauf</h3>
        <button className="btn btn-secondary btn-full" onClick={() => navigate('/history')}>
          📜 Aktivitäts-Verlauf ansehen
        </button>
      </div>

      <BackupSection />

      <div className="card">
        <h3 style={{ marginBottom: 8, fontSize: 16 }}>Account</h3>
        <button className="btn btn-danger btn-full" onClick={logout}>
          Ausloggen
        </button>
      </div>
    </div>
  )
}
