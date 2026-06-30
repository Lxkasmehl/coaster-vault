import { useState, useRef, useEffect, type ChangeEvent } from 'react'
import { CameraCapture } from '../components/Camera/CameraCapture'
import { analyzeScan, confirmScan, type ScanResult } from '../api/coasters'
import { listBreweries } from '../api/breweries'
import styles from './ScanPage.module.css'

type Step = 'capture_front' | 'capture_back' | 'analyzing' | 'review' | 'confirming' | 'done'

type BreweryOption = { id: number; name: string }

const STATUS_LABELS: Record<string, { label: string; cls: string; hint: string }> = {
  duplicate_clip:  { label: 'Duplikat erkannt',    cls: 'status-duplicate', hint: 'Beide Seiten stimmen mit einem vorhandenen Bierdeckel überein.' },
  duplicate_one:   { label: 'Mögliches Duplikat',  cls: 'status-duplicate', hint: 'Eine Seite stimmt stark überein. Vielleicht ein Duplikat?' },
  existing_clip:   { label: 'Brauerei erkannt',    cls: 'status-existing',  hint: 'Eine Seite ähnelt einem bekannten Bierdeckel – gleiche Brauerei, möglicherweise neues Design.' },
  existing_ocr:    { label: 'Brauerei per Text',   cls: 'status-existing',  hint: 'Brauerei wurde per Texterkennung gefunden. Bitte überprüfen.' },
  new_brewery:     { label: 'Neue Brauerei',        cls: 'status-new',       hint: 'Kein Treffer – bitte Brauereinamen eingeben oder suchen.' },
}

function getStatusKey(result: ScanResult): string {
  if (result.status === 'duplicate') {
    return result.match_source === 'clip_full' ? 'duplicate_clip' : 'duplicate_one'
  }
  if (result.status === 'existing_brewery') {
    return result.match_source === 'ocr' ? 'existing_ocr' : 'existing_clip'
  }
  return 'new_brewery'
}

