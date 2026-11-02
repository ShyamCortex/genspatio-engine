/**
 * The UI kit. Every control here clears the 44 px touch target so the app works
 * with a finger on a smart board as well as with a mouse.
 */

import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { play } from '../audio/sfx'

type ButtonVariant = 'default' | 'primary' | 'steel' | 'danger' | 'ghost'
type ButtonSize = 'sm' | 'md' | 'xl'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  block?: boolean
  active?: boolean
  /** Suppress the click sound (for controls that make their own noise). */
  silent?: boolean
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  default: '',
  primary: 'btn--primary',
  steel: 'btn--steel',
  danger: 'btn--danger',
  ghost: 'btn--ghost',
}

const SIZE_CLASS: Record<ButtonSize, string> = { sm: 'btn--sm', md: '', xl: 'btn--xl' }

export function Button({
  variant = 'default',
  size = 'md',
  block,
  active,
  silent,
  className = '',
  onClick,
  ...rest
}: ButtonProps) {
  const classes = [
    'btn',
    VARIANT_CLASS[variant],
    SIZE_CLASS[size],
    block ? 'btn--block' : '',
    active ? 'btn--active' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type="button"
      className={classes}
      onClick={(e) => {
        if (!silent) play('click')
        onClick?.(e)
      }}
      {...rest}
    />
  )
}

interface IconButtonProps extends ButtonProps {
  label: string
  children: ReactNode
}

export function IconButton({ label, children, className = '', ...rest }: IconButtonProps) {
  return (
    <Button className={`btn--icon ${className}`} title={label} aria-label={label} {...rest}>
      {children}
    </Button>
  )
}

// ---------------------------------------------------------------------------

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  title?: string
}

interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  large?: boolean
  /** Greys the whole group out — mid-walk, or while the scene is frozen. */
  disabled?: boolean
  ariaLabel: string
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  large,
  disabled,
  ariaLabel,
}: SegmentedProps<T>) {
  return (
    <div className={`seg ${large ? 'seg--lg' : ''}`} role="tablist" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          disabled={disabled}
          title={o.title}
          className={`seg__btn ${o.value === value ? 'seg__btn--on' : ''}`}
          onClick={() => {
            if (o.value !== value) {
              play('click')
              onChange(o.value)
            }
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  precision?: number
  large?: boolean
  disabled?: boolean
  onChange: (value: number) => void
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  precision = 1,
  large,
  disabled,
  onChange,
}: SliderProps) {
  return (
    <label className="field">
      <span className="field__head">
        <span className="field__label">{label}</span>
        <span className="field__value">
          {value.toFixed(precision)}
          {unit ? ` ${unit}` : ''}
        </span>
      </span>
      <input
        type="range"
        className={large ? 'slider--xl' : undefined}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

// ---------------------------------------------------------------------------

interface ToggleProps {
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

export function Toggle({ label, checked, disabled, onChange }: ToggleProps) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        play('latch')
        onChange(!checked)
      }}
    >
      <span className={`switch__track ${checked ? 'switch__track--on' : ''}`}>
        <span className="switch__knob" />
      </span>
      <span className="switch__label">{label}</span>
    </button>
  )
}
