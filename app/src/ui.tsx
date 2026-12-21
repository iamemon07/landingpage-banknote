// Shared building blocks, styled after the Figma "Book foreign bank notes" screens (see styles.css).
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  Lightbulb,
  MapPin,
  Phone,
  X,
} from "lucide-react"
import {
  Bank as PiBank,
  CaretDown as PiCaretDown,
  MoneyWavy as PiMoneyWavy,
  Package as PiPackage,
  Receipt as PiReceipt,
  Van as PiVan,
  WarningCircle as PiWarningCircle,
} from "@phosphor-icons/react"
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react"
import { createPortal } from "react-dom"
import type { CountryCode } from "libphonenumber-js"
import type { Instruction } from "./api/types"
import { asset, RLBN } from "./config"
import { iconKey } from "./lib/booking"
import { flagUrl } from "./lib/text"
import Select, { components as selectParts, type DropdownIndicatorProps, type StylesConfig, type ValueContainerProps } from "react-select"
import { callingCode, countryFlagUrl, nationalDigits, PHONE_COUNTRIES } from "./lib/phone"
import { mapEmbedUrl, type Place } from "./lib/places"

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
            <span className="bn-demo-long">Existing account? </span>Log in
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
  variant?: "dark" | "yellow" | "outline" | "danger" | "red" | "soft"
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
export function Modal(props: { open: boolean; onClose?: () => void; children: ReactNode; size?: "sm" | "md" | "lg" | "map" | "leave"; label: string }) {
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
  // Rendered at the page root, so a modal opened from inside a field (Hours & Map) isn't nested in it.
  return createPortal(
    <div
      className="bn-overlay"
      onMouseDown={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) onClose?.()
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={props.label} className={cx("bn-modal", `bn-modal-${props.size ?? "md"}`)}>
        {props.children}
      </div>
    </div>,
    modalLayer(),
  )
}

/**
 * One container for every popup, kept for the page's lifetime. Not the screen's own .bn: when the screen changes
 * (the skeleton → Details), a popup opened in that same render was put in the outgoing screen and vanished with it,
 * only to reappear on the next re-render. It carries .bn so the scoped styles still apply.
 */
let layer: HTMLDivElement | null = null
function modalLayer(): HTMLElement {
  if (!layer || !layer.isConnected) {
    layer = document.createElement("div")
    layer.className = "bn bn-layer"
    document.body.appendChild(layer)
  }
  return layer
}

