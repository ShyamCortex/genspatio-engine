/**
 * The four cylinders, as declared tools. Band colours follow the Indian
 * conventions the trainees will meet on real racks (IS 15683 construction,
 * IS 2190 selection): red bodies throughout, identified by band — cream for
 * foam, blue for dry powder, black for CO2. `params` is renderer fuel for
 * Step 4; the engine passes it through untouched.
 */

import type { InventoryConfig } from '@engine/types/module'
import { AGENT, T, W } from './ids'

export const INVENTORY: InventoryConfig = {
  equippedKey: W.carrying,
  tools: [
    {
      id: AGENT.water,
      labelKey: `${T}.tool.water`,
      useMode: 'sweep',
      params: { bodyColor: '#c62828', bandColor: '#c62828', classes: 'A' },
    },
    {
      id: AGENT.foam,
      labelKey: `${T}.tool.foam`,
      useMode: 'sweep',
      params: { bodyColor: '#c62828', bandColor: '#f5f0dc', classes: 'AB' },
    },
    {
      id: AGENT.co2,
      labelKey: `${T}.tool.co2`,
      useMode: 'sweep',
      params: { bodyColor: '#c62828', bandColor: '#1a1a1a', classes: 'BC-E' },
    },
    {
      id: AGENT.powder,
      labelKey: `${T}.tool.powder`,
      useMode: 'sweep',
      params: { bodyColor: '#c62828', bandColor: '#1565c0', classes: 'ABC-E' },
    },
  ],
}
