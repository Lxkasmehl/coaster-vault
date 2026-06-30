import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './store/authStore'
import { BottomNav } from './components/Layout/BottomNav'
import { LoginPage } from './pages/LoginPage'
import { ScanPage } from './pages/ScanPage'
import { CollectionPage } from './pages/CollectionPage'
import { BreweriesPage } from './pages/BreweriesPage'
import { SettingsPage } from './pages/SettingsPage'

function ProtectedLayout() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)()
  if (!isAuthenticated) return <Navigate to="/login" replace />

  return (
    <>
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <Routes>
          <Route path="/scan" element={<ScanPage />} />
          <Route path="/collection" element={<CollectionPage />} />
          <Route path="/breweries" element={<BreweriesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/scan" replace />} />
        </Routes>
      </div>
      <BottomNav />
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/*" element={<ProtectedLayout />} />
      </Routes>
    </BrowserRouter>
  )
}
