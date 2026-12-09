// Shared building blocks, styled after the Figma "Book foreign bank notes" screens (see styles.css).
import {
  Banknote,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Info,
  Lightbulb,
  TriangleAlert,
  Landmark,
  Package,
  ReceiptText,
  Truck,
  X,
} from "lucide-react"
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react"
import type { Instruction } from "./api/types"
import { asset, RLBN } from "./config"
import { iconKey } from "./lib/booking"
import { flagUrl } from "./lib/text"

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ")

// ── Page frame ────────────────────────────────────────────────────────────────────────────────────────────────────
export function Page({ children, login, wide }: { children: ReactNode; login?: boolean; wide?: boolean }) {
  return (
    <div className="bn">
      <header className="bn-top">
        <a href={RLBN.home} aria-label="RemitLand home">
          <img src={asset("logo.svg")} alt="RemitLand" className="bn-logo" />
        </a>
        {RLBN.demo && <span className="bn-demo">
            TEST<span className="bn-demo-long"> · Demo mode, sample data</span>
          </span>}
        {login && (
          <a className="bn-btn bn-btn-outline bn-btn-sm bn-login" href={RLBN.signin}>
            Existing account? Log in
          </a>
        )}
      </header>
      <main className={cx("bn-main", wide && "bn-main-wide")}>{children}</main>
    </div>
  )
}

// ── Buttons ───────────────────────────────────────────────────────────────────────────────────────────────────────
type BtnProps = {
  children: ReactNode
  onClick?: () => void
  variant?: "dark" | "yellow" | "outline" | "danger" | "soft"
  size?: "md" | "sm"
  disabled?: boolean
  busy?: boolean
  title?: string
  className?: string
}
export function Btn({ children, onClick, variant = "dark", size = "md", disabled, busy, title, className }: BtnProps) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled || busy}
      className={cx("bn-btn", `bn-btn-${variant}`, size === "sm" && "bn-btn-sm", className)}
    >
      {busy ? <span className="bn-spin" aria-label="Please wait" /> : children}
    </button>
  )
}

// ── Modal ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function Modal(props: { open: boolean; onClose?: () => void; children: ReactNode; size?: "sm" | "md" | "lg"; label: string }) {
  const { open, onClose } = props
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    box.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose?.()
    document.addEventListener("keydown", onKey)
    document.body.classList.add("bn-locked")
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.classList.remove("bn-locked")
      prev?.focus?.()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="bn-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={props.label} className={cx("bn-modal", `bn-modal-${props.size ?? "md"}`)}>
        {props.children}
      </div>
    </div>
  )
}

export function CloseX({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="bn-x" onClick={onClick} aria-label="Close">
      <X size={18} />
    </button>
  )
}

// ── Rate lock timer ───────────────────────────────────────────────────────────────────────────────────────────────
export function TimerPill({ until, onEnd }: { until: string | null; onEnd?: () => void }) {
  const end = until ? Date.parse(until) : NaN
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!Number.isFinite(end)) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [end])
  const left = Math.max(0, Math.floor((end - now) / 1000))
  const ended = Number.isFinite(end) && left === 0
  const fired = useRef(false)
  useEffect(() => {
    if (ended && !fired.current) {
      fired.current = true
      onEnd?.()
    }
  }, [ended, onEnd])
  if (!Number.isFinite(end)) return null
  const mm = String(Math.floor(left / 60)).padStart(2, "0")
  const ss = String(left % 60).padStart(2, "0")
  return (
    <div className="bn-timer" role="timer" aria-label={`Rate locked for ${mm} minutes ${ss} seconds`}>
      <Clock size={18} />
      <b>
        {mm}:{ss}
      </b>
      <span>Rate locked</span>
    </div>
  )
}

// ── Form fields (pill inputs with a floating label) ───────────────────────────────────────────────────────────────
type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "prefix"> & {
  label: string
  icon?: ReactNode
  prefix?: ReactNode
  error?: string
  onChange: (v: string) => void
}
export function TextInput({ label, icon, prefix, error, onChange, required, className, ...rest }: InputProps) {
  const id = useId()
  const filled = String(rest.value ?? "") !== ""
  return (
    <div className={cx("bn-field", className)}>
      <div className={cx("bn-input", filled && "is-filled", error && "is-error")}>
        {icon && <span className="bn-ico">{icon}</span>}
        {prefix}
        <input id={id} {...rest} placeholder=" " onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} />
        <label htmlFor={id}>
          {label}
          {required && " *"}
        </label>
      </div>
      {error && <small className="bn-err">{error}</small>}
    </div>
  )
}

export type DropOption = {
  value: string
  title: ReactNode
  subtitle?: ReactNode
  icon?: ReactNode
  disabled?: boolean
  badge?: string
}