export function CloseX({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" className={cx("bn-x", className)} onClick={onClick} aria-label="Close">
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

// ── Form fields (as the app's Input: the label sits on the top border once there is a value) ───────────────────────────────────────────────────────────────
type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "prefix"> & {
  label: string
  icon?: ReactNode
  prefix?: ReactNode
  error?: string
  onChange: (v: string) => void
}
const Star = () => <span className="bn-star"> *</span>

/** Floating label on the border (filled) or a placeholder with a red star (empty). */
function FieldLabel({ id, label, required, filled }: { id?: string; label: string; required?: boolean; filled: boolean }) {
  return filled ? (
    <label htmlFor={id} className="bn-float">
      {label}
      {required && <Star />}
    </label>
  ) : (
    <label htmlFor={id} className="bn-ph">
      {label}
      {required && <Star />}
    </label>
  )
}

export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null
  return (
    <small className="bn-err" role="alert">
      <PiWarningCircle size={16} aria-hidden />
      <span>{children}</span>
    </small>
  )
}

export function TextInput({ label, icon, prefix, error, onChange, required, className, ...rest }: InputProps) {
  const id = useId()
  const filled = String(rest.value ?? "") !== ""
  return (
    <div className={cx("bn-field", className)}>
      <div className={cx("bn-input", !!(icon || prefix) && "has-pre", filled && "is-filled", error && "is-error", rest.disabled && "is-disabled", rest.readOnly && "is-readonly")}>
        {icon && <span className="bn-ico">{icon}</span>}
        {prefix}
        <span className="bn-inwrap">
          <FieldLabel id={id} label={label} required={required} filled={filled} />
          <input id={id} {...rest} placeholder="" onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} />
        </span>
      </div>
      <FieldError>{error}</FieldError>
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
  // The highlighted row, as the app's react-select: on opening, the chosen option or else the first one that can be
  // chosen; the mouse and the arrow keys move it, Enter picks it. Disabled rows ("Coming soon") are skipped.
  const [focus, setFocus] = useState(-1)
  const ref = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLUListElement>(null)
  const selected = props.options.find((o) => o.value === props.value)
  const firstFocus = () => {
    const sel = props.options.findIndex((o) => o.value === props.value && !o.disabled)
    return sel >= 0 ? sel : props.options.findIndex((o) => !o.disabled)
  }
  const step = (dir: 1 | -1) => {
    const n = props.options.length
    for (let i = 1; i <= n; i++) {
      const k = (((focus < 0 ? (dir === 1 ? -1 : 0) : focus) + dir * i) % n + n) % n
      if (!props.options[k].disabled) return setFocus(k)
    }
  }
  const pick = (o: DropOption) => {
    if (o.disabled) return
    props.onChange(o.value)
    setOpen(false)
  }
  const toggle = (next: boolean) => {
    setOpen(next)
    if (next) setFocus(firstFocus())
  }
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [open])
  useEffect(() => {
    if (open && focus >= 0) menu.current?.children[focus]?.scrollIntoView({ block: "nearest" })
  }, [open, focus])

  return (
    <div className={cx("bn-field", "bn-drop")} ref={ref}>
      <div className={cx("bn-input", "bn-select", !!props.icon && "has-pre", selected && "is-filled", props.error && "is-error", open && "is-open")}>
        {props.icon && <span className="bn-ico">{props.icon}</span>}
        <span className="bn-inwrap">
          <FieldLabel label={props.label} required={props.required} filled={!!selected} />
          <button
            type="button"
            className="bn-select-btn"
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => toggle(!open)}
            onKeyDown={(e) => {
              if (e.key === "Escape") return setOpen(false)
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault()
                if (!open) return toggle(true)
                return step(e.key === "ArrowDown" ? 1 : -1)
              }
              if ((e.key === "Enter" || e.key === " ") && open && focus >= 0) {
                e.preventDefault()
                pick(props.options[focus])
              }
            }}
          >
            <span className="bn-select-value">{selected ? selected.title : ""}</span>
          </button>
        </span>
        {selected && props.aside}
        <ChevronDown size={18} className="bn-chev" aria-hidden />
      </div>
      {open && (
        <ul className="bn-menu" role="listbox" ref={menu}>
          {props.options.map((o, i) => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={o.value === props.value}
                disabled={o.disabled}
                className={cx("bn-opt", o.value === props.value && "is-selected", i === focus && "is-focused")}
                onMouseEnter={() => !o.disabled && setFocus(i)}
                onClick={() => pick(o)}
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
      <FieldError>{props.error}</FieldError>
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

/**
 * The Interac logo, as the app draws it (bg-[url(InteracLogo.png)] bg-contain): a fixed square box with the whole
 * logo scaled to fit inside it, so no size the box is given can crop it. Each place sets the box size in styles.css.
 */
export function InteracLogo({ className }: { className?: string }) {
  return <span role="img" aria-label="Interac" className={cx("bn-interac", className)} style={{ backgroundImage: `url("${asset("media/interac.png")}")` }} />
}

export function MethodIcon({ instruction, size = 20, fill }: { instruction: Instruction; size?: number; fill?: boolean }) {
  const k = iconKey(instruction)
  const weight = fill ? "fill" : "regular"
  if (k === "interac") return <InteracLogo />
  if (k === "van") return <PiVan size={size} weight={weight} />
  if (k === "package") return <PiPackage size={size} weight={weight} />
  if (k === "money") return <PiMoneyWavy size={size} weight={weight} />
  if (k === "receipt") return <PiReceipt size={size} weight={weight} />
  return <PiBank size={size} weight={weight} />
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
        void copyText(text).then((ok) => {
          if (!ok) return
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        })
      }
    >
      {done ? <Check size={16} /> : <Copy size={16} />}
    </button>
  )
}

/**
 * The app's success toast (Front-end components/ui/toast.tsx, default variant): top right, dark green, a title and a
 * line of text, a ✕, gone after 5 seconds. `id` changes on every show, so showing it again restarts the timer.
 */
export function Toast(props: { title: string; message: string; id: number; onDone: () => void; ms?: number }) {
  const { title, message, id, onDone, ms = 5000 } = props
  useEffect(() => {
    if (!message) return
    const t = setTimeout(onDone, ms)
    return () => clearTimeout(t)
  }, [message, id, ms, onDone])
  if (!message) return null
  return createPortal(
    <div className="bn-toast-viewport">
      <div className="bn-toast" role="status" aria-live="polite" key={id}>
        <div className="bn-toast-text">
          {title && <div className="bn-toast-title">{title}</div>}
          <div className="bn-toast-desc">{message}</div>
        </div>
        <button type="button" className="bn-toast-x" onClick={onDone} aria-label="Close">
          <X size={20} />
        </button>
      </div>
    </div>,
    modalLayer(),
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
 * The photo beside the booking form. A shimmering block stands in until it has loaded, and throughout the
 * skeleton (`skeleton`), where it still loads in the background so Details shows it at once.
 */
export function Hero({ skeleton }: { skeleton?: boolean }) {
  const [ready, setReady] = useState(false)
  return (
    <figure className={cx("bn-hero", (skeleton || !ready) && "is-loading")} aria-hidden>
      <span className="bn-skel bn-hero-skel" />
      <img
        src={asset("media/counter.webp")}
        alt=""
        ref={(img) => {
          if (img?.complete && img.naturalWidth) setReady(true) // already cached
        }}
        onLoad={() => setReady(true)}
      />
    </figure>
  )
}

/** A grey shimmering placeholder block. */
export function Skel({ w, h = 14, r, className }: { w?: number | string; h?: number | string; r?: number | string; className?: string }) {
  return <span className={cx("bn-skel", className)} style={{ width: w, height: h, borderRadius: r }} aria-hidden />
}

/**
 * The Details screen's outline while the rate is being locked, so the page doesn't jump from a spinner to the form.
 * `label` is announced to screen readers only.
 */
export function BookingSkeleton({ label }: { label: string }) {
  return (
    <div className="bn-book" aria-busy="true">
      <span className="bn-sr" role="status">
        {label}
      </span>
      <div className="bn-head">
        <div>
          <h1>Book foreign bank notes</h1>
          <Skel w={300} h={16} className="bn-skel-mt" />
        </div>
        <Skel w={190} h={46} r={999} />
      </div>

      <div className="bn-cols">
        <div className="bn-form" aria-hidden>
          <div className="bn-summary">
            <div className="bn-summary-top">
              {[0, 1].map((i) => (
                <div key={i}>
                  <Skel w={70} h={12} />
                  <Skel w={120} h={20} className="bn-skel-mt" />
                </div>
              ))}
            </div>
            <div className="bn-skel-lines">
              {[0, 1, 2].map((i) => (
                <div key={i}>
                  <Skel w="34%" h={12} />
                  <Skel w="22%" h={i === 2 ? 18 : 12} />
                </div>
              ))}
            </div>
          </div>

          <Skel w={90} h={18} className="bn-skel-mt-lg" />
          <Skel w="100%" h={48} r={999} />
          <div className="bn-grid-2">
            {[0, 1, 2, 3].map((i) => (
              <Skel key={i} w="100%" h={48} r={999} />
            ))}
          </div>
          <Skel w={240} h={16} className="bn-skel-mt" />
          <div className="bn-actions bn-actions-split">
            <Skel h={52} r={999} className="bn-skel-btn" />
            <Skel h={52} r={999} className="bn-skel-btn" />
          </div>
        </div>

        <Hero skeleton />
      </div>
    </div>
  )
}

/** The order page's outline (?ref=) while its details load. `label` is announced to screen readers only. */
export function OrderSkeleton({ label }: { label: string }) {
  return (
    <div className="bn-order" aria-busy="true">
      <span className="bn-sr" role="status">
        {label}
      </span>
      <div className="bn-order-top" aria-hidden>
        <Skel w={40} h={40} r="50%" />
        <h1>Book foreign bank notes</h1>
        <Skel w={170} h={40} r={999} />
      </div>

      <div className="bn-thanks" aria-hidden>
        <Skel w={72} h={72} r="50%" />
        <Skel w={280} h={28} />
      </div>

      <div className="bn-tabs" aria-hidden>
        <span className="bn-skel-tab is-active">Updates</span>
        <span className="bn-skel-tab">Details</span>
        <Skel w={160} h={40} r={999} className="bn-tabs-aside" />
      </div>

      <div className="bn-stack" aria-hidden>
        <Skel w="100%" h={68} r={4} />
        <div className="bn-section-head">
          <Skel w={190} h={16} />
          <Skel w={120} h={40} r={999} />
        </div>
        <div className="bn-paygrid">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="bn-payfield">
              <Skel w={80} h={10} />
              <Skel w={i === 0 ? 130 : "70%"} h={i === 0 ? 20 : 14} className="bn-skel-mt-sm" />
            </div>
          ))}
        </div>
        <div className="bn-order-actions">
          <Skel w={150} h={52} r={999} />
          <Skel w={150} h={52} r={999} />
        </div>
      </div>
    </div>
  )
}

/**
 * A notice box (the API's Notices, and the page's own notes), as the app's BanknoteNoticeCard: an Image
 * ("InteracLogo") is a large logo block on the left; the Icon sits before the title. Notices use the exclamation
 * mark: "Info", "Warning" and "WarningCircle" all show it, "Lightbulb" a bulb, null / "None" nothing.
 */
export function Notice(props: {
  tone?: "info" | "warning" | "error" | "default"
  icon?: string | null
  image?: string | null
  title?: ReactNode
  aside?: ReactNode
  children?: ReactNode
  className?: string
  /** the larger type of the Details tab's "Bring a valid ID Card" */
  large?: boolean
}) {
  const tone = props.tone ?? "info"
  const icon = String(props.icon ?? "").toLowerCase()
  const size = props.large ? 28 : 24
  const glyph =
    !icon || icon === "none" || icon === "hide" ? null : icon === "lightbulb" ? (
      <Lightbulb size={size - 4} aria-hidden />
    ) : (
      <PiWarningCircle size={size} aria-hidden />
    )
  const logo = props.image && /interac/i.test(props.image)
  const hasHead = !!(props.title || props.aside)
  return (
    <div className={cx("bn-notice", `bn-notice-${tone}`, logo && "has-logo", !hasHead && glyph && "has-glyph", props.large && "is-large", props.className)}>
      {logo && (
        <span className="bn-notice-logo">
          <InteracLogo />
        </span>
      )}
      {/* no title: the icon stays on the left of the text */}
      {!hasHead && glyph && <span className="bn-notice-glyph">{glyph}</span>}
      <div className="bn-notice-main">
        {hasHead && (
          <div className="bn-notice-head">
            <span className="bn-notice-title">
              {glyph && <span className="bn-notice-ico">{glyph}</span>}
              {props.title && <b>{props.title}</b>}
            </span>
            {props.aside && <b className="bn-notice-sub">{props.aside}</b>}
          </div>
        )}
        {props.children && <div className="bn-notice-body">{props.children}</div>}
      </div>
    </div>
  )
}

/** Copies text; falls back to a hidden textarea where the Clipboard API is missing or blocked by the host. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* blocked: try the old way */
  }
  const ta = document.createElement("textarea")
  ta.value = text
  ta.setAttribute("readonly", "")
  ta.style.position = "fixed"
  ta.style.top = "-1000px"
  document.body.appendChild(ta)
  ta.select()
  let ok = false
  try {
    ok = document.execCommand("copy")
  } catch {
    ok = false
  }
  ta.remove()
  return ok
}

