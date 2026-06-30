import { useAuth } from '../hooks/useAuth'

export function SettingsPage() {
  const { logout } = useAuth()

  return (
    <div className="page-content">
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 24, color: 'var(--accent)' }}>
        ⚙️ Einstellungen
      </h2>

      <div className="card">
        <h3 style={{ marginBottom: 8, fontSize: 16 }}>Account</h3>
        <button className="btn btn-danger btn-full" onClick={logout}>
          Ausloggen
        </button>
      </div>
    </div>
  )
}
