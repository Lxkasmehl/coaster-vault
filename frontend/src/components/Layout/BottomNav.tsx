import { NavLink } from 'react-router-dom'
import styles from './BottomNav.module.css'

const TABS = [
  { to: '/scan',       label: 'Scan',       icon: '📷' },
  { to: '/collection', label: 'Sammlung',   icon: '🗂️' },
  { to: '/breweries',  label: 'Brauereien', icon: '🍺' },
  { to: '/intake',     label: 'Einpflegen', icon: '📥' },
  { to: '/settings',   label: 'Mehr',          icon: '⚙️' },
]

export function BottomNav() {
  return (
    <nav className={styles.nav}>
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) => `${styles.tab} ${isActive ? styles.active : ''}`}
        >
          <span className={styles.icon}>{tab.icon}</span>
          <span className={styles.label}>{tab.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
