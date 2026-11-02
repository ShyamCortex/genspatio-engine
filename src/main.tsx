import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@engine/theme/global.css'
import { App } from './App'
import { selectModule } from '@modules/registry'

/**
 * Boot. The engine is handed exactly one module.
 *
 * A per-module build (`npm run build`, one folder per trade) carries a single
 * module and runs it. A combined build or the dev server carries every
 * discovered module and picks with `?module=<id>`, defaulting to the first —
 * which keeps every existing shortcut working.
 */
const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

createRoot(container).render(
  <StrictMode>
    <App module={selectModule(window.location.search)} />
  </StrictMode>,
)
