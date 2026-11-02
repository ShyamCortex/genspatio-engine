import type { ReactNode } from 'react'

interface PanelProps {
  title?: string
  actions?: ReactNode
  children: ReactNode
  grow?: boolean
  className?: string
  /** Render without the inner padding, for lists that manage their own. */
  bare?: boolean
}

export function Panel({ title, actions, children, grow, className = '', bare }: PanelProps) {
  return (
    <section className={`panel ${grow ? 'panel--grow' : ''} ${className}`}>
      {(title || actions) && (
        <header className="panel__head">
          {title && <h2 className="panel__title">{title}</h2>}
          {actions}
        </header>
      )}
      <div className={bare ? '' : 'panel__body'}>{children}</div>
    </section>
  )
}
