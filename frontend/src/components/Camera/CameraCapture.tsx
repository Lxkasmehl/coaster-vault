import { useEffect } from 'react'
import { useCamera } from '../../hooks/useCamera'
import styles from './CameraCapture.module.css'

interface Props {
  onCapture: (blob: Blob) => void
  label?: string
}

export function CameraCapture({ onCapture, label = 'Foto aufnehmen' }: Props) {
  const { videoRef, status, error, start, stop, capture } = useCamera()

  useEffect(() => {
    start()
    return () => stop()
  }, [start, stop])

  const handleCapture = async () => {
    const blob = await capture()
    if (blob) onCapture(blob)
  }

  if (error) {
    return (
      <div className={styles.error}>
        <p>🚫 {error}</p>
        <button className="btn btn-secondary" onClick={start}>
          Erneut versuchen
        </button>
      </div>
    )
  }

  return (
    <div className={styles.container}>
      <video ref={videoRef} className={styles.video} playsInline muted />
      <div className={styles.overlay}>
        <div className={styles.frame} />
      </div>
      <button
        className={styles.captureBtn}
        onClick={handleCapture}
        disabled={status !== 'streaming'}
        aria-label={label}
      />
    </div>
  )
}
