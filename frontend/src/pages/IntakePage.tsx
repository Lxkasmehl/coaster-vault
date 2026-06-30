import { useState, useEffect, useRef, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { listBreweries, type Brewery } from '../api/breweries'
import { importExcel } from '../api/coasters'
import styles from './IntakePage.module.css'

export function IntakePage() {
  const [breweries, setBreweries] = useState<Brewery[]>([])
  const [loading, setLoading] = useState(true)
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{ inserted: number; updated: number; skipped: number } | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    load()
  }, [])

  const load = async () => {
    setLoading(true)
    try {
      const res = await listBreweries({ page_size: 200 })
      const imported = res.items
        .filter((b) => b.legacy_count > 0)
        .sort((a, b) => a.name.localeCompare(b.name, 'de'))
      setBreweries(imported)
    } finally {
      setLoading(false)
    }
  }

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImporting(true)
    setImportResult(null)
    setImportError(null)
    try {
      const res = await importExcel(file)
      setImportResult(res)
      // Reload brewery list after import
      await load()
    } catch {
      setImportError('Import fehlgeschlagen. Bitte Datei prüfen (.xlsx oder .xls).')
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const photosRemaining = (b: Brewery) => Math.max(0, b.legacy_count - b.scanned_count)
  const pct = (b: Brewery) =>
    Math.min(100, Math.round((b.scanned_count / b.legacy_count) * 100))
  const totalRemaining = breweries.reduce((sum, b) => sum + photosRemaining(b), 0)

  return (
    <div className="page-content">
      {/* Excel import card */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginBottom: 6, fontSize: 15 }}>Bestandsliste importieren</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 12 }}>
          Excel-Datei (.xlsx oder .xls) mit Spalten: Brauerei, Anzahl
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls"
          onChange={handleImport}
          style={{ display: 'none' }}
        />
        <button
          className="btn btn-secondary btn-full"
          onClick={() => fileRef.current?.click()}
          disabled={importing}
        >
          {importing ? 'Importiere…' : '📂 Excel-Datei auswählen'}
        </button>
        {importResult && (
          <p style={{ marginTop: 10, fontSize: 13, color: 'var(--success)' }}>
            ✅ {importResult.inserted} neu · {importResult.updated} aktualisiert · {importResult.skipped} übersprungen
          </p>
        )}
        {importError && (
          <p style={{ marginTop: 8, fontSize: 13, color: 'var(--danger)' }}>{importError}</p>
        )}
      </div>

      {/* Header */}
      <div className="section-header">
        <span className="section-title">📥 Fotos einpflegen</span>
        {!loading && breweries.length > 0 && (
          <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>
            {totalRemaining} offen
          </span>
        )}
      </div>

      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
          <div className="spinner" />
        </div>
      )}

      {!loading && breweries.length === 0 && (
        <div className="empty-state">
          <div className="emoji">📋</div>
          <p>Noch keine Bestandsliste importiert</p>
        </div>
      )}

      {!loading && breweries.length > 0 && totalRemaining === 0 && (
        <div className="empty-state">
          <div className="emoji">✅</div>
          <p>Alle Brauereien haben Fotos!</p>
        </div>
      )}

      <div className={styles.list}>
        {breweries.map((b) => {
          const rem = photosRemaining(b)
          const done = rem === 0
          const progress = pct(b)

          return (
            <div key={b.id} className={`card ${styles.row} ${done ? styles.done : ''}`}>
              <div className={styles.rowHeader}>
                <span className={styles.name}>{b.name}</span>
                <span className={styles.progress}>
                  {b.scanned_count}/{b.legacy_count}
                </span>
              </div>

              <div className={styles.bar}>
                <div className={styles.barFill} style={{ width: `${progress}%` }} />
              </div>

              {done ? (
                <p className={styles.doneLabel}>✓ Vollständig eingelegt</p>
              ) : (
                <button
                  className="btn btn-primary btn-full"
                  style={{ marginTop: 10 }}
                  onClick={() =>
                    navigate(`/intake/${b.id}`, { state: { name: b.name } })
                  }
                >
                  Fotos hinzufügen – {rem} offen
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
