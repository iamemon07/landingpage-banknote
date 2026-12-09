// Shared building blocks, styled after the Figma "Book foreign bank notes" screens (see styles.css).
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  Info,
  Lightbulb,
  MapPin,
  Phone,
  Search,
  TriangleAlert,
  X,
} from "lucide-react"
import {
  Bank as PiBank,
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
import { callingCode, countryFlagUrl, formatNational, nationalDigits, PHONE_COUNTRIES } from "./lib/phone"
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
export function Modal(props: { open: boolean; onClose?: () => void; children: ReactNode; size?: "sm" | "md" | "lg" | "map"; label: string }) {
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
    document.querySelector(".bn") ?? document.body,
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
      <div className={cx("bn-input", !!(icon || prefix) && "has-pre", filled && "is-filled", error && "is-error", rest.disabled && "is-disabled")}>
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
      <div className={cx("bn-input", "bn-select", !!props.icon && "has-pre", selected && "is-filled", props.error && "is-error", open && "is-open")}>
        {props.icon && <span className="bn-ico">{props.icon}</span>}
        <span className="bn-inwrap">
          <FieldLabel label={props.label} required={props.required} filled={!!selected} />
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
        </span>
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

export function MethodIcon({ instruction, size = 20, fill }: { instruction: Instruction; size?: number; fill?: boolean }) {
  const k = iconKey(instruction)
  const weight = fill ? "fill" : "regular"
  if (k === "interac") return <img src={asset("media/interac.png")} alt="Interac" className="bn-interac" />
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
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const ref = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!open) return
    search.current?.focus()
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [open])

  const term = q.trim().toLowerCase().replace(/^\+/, "")
  const list = term
    ? PHONE_COUNTRIES.filter((c) => c.name.toLowerCase().includes(term) || c.iso.toLowerCase() === term || c.code.startsWith(term))
    : PHONE_COUNTRIES
  const filled = props.digits !== ""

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
    <div className="bn-field bn-drop" ref={ref}>
      <div className={cx("bn-input", "has-pre", filled && "is-filled", props.error && "is-error", open && "is-open")}>
        <button
          type="button"
          className="bn-cc"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Country code +${callingCode(props.country)}, change`}
          onClick={() => {
            setQ("")
            setOpen((o) => !o)
          }}
        >
          <img src={countryFlagUrl(props.country)} alt="" width={16} height={16} className="bn-flag" />
          +{callingCode(props.country)}
          <ChevronDown size={14} aria-hidden />
        </button>
        <span className="bn-inwrap">
          <FieldLabel id={id} label={props.label} required={props.required} filled={filled} />
          <input
            id={id}
            name={props.name}
            type="tel"
            autoComplete="tel-national"
            inputMode="tel"
            placeholder=""
            value={formatNational(props.digits, props.country)}
            onChange={(e) => typed(e.target.value)}
            aria-invalid={!!props.error}
          />
        </span>
      </div>
      {open && (
        <div className="bn-menu bn-cc-menu">
          <div className="bn-cc-search">
            <Search size={16} aria-hidden />
            <input
              ref={search}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
              placeholder="Search country or code"
              aria-label="Search country or code"
            />
          </div>
          <ul role="listbox" aria-label="Country code">
            {list.map((c) => (
              <li key={c.iso}>
                <button
                  type="button"
                  role="option"
                  aria-selected={c.iso === props.country}
                  className={cx("bn-opt", "bn-cc-opt", c.iso === props.country && "is-selected")}
                  onClick={() => {
                    props.onChange(c.iso, props.digits)
                    setOpen(false)
                  }}
                >
                  <img src={countryFlagUrl(c.iso)} alt="" width={20} height={20} className="bn-flag" />
                  <span className="bn-cc-name">{c.name}</span>
                  <span className="bn-cc-code">+{c.code}</span>
                </button>
              </li>
            ))}
            {!list.length && <li className="bn-muted bn-cc-none">No country found</li>}
          </ul>
        </div>
      )}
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
