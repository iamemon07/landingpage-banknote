// What the page was opened with, and the booking kept for this tab.
//
//   From the calculator:  /book-bank-notes/?from=CAD&to=USD&amount=1000&rate=0.7092&lock=1
//     amount is what the customer gives, in `from`. rate is the calculator's rate (display only: the API re-quotes).
//     lock=1 means the website already showed "Book Transaction" and the customer pressed "Lock Rate & Proceed".
//   From the calculator's Pickup button:  /book-bank-notes/?from=CAD&to=USD&amount=1000&rate=0.7092&method=pickup
//     No lock: this page shows "Place an Order" (Lock Rate & Proceed). method picks the receiving method for the
//     customer once the rate is locked (pickup = Cash Pickup; delivery = Home Delivery, once it is offered).
//   Order link:           /book-bank-notes/?ref=<RequestId>   (also ?requestID=, the in-app name)
//   Once booked:          /book-bank-notes/?booking=<RequestId>   (no amount, rate or currencies)
//     Identifies the booking only: it is restored from sessionStorage (rlbn-flow) in this tab, not fetched. Not ?ref=,
//     which opens the submitted order from the API. The calculator's values are kept (rlbn-start) only to prefill a
//     new lock after this one ends.
import type { CreateResponse } from "../api/types"
import type { Choices, Customer } from "./booking"

export type Method = "pickup" | "delivery" | null

export type Handover =
  | { kind: "order"; ref: string }
  | { kind: "new"; from: string; to: string; amount: number; lock: boolean; method: Method; booking?: string }

const REF = /^[A-Za-z0-9_-]{1,64}$/

export function readHandover(search = window.location.search): Handover {
  const q = new URLSearchParams(search)
  const ref = (q.get("ref") ?? q.get("requestID") ?? q.get("requestId") ?? "").trim()
  if (/^[A-Za-z0-9_-]{4,64}$/.test(ref)) return { kind: "order", ref }
  // the address after booking (?booking=<RequestId>, or plain): what the calculator sent, for a new lock once this
  // booking has ended
  const booking = (q.get("booking") ?? "").trim()
  const keys = [...q.keys()]
  if (!keys.length || (keys.length === 1 && keys[0] === "booking")) {
    const start = loadStart()
    const ref = REF.test(booking) ? booking : undefined
    if (start) return { ...start, booking: ref }
    if (ref) return { kind: "new", from: "CAD", to: "USD", amount: 0, lock: false, method: null, booking: ref }
  }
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

/** Starting over (the lock ended): the old booking's id leaves the address. */
export const clearBooking = () => setSearch("")

/** The booking's id for the address: its RequestId (as the order link), else its Id. */
export const bookingRef = (b: CreateResponse) => b.RequestId?.trim() || String(b.Id)

/**
 * After booking, the address only names the booking (?booking=<RequestId>): no amount, rate or currencies. A refresh
 * restores the booking from sessionStorage (and, with lock=1 gone, doesn't lock a new rate). The calculator's values
 * are kept in this tab only to prefill the next lock.
 */
export function markLocked(start: Extract<Handover, { kind: "new" }>, booking: CreateResponse) {
  try {
    const { booking: _, ...values } = start
    sessionStorage.setItem(START_KEY, JSON.stringify({ ...values, lock: false }))
  } catch {
    /* private mode */
  }
  setSearch(`?booking=${encodeURIComponent(bookingRef(booking))}`)
}

const START_KEY = "rlbn-start"

function loadStart(): Extract<Handover, { kind: "new" }> | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(START_KEY) ?? "null")
    if (!s || !/^[A-Z]{3}$/.test(s.from) || !/^[A-Z]{3}$/.test(s.to)) return null
    const amount = Number(s.amount)
    return {
      kind: "new",
      from: s.from,
      to: s.to,
      amount: Number.isFinite(amount) && amount > 0 ? amount : 0,
      lock: false,
      method: methodOf(s.method),
    }
  } catch {
    return null
  }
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