export function ScanPage() {
  const [step, setStep] = useState<Step>('capture_front')
  const [frontBlob, setFrontBlob] = useState<Blob | null>(null)
  const [frontPreview, setFrontPreview] = useState<string | null>(null)
  const [backPreview, setBackPreview] = useState<string | null>(null)
  const [result, setResult] = useState<ScanResult | null>(null)

  // Brewery selection
  const [breweryInput, setBreweryInput] = useState('')
  const [selectedBrewery, setSelectedBrewery] = useState<BreweryOption | null>(null)
  const [breweryOptions, setBreweryOptions] = useState<BreweryOption[]>([])
  const [showDropdown, setShowDropdown] = useState(false)

  const [shapeOverride, setShapeOverride] = useState<string | null>(null)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [savedCoasterId, setSavedCoasterId] = useState<number | null>(null)

  // Single hidden file input for gallery uploads
  const galleryRef = useRef<HTMLInputElement>(null)
  const galleryCallbackRef = useRef<((blob: Blob) => void) | null>(null)

  const openGallery = (cb: (blob: Blob) => void) => {
    galleryCallbackRef.current = cb
    galleryRef.current?.click()
  }

  const handleGalleryChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) galleryCallbackRef.current?.(file)
    e.target.value = ''
  }

  // Brewery autocomplete — debounced, min 2 chars
  useEffect(() => {
    if (!breweryInput || breweryInput.length < 2) {
      setBreweryOptions([])
      setShowDropdown(false)
      return
    }
    const timer = setTimeout(async () => {
      try {
        const res = await listBreweries({ q: breweryInput, page_size: 6 })
        const opts = res.items.map((b) => ({ id: b.id, name: b.name }))
        setBreweryOptions(opts)
        setShowDropdown(opts.length > 0)
      } catch {
        setBreweryOptions([])
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [breweryInput])

  const reset = () => {
    setStep('capture_front')
    setFrontBlob(null)
    setFrontPreview(null)
    setBackPreview(null)
    setResult(null)
    setBreweryInput('')
    setSelectedBrewery(null)
    setBreweryOptions([])
    setShowDropdown(false)
    setShapeOverride(null)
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
      const initial = res.matched_brewery ?? null
      setSelectedBrewery(initial)
      setBreweryInput(initial?.name ?? res.detected.brewery_name ?? '')
      setShapeOverride(res.detected.shape ?? null)
      setStep('review')
    } catch {
      setError('Analyse fehlgeschlagen. Bitte nochmal versuchen.')
      setStep('capture_front')
    }
  }

  const onBreweryInputChange = (value: string) => {
    setBreweryInput(value)
    setSelectedBrewery(null) // typing clears the selection
  }

  const selectBreweryOption = (b: BreweryOption) => {
    setSelectedBrewery(b)
    setBreweryInput(b.name)
    setShowDropdown(false)
  }

  const handleSave = async () => {
    if (!result) return
    setStep('confirming')
    try {
      const overrides = { notes: notes || undefined, shape: shapeOverride || undefined }
      const coaster = selectedBrewery
        ? await confirmScan({ scan_token: result.scan_token, action: 'add_to_brewery', brewery_id: selectedBrewery.id, overrides })
        : await confirmScan({ scan_token: result.scan_token, action: 'create_brewery', brewery_name: breweryInput, overrides })
      setSavedCoasterId(coaster.id)
      setStep('done')
    } catch {
      setError('Speichern fehlgeschlagen.')
      setStep('review')
    }
  }

  const handleMarkDuplicate = async () => {
    if (!result) return
    setStep('confirming')
    try {
      const coaster = await confirmScan({ scan_token: result.scan_token, action: 'mark_duplicate' })
      setSavedCoasterId(coaster.id)
      setStep('done')
    } catch {
      setError('Fehler.')
      setStep('review')
    }
  }

  const isDuplicate = result?.status === 'duplicate'
  const statusKey = result ? getStatusKey(result) : 'new_brewery'
  const statusInfo = STATUS_LABELS[statusKey]

  return (
    <>
      {/* Hidden gallery input — rendered once, always in DOM */}
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        className={styles.hiddenInput}
        onChange={handleGalleryChange}
      />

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

      {step === 'capture_back' && (
        <div className={styles.page}>
          <div className={styles.preview}>
            {frontPreview && <img src={frontPreview} alt="Vorderseite" className={styles.thumb} />}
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
          <button className="btn btn-ghost btn-full" style={{ marginTop: 8 }} onClick={skipBack}>
            Überspringen
          </button>
        </div>
      )}

      {step === 'analyzing' && (
        <div className={styles.center}>
          <div className="spinner" />
          <p style={{ marginTop: 20, color: 'var(--text-muted)' }}>Analysiere Bierdeckel...</p>
        </div>
      )}

      {(step === 'review' || step === 'confirming') && result && (
        <div className={styles.page}>
          <h2 className={styles.heading}>Ergebnis</h2>

          <div className={styles.previewRow}>
            {frontPreview && <img src={frontPreview} alt="Vorderseite" className={styles.previewImg} />}
            {backPreview && <img src={backPreview} alt="Rückseite" className={styles.previewImg} />}
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            {/* Status badge + confidence */}
            <div style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span className={`status-badge ${statusInfo.cls}`}>{statusInfo.label}</span>
                <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                  {Math.round(result.confidence * 100)}%
                </span>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{statusInfo.hint}</p>
            </div>

            {/* Brewery input with autocomplete */}
            <label style={{ fontSize: 13, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
              Brauerei
            </label>
            <div className={styles.breweryWrapper}>
              <input
                className="input"
                value={breweryInput}
                onChange={(e) => onBreweryInputChange(e.target.value)}
                onFocus={() => setShowDropdown(breweryOptions.length > 0)}
                onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
                placeholder="Brauereiname suchen oder eingeben…"
                style={{ marginBottom: selectedBrewery ? 6 : 12 }}
              />
              {showDropdown && (
                <div className={styles.dropdown}>
                  {breweryOptions.map((b) => (
                    <button
                      key={b.id}
                      className={styles.dropdownItem}
                      onMouseDown={() => selectBreweryOption(b)}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Selected brewery chip */}
            {selectedBrewery && (
              <div className={styles.selectedChip} style={{ marginBottom: 12 }}>
                <span>✓ {selectedBrewery.name}</span>
                <button
                  className={styles.chipClear}
                  onClick={() => { setSelectedBrewery(null); setBreweryInput('') }}
                  title="Auswahl aufheben"
                >
                  ×
                </button>
              </div>
            )}

            {/* Shape selector */}
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 6 }}>Form</div>
              <div className={styles.shapeRow}>
                {[
                  { code: 'R', label: 'Rund' },
                  { code: 'E', label: 'Eckig' },
                  { code: 'O', label: 'Oval' },
                  { code: 'X', label: 'Unförmig' },
                ].map(({ code, label }) => (
                  <button
                    key={code}
                    title={label}
                    className={`${styles.shapeBtn} ${shapeOverride === code ? styles.shapeBtnActive : ''}`}
                    onClick={() => setShapeOverride(shapeOverride === code ? null : code)}
                  >
                    <span className="shape-badge" style={{ opacity: shapeOverride === code ? 1 : 0.4 }}>
                      {code}
                    </span>
                    <span style={{ fontSize: 11 }}>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Country (read-only) */}
            {result.detected.country && (
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
                Land: {result.detected.country}
              </p>
            )}

            {/* Notes */}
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

          {/* Action buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {isDuplicate && (
              <button
                className="btn btn-danger btn-full"
                disabled={step === 'confirming'}
                onClick={handleMarkDuplicate}
              >
                Als Duplikat markieren (nicht speichern)
              </button>
            )}
            <button
              className="btn btn-primary btn-full"
              disabled={step === 'confirming'}
              onClick={handleSave}
            >
              {selectedBrewery
                ? `Zu „${selectedBrewery.name}" hinzufügen`
                : breweryInput
                ? `Neue Brauerei „${breweryInput}" anlegen`
                : 'Neue Brauerei anlegen'}
            </button>
          </div>

          {error && <p className={styles.error}>{error}</p>}

          <button className="btn btn-ghost btn-full" style={{ marginTop: 16 }} onClick={reset}>
            Abbrechen
          </button>
        </div>
      )}

      {step === 'done' && (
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
      )}
    </>
  )
}