// ── Phone number with a country picker (like the app's DynamicPhoneNumber) ──────────────────────────────────────
/**
 * Phone number with a country-code pill: a port of the app's DynamicPhoneNumber (components/dynamics), as Bank notes
 * uses it — react-select pill (flag + "+1", type in it to search by name, ISO or code), Canada first, the number
 * typed as digits, checked with libphonenumber's isValid ("Phone Number is not valid!"). The form keeps the ISO and
 * the national digits; the API gets E.164.
 */
type PhoneOption = { value: string; iso: CountryCode; code: string }

const PHONE_OPTIONS: PhoneOption[] = PHONE_COUNTRIES.map((c) => ({ value: `+${c.code}-${c.iso}-${c.name}`, iso: c.iso, code: c.code }))

/** The app's countryCodeFilterOption. */
function phoneFilter(option: { data: PhoneOption }, input: string) {
  if (!input) return true
  const search = input.toLowerCase().replace(/\s+/g, "")
  const value = option.data.value.toLowerCase()
  const code = value.split("-")[0] // "+1"
  return value.includes(search) || option.data.iso.toLowerCase().includes(search) || code.includes(search) || code.replace("+", "").includes(search.replace(/^\+/, ""))
}

const phoneCodeLabel = (o: PhoneOption) => (
  <span className="bn-cc-label">
    <img src={countryFlagUrl(o.iso)} alt="" width={16} height={16} className="bn-flag" />
    {" +"}
    {o.code}
  </span>
)

