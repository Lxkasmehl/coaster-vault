import { useRef, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { importExcel } from '../api/coasters'

export function SettingsPage() {
  const { logout } = useAuth()
  const fileRef = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{ inserted: number; updated: number; skipped: number } | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImporting(true)
    setImportResult(null)
    setImportError(null)
    try {
      const res = await importExcel(file)
      setImportResult(res)
    } catch {
      setImportError('Import fehlgeschlagen. Bitte Format prüfen.')
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div className="page-content">
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 24, color: 'var(--accent)' }}>
        ⚙️ Einstellungen
      </h2>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginBottom: 8, fontSize: 16 }}>Excel-Import</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 12 }}>
          Importiere deine bestehende Excel-Datei (Spalten: Sorte, Anzahl, Code)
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
          {importing ? 'Importiere...' : '📂 Excel-Datei auswählen'}
        </button>

        {importResult && (
          <div style={{ marginTop: 12, padding: 12, background: 'rgba(46,204,113,0.1)', borderRadius: 8 }}>
            <p style={{ color: 'var(--success)', fontSize: 14 }}>
              ✅ {importResult.inserted} neu · {importResult.updated} aktualisiert · {importResult.skipped} übersprungen
            </p>
          </div>
        )}
        {importError && (
          <p style={{ marginTop: 8, color: 'var(--danger)', fontSize: 14 }}>{importError}</p>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 8, fontSize: 16 }}>Account</h3>
        <button className="btn btn-danger btn-full" onClick={logout}>
          Ausloggen
        </button>
      </div>
    </div>
  )
}