/** Dropdown with icon rows (Receiving method, Location, plain selects). */
export function Dropdown(props: {
  label: string
  icon?: ReactNode
  required?: boolean
  value: string
  options: DropOption[]
  onChange: (v: string) => void
  error?: string
  /** extra content on the closed field, right of the value (e.g. "Hours & Map") */
  aside?: ReactNode
  hint?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = props.options.find((o) => o.value === props.value)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [open])

  return (
    <div className={cx("bn-field", "bn-drop")} ref={ref}>
      <div className={cx("bn-input", "bn-select", selected && "is-filled", props.error && "is-error", open && "is-open")}>
        {props.icon && <span className="bn-ico">{props.icon}</span>}
        <button
          type="button"
          className="bn-select-btn"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        >
          <span className="bn-select-value">{selected ? selected.title : ""}</span>
        </button>
        <label>
          {props.label}
          {props.required && " *"}
        </label>
        {selected && props.aside}
        <ChevronDown size={18} className="bn-chev" aria-hidden />
      </div>
      {open && (
        <ul className="bn-menu" role="listbox">
          {props.options.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={o.value === props.value}
                disabled={o.disabled}
                className={cx("bn-opt", o.value === props.value && "is-selected")}
                onClick={() => {
                  props.onChange(o.value)
                  setOpen(false)
                }}
              >
                {o.icon && <span className="bn-opt-ico">{o.icon}</span>}
                <span className="bn-opt-text">
                  <span>{o.title}</span>
                  {o.subtitle && <small>{o.subtitle}</small>}
                </span>
                {o.badge && <span className="bn-chip">{o.badge}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {props.hint && <small className="bn-hint">{props.hint}</small>}
      {props.error && <small className="bn-err">{props.error}</small>}
    </div>
  )
}

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="bn-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="bn-box" aria-hidden>
        {checked && <Check size={14} strokeWidth={3} />}
      </span>
      <span>{children}</span>
    </label>
  )
}

// ── Small pieces ──────────────────────────────────────────────────────────────────────────────────────────────────
export function Flag({ currency, size = 18 }: { currency: string; size?: number }) {
  const src = flagUrl(currency)
  return src ? <img src={src} alt="" width={size} height={size} className="bn-flag" /> : null
}

export function MethodIcon({ instruction, size = 20 }: { instruction: Instruction; size?: number }) {
  const k = iconKey(instruction)
  if (k === "interac") return <img src={asset("media/interac.png")} alt="Interac" className="bn-interac" />
  if (k === "van") return <Truck size={size} />
  if (k === "package") return <Package size={size} />
  if (k === "money") return <Banknote size={size} />
  if (k === "receipt") return <ReceiptText size={size} />
  return <Landmark size={size} />
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="bn-copy"
      aria-label={done ? "Copied" : `${label}`}
      title={done ? "Copied" : label}
      onClick={() =>
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        })
      }
    >
      {done ? <Check size={16} /> : <Copy size={16} />}
    </button>
  )
}

export function Alert({ children, tone = "error" }: { children: ReactNode; tone?: "error" | "info" }) {
  if (!children) return null
  return (
    <div className={`bn-alert bn-alert-${tone}`} role={tone === "error" ? "alert" : "status"}>
      {children}
    </div>
  )
}

export function Loading({ text }: { text: string }) {
  return (
    <div className="bn-loading">
      <span className="bn-spin" /> {text}
    </div>
  )
}

/**
 * A notice box (the API's Notices, and the page's own notes). Icon "Lightbulb"/"Info"/"Warning" or Image
 * "InteracLogo" as the API sends them.
 */
export function Notice(props: {
  tone?: "info" | "warning" | "error" | "default"
  icon?: string | null
  image?: string | null
  title?: ReactNode
  aside?: ReactNode
  children?: ReactNode
  className?: string
}) {
  const tone = props.tone ?? "info"
  const icon = String(props.icon ?? "").toLowerCase()
  const glyph =
    props.image && /interac/i.test(props.image) ? (
      <img src={asset("media/interac.png")} alt="Interac" className="bn-notice-img" />
    ) : icon === "lightbulb" ? (
      <Lightbulb size={20} />
    ) : icon === "info" ? (
      <Info size={20} />
    ) : icon === "warning" ? (
      <TriangleAlert size={20} />
    ) : null
  return (
    <div className={cx("bn-notice", `bn-notice-${tone}`, glyph && "has-glyph", props.className)}>
      {glyph && <span className="bn-notice-glyph">{glyph}</span>}
      <div className="bn-notice-main">
        {(props.title || props.aside) && (
          <div className="bn-notice-head">
            {props.title && <b>{props.title}</b>}
            {props.aside && <b className="bn-notice-sub">{props.aside}</b>}
          </div>
        )}
        {props.children && <div className="bn-notice-body">{props.children}</div>}
      </div>
    </div>
  )
}
