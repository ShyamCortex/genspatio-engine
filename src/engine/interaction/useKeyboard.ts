/**
 * Keyboard shortcuts, aimed at the instructor rather than the trainee: during a
 * demonstration the mouse is often across the room and the laptop keyboard is
 * what is within reach.
 */

import { useEffect } from 'react'
import { useAppStore } from '../state/appStore'
import { play } from '../audio/sfx'
import { toggleProjectorView } from '../ui/projector'

const isTypingTarget = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null
  if (!element) return false
  const tag = element.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable
}

export function useKeyboard({ onReset }: { onReset?: () => void }): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      const key = e.key.toLowerCase()
      const app = useAppStore.getState()

      if (key === 'f') {
        app.toggleFrozen()
        play('latch')
        return
      }
      if (key === 'p') {
        // A keydown is a user gesture, so the fullscreen request is allowed here.
        toggleProjectorView()
        return
      }
      // Reset is destructive, so it takes a modifier.
      if (key === 'r' && e.shiftKey && onReset) {
        onReset()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onReset])
}
