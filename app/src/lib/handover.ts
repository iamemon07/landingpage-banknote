// What the page was opened with, and the booking kept for this tab.
//
//   From the calculator:  /book-bank-notes/?from=CAD&to=USD&amount=1000&rate=0.7092&lock=1
//     amount is what the customer gives, in `from`. rate is the calculator's rate (display only: the API re-quotes).
//     lock=1 means the website already showed "Book Transaction" and the customer pressed "Lock Rate & Proceed".
//   From the calculator's Pickup button:  /book-bank-notes/?from=CAD&to=USD&amount=1000&rate=0.7092&method=pickup
//     No lock: this page shows "Place an Order" (Lock Rate & Proceed). method picks the receiving method for the
//     customer once the rate is locked (pickup = Cash Pickup; delivery = Home Delivery, once it is offered).
//   Order link:           /book-bank-notes/?ref=<RequestId>   (also ?requestID=, the in-app name)
import type { CreateResponse } from "../api/types"
import type { Choices, Customer } from "./booking"

export type Method = "pickup" | "delivery" | null

export type Handover =
  | { kind: "order"; ref: string }
  | { kind: "new"; from: string; to: string; amount: number; lock: boolean; method: Method }

export function readHandover(search = window.location.search): Handover {
  const q = new URLSearchParams(search)
  const ref = (q.get("ref") ?? q.get("requestID") ?? q.get("requestId") ?? "").trim()
  if (/^[A-Za-z0-9_-]{4,64}$/.test(ref)) return { kind: "order", ref }
  const code = (v: string | null, d: string) => (/^[A-Za-z]{3}$/.test(v ?? "") ? (v as string).toUpperCase() : d)
  const amount = Number(q.get("amount"))
  return {
    kind: "new",
    from: code(q.get("from"), "CAD"),
    to: code(q.get("to"), "USD"),
    amount: Number.isFinite(amount) && amount > 0 ? amount : 0,
    lock: q.get("lock") === "1",
    method: methodOf(q.get("method")),
  }
}

function methodOf(v: string | null): Method {
  const m = (v ?? "").trim().toLowerCase()
  return m === "pickup" || m === "delivery" ? m : null
}

function setSearch(search: string) {
  const url = new URL(window.location.href)
  url.search = search
  url.hash = ""
  window.history.replaceState(null, "", url)
}

/** Move to the order link without a reload (so refresh and sharing land on the order). */
export const goToOrder = (ref: string) => setSearch(`?ref=${encodeURIComponent(ref)}`)

/** After booking, drop lock=1 so a refresh restores the booking instead of locking a new rate. */
export function markLocked() {
  const q = new URLSearchParams(window.location.search)
  q.delete("lock")
  setSearch(q.toString() ? `?${q}` : "")
}

export function orderUrl(ref: string) {
  const url = new URL(window.location.href)
  url.search = `?ref=${encodeURIComponent(ref)}`
  url.hash = ""
  return url.toString()
}

// The booked request and what the customer has entered survive a reload in this tab until the rate lock ends.
/** rate: the pair leg's ExchangeRateCalculated as sent when the rate was locked (missing in older saves). */
/** adjust: the whole-note popup open at the time ("required" or "review"), so a reload shows it again. */
export type SavedFlow = {
  booking: CreateResponse
  rate?: string
  customer: Customer
  choices: Choices
  agreed: boolean
  adjust?: "required" | "review" | null
}
const KEY = "rlbn-flow"

export function saveFlow(f: SavedFlow) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(f))
  } catch {
    /* private mode */
  }
}

export function loadFlow(): SavedFlow | null {
  try {
    const f = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as SavedFlow | null
    const end = f?.booking?.ExpireDateTime
    return f && end && Date.parse(end) > Date.now() ? f : null
  } catch {
    return null
  }
}

export function dropFlow() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* nothing to drop */
  }
}
