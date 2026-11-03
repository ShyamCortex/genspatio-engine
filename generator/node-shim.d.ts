/**
 * Minimal typings for the few Node APIs the Generator scripts use.
 *
 * `@types/node` is not a dependency of this repo, and adding one needs the
 * owner's OK (CLAUDE.md). Until then this declares exactly what `generator/`
 * calls, so the typecheck still covers it. DELETE THIS FILE if `@types/node`
 * is ever installed; the two would clash.
 */
declare const process: {
  argv: string[]
  env: Record<string, string | undefined>
  exitCode?: number
  loadEnvFile(path?: string): void
}

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function writeFileSync(path: string, data: string, encoding: 'utf8'): void
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void
  export function existsSync(path: string): boolean
}

declare module 'node:path' {
  export function join(...parts: string[]): string
  export function basename(path: string, ext?: string): string
}