/** The app's Styles("sm", …, emphasizeValue) for this select, so the pill and its menu look the same. */
const phoneSelectStyles: StylesConfig<PhoneOption, false> = {
  container: (b) => ({ ...b, height: 32, display: "flex", alignItems: "center", width: "max-content", minWidth: 80 }),
  control: (b, s) => ({
    ...b,
    border: "none",
    background: "transparent",
    borderRadius: "6.25rem",
    padding: 0,
    boxShadow: "none",
    minHeight: 0,
    minWidth: "6rem",
    opacity: s.isDisabled ? 0.8 : 1,
    cursor: s.isDisabled ? "not-allowed" : "pointer",
  }),
  valueContainer: (b) => ({ ...b, cursor: "pointer", padding: "0 0 0 10px", fontSize: 12 }),
  singleValue: (b) => ({ ...b, cursor: "pointer", fontSize: 12, margin: 0, color: "#333333", fontWeight: 500 }),
  input: (b) => ({ ...b, fontSize: 12, margin: 0, padding: 0 }),
  indicatorSeparator: () => ({ display: "none" }),
  dropdownIndicator: (b, s) => ({ ...b, padding: 4, color: "#737373", cursor: s.isDisabled ? "not-allowed" : "pointer" }),
  menuPortal: (b) => ({ ...b, zIndex: 9999 }),
  menu: (b) => ({
    ...b,
    marginTop: 16,
    minWidth: "min-content",
    borderRadius: 24,
    overflow: "hidden",
    fontFamily: '"Poppins", system-ui, -apple-system, "Segoe UI", sans-serif',
  }),
  menuList: (b) => ({ ...b, paddingTop: 0, paddingBottom: 0 }),
  option: (b, s) => {
    const hover = s.isSelected ? "#EDEDEE" : "#F5F5F5"
    return {
      ...b,
      padding: 12,
      fontSize: 12,
      whiteSpace: "nowrap",
      color: "#141400",
      cursor: "pointer",
      backgroundColor: s.isSelected ? "#EDEDEE" : s.isFocused ? "#F5F5F5" : "transparent",
      ":hover": { backgroundColor: hover },
      ":active": { backgroundColor: hover },
    }
  },
  noOptionsMessage: (b) => ({ ...b, fontSize: 12, color: "#737373", padding: "16px 8px" }),
}

