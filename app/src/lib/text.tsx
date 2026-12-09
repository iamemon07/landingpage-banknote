// Display helpers: currency flags, safe HTML for back-end notices, and emphasis in card descriptions.
import { Fragment, type ReactNode } from "react"
import { asset } from "../config"

/** Flags shipped in public/flags (by country code). */
const FLAG_BY_CURRENCY: Record<string, string> = {
  AED: "ae", AUD: "au", BRL: "br", CAD: "ca", CHF: "ch", CNY: "cn", COP: "co", DKK: "dk", EUR: "eu", GBP: "gb",
  HKD: "hk", IDR: "id", ILS: "il", INR: "in", JPY: "jp", KRW: "kr", KWD: "kw", MXN: "mx", MYR: "my", NOK: "no",
  NZD: "nz", PHP: "ph", PKR: "pk", PLN: "pl", QAR: "qa", SAR: "sa", SEK: "se", SGD: "sg", THB: "th", TRY: "tr",
  USD: "us", ZAR: "za",
}

export function flagUrl(currency: string): string | null {
  const c = FLAG_BY_CURRENCY[currency.toUpperCase()]
  return c ? asset(`flags/${c}.svg`) : null
}

/** "It usually takes 0-1 business days to arrive" → the duration in bold, as in the designs. */
export function emphasizeDuration(text: string | null | undefined): ReactNode {
  if (!text) return null
  const parts = text.split(/(\d+\s*[-–]\s*\d+\s*business\s+days?|\d+\s*business\s+days?)/i)
  return parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p}</Fragment>))
}

// ── Safe HTML (notice descriptions are short HTML from the back-end) ──────────────────────────────────────────────
const ALLOWED = new Set(["B", "STRONG", "I", "EM", "U", "BR", "P", "UL", "OL", "LI", "SPAN", "A"])

function clean(node: Node, key: string): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent
  if (node.nodeType !== Node.ELEMENT_NODE) return null
  const el = node as Element
  const children = Array.from(el.childNodes).map((c, i) => clean(c, `${key}.${i}`))
  if (!ALLOWED.has(el.tagName)) return <Fragment key={key}>{children}</Fragment>
  const tag = el.tagName.toLowerCase()
  if (tag === "br") return <br key={key} />
  if (tag === "a") {
    const href = el.getAttribute("href") ?? ""
    if (!/^(https?:|mailto:|tel:)/i.test(href)) return <Fragment key={key}>{children}</Fragment>
    return (
      <a key={key} href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  }
  const Tag = tag as "b"
  return <Tag key={key}>{children}</Tag>
}

/** Renders a small HTML string with only basic formatting kept (no attributes, scripts or styles). */
export function SafeHtml({ html, className, inline }: { html: string | null | undefined; className?: string; inline?: boolean }) {
  if (!html) return null
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html")
  const root = doc.body.firstElementChild
  if (!root) return null
  const kids = Array.from(root.childNodes).map((n, i) => clean(n, String(i)))
  return inline ? <span className={className}>{kids}</span> : <div className={className}>{kids}</div>
}

const HAS_TAG = /<\/?[a-z][^>]*>/i

/**
 * A description from the API: HTML when it has tags (e.g. "It takes <b>0-1 business days</b>"), as the app renders
 * it; plain text gets the duration in bold.
 */
export function RichText({ text }: { text: string | null | undefined }) {
  if (!text) return null
  if (HAS_TAG.test(text)) return <SafeHtml html={text} inline />
  return <>{emphasizeDuration(text)}</>
}
