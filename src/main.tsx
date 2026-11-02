import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@engine/theme/global.css'
import type { ModuleConfig } from '@engine/types/module'
import { validateModuleConfig } from './spec/validate'

/**
 * Boot. The engine is handed exactly one module.
 *
 * A per-module build (`npm run build`, one folder per trade) carries a single
 * module and runs it. A combined build or the dev server carries every
 * discovered module and picks with `?module=<id>`, defaulting to the first —
 * which keeps every existing shortcut working.
 *
 * The module is CHECKED before anything renders. A config with a dangling
 * reference used to render quietly wrong — an object with no renderer is
 * simply absent, a rule a step cannot find never fires — and a trainee cannot
 * tell a wrong scene from a right one. So a module that fails
 * validateModuleConfig gets a plain list of what is wrong instead of a scene.
 *
 * The registry and App are imported dynamically for the same reason: a
 * generated module whose spec cannot be hydrated throws while the module list
 * is being imported, and a static import would turn that into a blank page.
 */
const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')
const root = createRoot(container)

/** Deliberately plain: no engine UI, no i18n — those are what might be broken. */
function ConfigErrorScreen({ moduleId, issues }: { moduleId: string; issues: string[] }) {
  return (
    <main
      role="alert"
      style={{ maxWidth: 760, margin: '48px auto', padding: '0 16px', font: '16px/1.5 system-ui, sans-serif' }}
    >
      <h1 style={{ fontSize: 22 }}>This module cannot be shown</h1>
      <p>
        Module <code>{moduleId}</code> has {issues.length} problem{issues.length === 1 ? '' : 's'} in
        its configuration. Nothing was rendered, so nothing on screen can be wrong. Fix these and reload:
      </p>
      <ul>
        {issues.map((issue, i) => (
          <li key={i} style={{ marginBottom: 6 }}>
            <code style={{ whiteSpace: 'pre-wrap' }}>{issue}</code>
          </li>
        ))}
      </ul>
    </main>
  )
}

async function boot() {
  let module: ModuleConfig
  let App: (typeof import('./App'))['App']
  try {
    const [registry, app] = await Promise.all([import('@modules/registry'), import('./App')])
    module = registry.selectModule(window.location.search)
    App = app.App
  } catch (error) {
    const spec = error as { moduleId?: string; issues?: string[] }
    root.render(
      <ConfigErrorScreen
        moduleId={spec.moduleId ?? '(module list)'}
        issues={spec.issues ?? [error instanceof Error ? error.message : String(error)]}
      />,
    )
    throw error
  }

  const issues = validateModuleConfig(module)
  if (issues.length > 0) {
    root.render(<ConfigErrorScreen moduleId={module.id} issues={issues} />)
    console.error(`[module ${module.id}] invalid config:\n- ${issues.join('\n- ')}`)
    return
  }

  root.render(
    <StrictMode>
      <App module={module} />
    </StrictMode>,
  )
}

void boot()