/**
 * The app's ValueContainer (components/ui/select): the value and the search input sit in one flex row, so the
 * typing cursor comes after the flag and "+1" instead of on top of the flag (react-select's default grid stacks them).
 */
const PhoneValue = ({ children, ...p }: ValueContainerProps<PhoneOption, false>) => (
  <selectParts.ValueContainer {...p}>
    <div className="bn-rs-row">{children}</div>
  </selectParts.ValueContainer>
)

const PhoneCaret = (p: DropdownIndicatorProps<PhoneOption, false>) => (
  <selectParts.DropdownIndicator {...p}>
    <PiCaretDown size={16} className={cx("bn-cc-caret", p.selectProps.menuIsOpen && "is-open")} />
  </selectParts.DropdownIndicator>
)

export function PhoneInput(props: {
  label: string
  required?: boolean
  name?: string
  country: CountryCode
  digits: string
  error?: string
  onChange: (country: CountryCode, digits: string) => void
}) {
  const id = useId()
  const filled = props.digits !== ""
  const selected = PHONE_OPTIONS.find((o) => o.iso === props.country) ?? null

  function typed(v: string) {
    // A pasted "+44 7911 123456" switches the country.
    if (v.trim().startsWith("+")) {
      const digits = v.replace(/\D/g, "")
      const match = PHONE_COUNTRIES.filter((c) => digits.startsWith(c.code)).sort((a, b) => b.code.length - a.code.length)[0]
      const iso = match && (match.code === callingCode(props.country) ? props.country : match.iso)
      if (iso) return props.onChange(iso, nationalDigits(v, iso))
    }
    props.onChange(props.country, nationalDigits(v, props.country))
  }

  return (
    <div className="bn-field">
      <div className={cx("bn-input", "has-pre", filled && "is-filled", props.error && "is-error")}>
        <div className="bn-cc">
          <Select<PhoneOption, false>
            aria-label="Country code"
            value={selected}
            options={PHONE_OPTIONS}
            isSearchable
            filterOption={phoneFilter}
            formatOptionLabel={phoneCodeLabel}
            getOptionLabel={(o) => o.value}
            getOptionValue={(o) => o.value}
            noOptionsMessage={() => "No Options"}
            classNamePrefix="bn-rs"
            menuPortalTarget={document.body}
            menuPosition="fixed"
            menuPlacement="bottom"
            // close on page scroll so the fixed menu never drifts (as the app)
            closeMenuOnScroll={(e) => !(e.target instanceof Element && e.target.closest(".bn-rs__menu"))}
            menuShouldScrollIntoView={false}
            maxMenuHeight={220}
            components={{ DropdownIndicator: PhoneCaret, ValueContainer: PhoneValue }}
            styles={phoneSelectStyles}
            onChange={(o) => o && props.onChange(o.iso, props.digits)}
          />
        </div>
        <span className="bn-inwrap">
          <FieldLabel id={id} label={props.label} required={props.required} filled={filled} />
          <input
            id={id}
            name={props.name}
            type="tel"
            autoComplete="tel-national"
            inputMode="tel"
            placeholder=""
            value={props.digits}
            onChange={(e) => typed(e.target.value)}
            aria-invalid={!!props.error}
          />
        </span>
      </div>
      <FieldError>{props.error}</FieldError>
    </div>
  )
}

