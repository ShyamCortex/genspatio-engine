/**
 * Module registration.
 *
 * The engine is handed exactly one ModuleConfig at boot. Everything downstream
 * reads the module through here, which is what keeps the engine free of any
 * import that points at a specific module folder.
 */

import { createContext, useContext } from 'react'
import type { ModuleConfig } from './types/module'

const ModuleContext = createContext<ModuleConfig | null>(null)

export const ModuleProvider = ModuleContext.Provider

export function useModuleConfig(): ModuleConfig {
  const config = useContext(ModuleContext)
  if (!config) throw new Error('No module registered. Wrap the app in <ModuleProvider>.')
  return config
}

/**
 * Non-hook access, for the few places that run outside React (store actions
 * that need to look up an ObjectDef, for instance).
 */
let active: ModuleConfig | null = null

export function setActiveModule(config: ModuleConfig): void {
  active = config
}

export function getActiveModule(): ModuleConfig {
  if (!active) throw new Error('No module registered. Call setActiveModule() at boot.')
  return active
}
