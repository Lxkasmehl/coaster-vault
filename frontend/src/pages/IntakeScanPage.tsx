import { useState, useRef, useEffect, type ChangeEvent } from 'react'
import { useParams, useLocation, useNavigate } from 'react-router-dom'
import { CameraCapture } from '../components/Camera/CameraCapture'
import { analyzeScan, confirmScan, type ScanResult } from '../api/coasters'
import { getBrewery } from '../api/breweries'
import styles from './IntakeScanPage.module.css'

type Step = 'capture_front' | 'capture_back' | 'analyzing' | 'result'

export function IntakeScanPage() {
  const { breweryId } = useParams<{ breweryId: string }>()
  const location = useLocation()
  const navigate = useNavigate()

  const [breweryName, setBreweryName] = useState<string>(
    (location.state as { name?: string } | null)?.name ?? ''
  )
  const [savedCount, setSavedCount] = useState(0)
  const [step, setStep] = useState<Step>('capture_front')
  const [frontBlob, setFrontBlob] = useState<Blob | null>(null)
  const [frontPreview, setFrontPreview] = useState<string | null>(null)
  const [backPreview, setBackPreview] = useState<string | null>(null)
  const [result, setResult] = useState<ScanResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const galleryRef = useRef<HTMLInputElement>(null)
  const galleryCallbackRef = useRef<((blob: Blob) => void) | null>(null)

  useEffect(() => {
    if (!breweryName && breweryId) {
      getBrewery(Number(breweryId))
        .then((b) => setBreweryName(b.name))
        .catch(() => {})
    }
  }, [breweryId, breweryName])

  const openGallery = (cb: (blob: Blob) => void) => {
    galleryCallbackRef.current = cb
    galleryRef.current?.click()
  }

  const handleGalleryChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) galleryCallbackRef.current?.(file)
    e.target.value = ''
  }

  const resetForNext = () => {
    setStep('capture_front')
    setFrontBlob(null)
    setFrontPreview(null)
    setBackPreview(null)
    setResult(null)
    setError(null)
  }

  const handleFront = (blob: Blob) => {
    setFrontBlob(blob)
    setFrontPreview(URL.createObjectURL(blob))
    setStep('capture_back')
  }

  const handleBack = (blob: Blob) => {
    setBackPreview(URL.createObjectURL(blob))
    analyze(frontBlob!, blob)
  }

  const analyze = async (front: Blob, back: Blob | null) => {
    setStep('analyzing')
    setError(null)
    try {
      const res = await analyzeScan(front, back)
      setResult(res)
      setStep('result')
    } catch {
      setError('Analyse fehlgeschlagen. Bitte nochmal versuchen.')
      setStep('capture_front')
    }
  }

  const saveCoaster = async () => {
    if (!result || !breweryId) return
    setSaving(true)
    try {
      await confirmScan({
        scan_token: result.scan_token,
        action: 'add_to_brewery',
        brewery_id: Number(breweryId),
      })
      setSavedCount((n) => n + 1)
      resetForNext()
    } catch {
      setError('Speichern fehlgeschlagen.')
    } finally {
      setSaving(false)
    }
  }

  const isDuplicate = result?.status === 'duplicate'

  return (
    <div className={styles.wrapper}>
      {/* Always-visible header */}
      <div className={styles.header}>
        <button className={styles.backBtn} onClick={() => navigate(`/intake/${breweryId}`, { state: { name: breweryName } })}>
          ←
        </button>
        <div className={styles.headerCenter}>
          <span className={styles.headerName}>{breweryName || '…'}</span>
          {savedCount > 0 && (
            <span className={styles.savedBadge}>{savedCount} gespeichert</span>
          )}
        </div>
      </div>

      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        className={styles.hiddenInput}
        onChange={handleGalleryChange}
      />

      {/* Step: capture front */}
      {step === 'capture_front' && (
        <div className={styles.page}>
          <h2 className={styles.heading}>Vorderseite</h2>
          <CameraCapture onCapture={handleFront} label="Vorderseite aufnehmen" />
          <button
            className="btn btn-ghost btn-full"
            style={{ marginTop: 12 }}
            onClick={() => openGallery(handleFront)}
          >
            Aus Galerie hochladen
          </button>
          {error && <p className={styles.error}>{error}</p>}
        </div>
      )}

      {/* Step: capture back */}
      {step === 'capture_back' && (
        <div className={styles.page}>
          <div className={styles.preview}>
            {frontPreview && (
              <img src={frontPreview} alt="Vorderseite" className={styles.thumb} />
            )}
            <p className={styles.hint}>Vorderseite erfasst ✓</p>
          </div>
          <h2 className={styles.heading}>Rückseite (optional)</h2>
          <CameraCapture onCapture={handleBack} label="Rückseite aufnehmen" />
          <button
            className="btn btn-ghost btn-full"
            style={{ marginTop: 12 }}
            onClick={() => openGallery(handleBack)}
          >
            Aus Galerie hochladen
          </button>
          <button
            className="btn btn-ghost btn-full"
            style={{ marginTop: 8 }}
            onClick={() => analyze(frontBlob!, null)}
          >
            Überspringen
          </button>
        </div>
      )}

      {/* Step: analyzing */}
      {step === 'analyzing' && (
        <div className={styles.center}>
          <div className="spinner" />
          <p style={{ marginTop: 20, color: 'var(--text-muted)' }}>Analysiere...</p>
        </div>
      )}

      {/* Step: result */}
      {step === 'result' && result && (
        <div className={styles.page}>
          <div className={styles.previewRow}>
            {frontPreview && (
              <img src={frontPreview} alt="Vorderseite" className={styles.previewImg} />
            )}
            {backPreview && (
              <img src={backPreview} alt="Rückseite" className={styles.previewImg} />
            )}
          </div>

          {isDuplicate ? (
            <div
              className="card"
              style={{ marginBottom: 16, borderColor: 'var(--danger)', borderWidth: 2 }}
            >
              <p style={{ fontWeight: 700, color: 'var(--danger)', marginBottom: 6 }}>
                Duplikat erkannt
              </p>
              <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                Dieser Bierdeckel ist bereits in deiner Sammlung.
                Du kannst ihn wahrscheinlich wegschmeißen.
              </p>
            </div>
          ) : (
            <div
              className="card"
              style={{ marginBottom: 16, borderColor: 'var(--success)', borderWidth: 2 }}
            >
              <p style={{ fontWeight: 700, color: 'var(--success)', marginBottom: 6 }}>
                Neues Design gefunden
              </p>
              <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                Wird als neuer Bierdeckel unter „{breweryName}" gespeichert.
              </p>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {isDuplicate ? (
              <>
                <button
                  className="btn btn-danger btn-full"
                  disabled={saving}
                  onClick={resetForNext}
                >
                  Überspringen – nächster Bierdeckel
                </button>
                <button
                  className="btn btn-secondary btn-full"
                  disabled={saving}
                  onClick={saveCoaster}
                >
                  Trotzdem speichern (neues Design)
                </button>
              </>
            ) : (
              <>
                <button
                  className="btn btn-primary btn-full"
                  disabled={saving}
                  onClick={saveCoaster}
                >
                  {saving ? 'Speichere…' : 'Speichern & weiter'}
                </button>
                <button
                  className="btn btn-ghost btn-full"
                  disabled={saving}
                  onClick={resetForNext}
                >
                  Überspringen
                </button>
              </>
            )}
          </div>

          {error && <p className={styles.error}>{error}</p>}
        </div>
      )}
    </div>
  )
}