// ── "Hours & Map": a link that opens the location popup (as the app's PickupLocationHoursMapModal) ───────────────
export function HoursMapLink({ place, className }: { place: Place | null | undefined; className?: string }) {
  const [open, setOpen] = useState(false)
  if (!place) return null
  return (
    <>
      <button
        type="button"
        className={cx("bn-maplink", className)}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
      >
        Hours &amp; Map
      </button>
      <HoursMapModal place={place} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

export function HoursMapModal({ place, open, onClose }: { place: Place; open: boolean; onClose: () => void }) {
  const embed = mapEmbedUrl(place)
  const title = place.hours.length ? "Selected Location & Open Hours" : "Selected Location"
  return (
    <Modal open={open} onClose={onClose} label={title} size="map">
      <div className="bn-modal-head bn-map-head">
        <h2 className="bn-modal-title bn-modal-title-sm">{title}</h2>
        <CloseX onClick={onClose} />
      </div>
      <div className="bn-map-body">
        <div className="bn-map-info">
          <h3>{place.label}</h3>
          {place.address && <p className="bn-muted">{place.address}</p>}
          <hr />
          {place.hours.length ? (
            <dl className="bn-hours">
              {place.hours.map((h) => (
                <div key={h.day}>
                  <dt>{h.day}</dt>
                  <dd className={h.closed ? "is-closed" : undefined}>{h.hours}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="bn-muted">Opening hours are not available for this location yet.</p>
          )}
          {place.note && <p className="bn-muted">{place.note}</p>}
        </div>
        <div className="bn-map">
          {embed ? (
            <iframe title={`Map of ${place.label}`} src={embed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          ) : null}
          <div className="bn-map-card">
            {place.address && (
              <p>
                <MapPin size={16} aria-hidden /> <span>{place.address}</span>
              </p>
            )}
            {place.phone && (
              <p>
                <Phone size={16} aria-hidden /> <a href={`tel:${place.phone.replace(/[^\d+]/g, "")}`}>{place.phone}</a>
              </p>
            )}
            {place.mapsUrl && (
              <a className="bn-map-open" href={place.mapsUrl} target="_blank" rel="noopener">
                Locate on the Maps →
              </a>
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}
