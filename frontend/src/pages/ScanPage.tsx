import { useState } from 'react'
import { CameraCapture } from '../components/Camera/CameraCapture'
import { analyzeScan, confirmScan, type ScanResult } from '../api/coasters'
import styles from './ScanPage.module.css'

type Step =
  | 'capture_front'
  | 'capture_back'
  | 'analyzing'
  | 'review'
  | 'confirming'
  | 'done'

export function ScanPage() {
  const [step, setStep] = useState<Step>('capture_front')
  const [frontBlob, setFrontBlob] = useState<Blob | null>(null)
  const [frontPreview, setFrontPreview] = useState<string | null>(null)
  const [backPreview, setBackPreview] = useState<string | null>(null)
  const [result, setResult] = useState<ScanResult | null>(null)
  const [breweryNameOverride, setBreweryNameOverride] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [savedCoasterId, setSavedCoasterId] = useState<number | null>(null)

  const reset = () => {
    setStep('capture_front')
    setFrontBlob(null)
    setFrontPreview(null)
    setBackPreview(null)
    setResult(null)
    setBreweryNameOverride('')
    setNotes('')
    setError(null)
    setSavedCoasterId(null)
  }

  const handleFront = (blob: Blob) => {
    setFrontBlob(blob)
    setFrontPreview(URL.createObjectURL(blob))
    setStep('capture_back')
  }

  const handleBack = (blob: Blob) => {
    setBackPreview(URL.createObjectURL(blob))
    startAnalysis(frontBlob!, blob)
  }

  const skipBack = () => startAnalysis(frontBlob!, null)

  const startAnalysis = async (front: Blob, back: Blob | null) => {
    setStep('analyzing')
    setError(null)
    try {
      const res = await analyzeScan(front, back)
      setResult(res)
      setBreweryNameOverride(res.detected.brewery_name || res.matched_brewery?.name || '')
      setStep('review')
    } catch {
      setError('Analyse fehlgeschlagen. Bitte nochmal versuchen.')
      setStep('capture_front')
    }
  }

  const handleConfirm = async (action: 'mark_duplicate' | 'add_to_brewery' | 'create_brewery') => {
    if (!result) return
    setStep('confirming')
    try {
      const payload: Parameters<typeof confirmScan>[0] = {
        scan_token: result.scan_token,
        action,
        overrides: { notes: notes || undefined },
      }
      if (action === 'add_to_brewery' && result.matched_brewery) {
        payload.brewery_id = result.matched_brewery.id
      }
      if (action === 'create_brewery') {
        payload.brewery_name = breweryNameOverride
      }
      const coaster = await confirmScan(payload)
      setSavedCoasterId(coaster.id)
      setStep('done')
    } catch {
      setError('Speichern fehlgeschlagen.')
      setStep('review')
    }
  }

  if (step === 'capture_front') {
    return (
      <div className={styles.page}>
        <h2 className={styles.heading}>Vorderseite fotografieren</h2>
        <CameraCapture onCapture={handleFront} label="Vorderseite aufnehmen" />
        {error && <p className={styles.error}>{error}</p>}
      </div>
    )
  }

  if (step === 'capture_back') {
    return (
      <div className={styles.page}>
        <div className={styles.preview}>
          {frontPreview && <img src={frontPreview} alt="Vorderseite" className={styles.thumb} />}
          <p className={styles.hint}>Vorderseite erfasst ✓</p>
        </div>
        <h2 className={styles.heading}>Rückseite fotografieren (optional)</h2>
        <CameraCapture onCapture={handleBack} label="Rückseite aufnehmen" />
        <button className="btn btn-ghost btn-full" style={{ marginTop: 12 }} onClick={skipBack}>
          Überspringen
        </button>
      </div>
    )
  }

  if (step === 'analyzing') {
    return (
      <div className={styles.center}>
        <div className="spinner" />
        <p style={{ marginTop: 20, color: 'var(--text-muted)' }}>Analysiere Bierdeckel...</p>
      </div>
    )
  }

  if ((step === 'review' || step === 'confirming') && result) {
    const isNew = result.status === 'new_brewery'
    const isExisting = result.status === 'existing_brewery'
    const isDuplicate = result.status === 'duplicate'

    return (
      <div className={styles.page}>
        <h2 className={styles.heading}>Ergebnis</h2>

        <div className={styles.previewRow}>
          {frontPreview && <img src={frontPreview} alt="Vorderseite" className={styles.previewImg} />}
          {backPreview && <img src={backPreview} alt="Rückseite" className={styles.previewImg} />}
        </div>

        <div className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <span
              className={`status-badge ${isDuplicate ? 'status-duplicate' : isExisting ? 'status-existing' : 'status-new'}`}
            >
              {isDuplicate ? 'Duplikat erkannt' : isExisting ? 'Brauerei bekannt' : 'Neue Brauerei'}
            </span>
            <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              {Math.round(result.confidence * 100)}% Konfidenz
            </span>
          </div>

          <label style={{ fontSize: 13, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
            Brauerei
          </label>
          <input
            className="input"
            value={breweryNameOverride}
            onChange={(e) => setBreweryNameOverride(e.target.value)}
            placeholder="Brauerei-Name"
            style={{ marginBottom: 12 }}
          />

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
            {result.detected.shape && (
              <>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Form:</span>
                <span className="shape-badge">{result.detected.shape}</span>
              </>
            )}
            {result.detected.country && (
              <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 8 }}>
                {result.detected.country}
              </span>
            )}
          </div>

          <label style={{ fontSize: 13, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
            Notizen (optional)
          </label>
          <input
            className="input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="z.B. Besonderheiten"
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {isDuplicate && (
            <button
              className="btn btn-danger btn-full"
              disabled={step === 'confirming'}
              onClick={() => handleConfirm('mark_duplicate')}
            >
              Als Duplikat markieren (nicht speichern)
            </button>
          )}
          {(isExisting || isDuplicate) && result.matched_brewery && (
            <button
              className="btn btn-primary btn-full"
              disabled={step === 'confirming'}
              onClick={() => handleConfirm('add_to_brewery')}
            >
              Zu „{result.matched_brewery.name}" hinzufügen
            </button>
          )}
          {(isNew || isExisting) && (
            <button
              className="btn btn-secondary btn-full"
              disabled={step === 'confirming'}
              onClick={() => handleConfirm('create_brewery')}
            >
              Als neue Brauerei speichern
            </button>
          )}
        </div>

        {error && <p className={styles.error}>{error}</p>}

        <button className="btn btn-ghost btn-full" style={{ marginTop: 16 }} onClick={reset}>
          Abbrechen
        </button>
      </div>
    )
  }

  if (step === 'done') {
    return (
      <div className={styles.center}>
        <div style={{ fontSize: 64 }}>✅</div>
        <h2 style={{ marginTop: 12 }}>Gespeichert!</h2>
        {savedCoasterId && (
          <p style={{ color: 'var(--text-muted)', marginTop: 4 }}>Bierdeckel #{savedCoasterId}</p>
        )}
        <button className="btn btn-primary" style={{ marginTop: 24 }} onClick={reset}>
          Weiteren scannen
        </button>
      </div>
    )
  }

  return null
}
