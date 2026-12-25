// Pure booking logic (no React, no fetch): rates, instructions and their fields, submit body, status display.
// Mirrors the in-app flow (Front-end/src/pages/bankNotes) and the back-end guest quote (banknotepublic.service.ts).
import type {
  AlignmentOption,
  CreateResponse,
  DetailsResponse,
  ExchangePair,
  FieldOption,
  Instruction,
  InstructionField,
  RequestStatus,
  SubmitRequest,
} from "../api/types"
import type { CountryCode } from "libphonenumber-js"
import { DEFAULT_PHONE_COUNTRY, isPhoneCountry, phoneE164 } from "./phone"

export type PairQuote = {
  ref: string // reference currency, CAD
  foreign: string
  fromRef: boolean // customer gives CAD
  /** fromRef: foreign per 1 CAD (Sell leg). Otherwise: CAD per 1 foreign (Buy leg). */
  rate: number
  /** The leg's ExchangeRateCalculated exactly as the API sent it (shown as the exchange rate, as in the app). */
  rateSent: string
}

/** Same lookup as the back-end's quoteGuest: Conversion "CAD/USD", Sell when giving CAD, Buy when giving foreign. */
export function findQuote(pairs: ExchangePair[], from: string, to: string): PairQuote | null {
  for (const p of pairs) {
    const [ref, foreign] = p.Conversion.toUpperCase().split("/")
    if (!ref || !foreign || ![ref, foreign].includes(from) || ![ref, foreign].includes(to) || from === to) continue
    const fromRef = from === ref
    const leg = fromRef ? p.Sell : p.Buy
    const rate = Number(leg?.ExchangeRateCalculated)
    if (!leg?.IsActive || !Number.isFinite(rate) || rate <= 0) return null
    return { ref, foreign, fromRef, rate, rateSent: String(leg.ExchangeRateCalculated ?? "").trim() || String(leg.ExchangeRate ?? "").trim() }
  }
  return null
}

// ── Pair limits (BaseMinAmount / BaseMaxAmount) ────────────────────────────────────────────────────────────────────
// Same rules as the app's banknotePairLimits.ts (Front-end/src/pages/bankNotes/utils) and the back-end's guest quote:
// the pair leg for the direction (Sell when giving CAD, Buy when giving foreign) carries BaseMinAmount / BaseMaxAmount,
// checked against the FOREIGN amount (what create sends as ForeignAmount), in the foreign currency. Max is reported
// first. A null / missing limit is not checked.

export type PairLimits = { min: number | null; max: number | null; currency: string }
export type PairLimitBreach = { kind: "min" | "max"; limit: number; currency: string }

const pairLimitNumber = (v: unknown): number | null => {
  if (v == null || v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Limits for the chosen direction, or null when the pair isn't found. */
export function pairLimits(pairs: ExchangePair[], from: string, to: string): PairLimits | null {
  for (const p of pairs) {
    const [ref, foreign] = p.Conversion.toUpperCase().split("/").map((c) => c.trim())
    if (!ref || !foreign) continue
    const fromRef = from === ref && to === foreign
    const toRef = from === foreign && to === ref
    if (!fromRef && !toRef) continue
    const leg = fromRef ? p.Sell : p.Buy
    if (!leg) return null
    return { min: pairLimitNumber(leg.BaseMinAmount), max: pairLimitNumber(leg.BaseMaxAmount), currency: foreign }
  }
  return null
}

/** Which limit the foreign amount breaks, if any. No amount yet: nothing to report. */
export function pairLimitBreach(limits: PairLimits | null, foreignAmount: number): PairLimitBreach | null {
  if (!limits || !(foreignAmount > 0)) return null
  if (limits.max != null && foreignAmount > limits.max) return { kind: "max", limit: limits.max, currency: limits.currency }
  if (limits.min != null && foreignAmount < limits.min) return { kind: "min", limit: limits.min, currency: limits.currency }
  return null
}

/** The API books by ForeignAmount. The calculator hands over what the customer gives (amount in `from`). */
export function foreignAmountFor(q: PairQuote, amountInFrom: number): number {
  return q.fromRef ? round2(amountInFrom * q.rate) : round2(amountInFrom)
}

/**
 * The app's formatExchangeRateEquationAsSent: "CAD 1 = USD 0.698" / "USD 1 = CAD 1.3802", the rate exactly as the API
 * sent it (no rounding or padding). `rate` is the pair leg's ExchangeRateCalculated; the booking's Rate is the fallback.
 */
export function rateText(from: string, to: string, rate: string | number | null | undefined, fallback?: number): string {
  const sent = typeof rate === "string" ? rate.trim() : rate != null && Number.isFinite(rate) ? String(rate) : ""
  const value = sent && Number(sent.replace(/,/g, "")) > 0 ? sent : fallback && fallback > 0 ? String(fallback) : ""
  return from && to && value ? `${from} 1 = ${to} ${value}` : ""
}

// ── Instructions ──────────────────────────────────────────────────────────────────────────────────────────────────
// Foreign instructions = how the customer receives the cash (Cash Pickup, Home Delivery…).
// Local instructions   = how the customer pays us (Wire, E-Transfer, Cash, Bill Payment…).

export const findInstruction = (list: Instruction[], id: number | null) =>
  id == null ? null : list.find((i) => i.Id === id) ?? null

/** The only active instruction is picked for the customer (e.g. one receiving method). `ok` narrows it further (limits). */
export const soleActive = (list: Instruction[], ok: (i: Instruction) => boolean = (i) => i.IsActive) => {
  const active = list.filter((i) => i.IsActive && ok(i))
  return active.length === 1 ? active[0].Id : null
}

// ── Instruction limits (Min / Max) ─────────────────────────────────────────────────────────────────────────────────
// create sends Min / Max on an instruction when RL_Banknote_Limitation has a row for it, in that instruction's own
// Currency. The back-end checks each one at submit against the amount in that currency, after the whole-note choice:
// a local instruction (CAD: how the customer pays us when buying) against the CAD amount, a foreign one (Cash Pickup…)
// against the foreign amount. So "Minimum CAD 100.00" on E-Transfer means CAD 100, not USD 100. A method whose range
// the amount falls outside can't be picked. No Min / Max = no limit: the method stays open.

const limitNumber = (v: unknown): number | null => {
  if (v == null || v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** The amount and currency an instruction's Min / Max apply to (its own currency), as the back-end's submit check. */
export function limitAmount(c: CreateResponse, i: Instruction, alignmentKey: string | null): { amount: number; currency: string } {
  const { pay, get } = chosenAmounts(c, alignmentKey)
  const fallback = i.CurrencyType === "ForeignCurrency" ? foreignSide(c).currency : "CAD"
  const currency = String(i.Currency || fallback).toUpperCase()
  if (currency === c.FromCurrency) return { amount: pay, currency }
  if (currency === c.ToCurrency) return { amount: get, currency }
  // a currency outside the pair: fall back to the side the instruction belongs to
  const local = i.CurrencyType !== "ForeignCurrency"
  const fromIsLocal = c.FromCurrency === "CAD"
  return { amount: local === fromIsLocal ? pay : get, currency: local === fromIsLocal ? c.FromCurrency : c.ToCurrency }
}

/** null when the amount fits the instruction's Min / Max (or it has none), otherwise why it doesn't, in its currency. */
export function limitIssue(c: CreateResponse, i: Instruction, alignmentKey: string | null): string | null {
  const min = limitNumber(i.Min)
  const max = limitNumber(i.Max)
  if (min == null && max == null) return null
  const { amount, currency } = limitAmount(c, i, alignmentKey)
  if (min != null && amount < min) return `Minimum ${currency} ${money(min)}`
  if (max != null && amount > max) return `Maximum ${currency} ${money(max)}`
  return null
}

/** Active and the amount fits its Min / Max. */
export function isSelectable(c: CreateResponse, i: Instruction | null | undefined, alignmentKey: string | null): i is Instruction {
  if (!i?.IsActive) return false
  return limitIssue(c, i, alignmentKey) == null
}

/** Card icon key from the API (package, van, money, bank, receipt, interac), with the in-app fallback. */
export function iconKey(i: Instruction): string {
  const fromApi = String(i.IconType ?? "").trim().toLowerCase()
  if (fromApi) return fromApi
  const m = i.PaymentMethod
  if (m === "CASH_PICKUP") return "package"
  if (m === "CASH_DELIVERY") return i.CurrencyType === "ForeignCurrency" ? "van" : "money"
  if (m === "BILLPAYMENT") return "receipt"
  if (m === "ETRANSFER") return "interac"
  return "bank"
}

/** Instruction Fields arrive as an array (or JSON text on older data), sorted by `order`. */
export function instructionFields(i: Instruction | null): InstructionField[] {
  if (!i?.Fields) return []
  let raw: unknown = i.Fields
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(raw)) return []
  return (raw.filter((f) => f && typeof f === "object" && typeof f.name === "string") as InstructionField[])
    .slice()
    .sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9))
}

const key = (v?: string | null) => String(v ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "")

export const isPickupField = (f: InstructionField) => key(f.name) === "pickuplocation"

/** A free-text note / comment field (same name/label match as the app's banknote flow); shown last in the details. */
export function isNoteField(f: InstructionField): boolean {
  return [key(f.name), key(f.label)].some(
    (t) => t.includes("description") || t.includes("comment") || t.includes("additional") || (t.includes("note") && !t.includes("phonenumber")),
  )
}

/** Fields the form already asks for (name, phone, email): filled from the customer, never shown twice. */
export function customerFieldValue(f: InstructionField, c: Customer): string | null {
  const k = key(f.name)
  const l = key(f.label)
  const has = (t: string) => k.includes(t) || l.includes(t)
  if (has("firstname") || has("givenname") || k === "first") return c.firstName.trim()
  if (has("lastname") || has("familyname") || k === "last") return c.lastName.trim()
  if (k === "name" || k === "fullname" || has("beneficiaryname") || has("receivername")) {
    return `${c.firstName} ${c.lastName}`.trim()
  }
  if (k === "email" || has("emailaddress")) return c.email.trim()
  if (k === "phone" || has("phonenumber")) return customerPhone(c)
  return null
}

/** Saved bank accounts are for signed-in customers; guests never see these fields (the API clears their options). */
const isAccountField = (f: InstructionField) => key(f.name).includes("bankaccount")

/** Fields the guest fills in for an instruction: everything except the ones above. */
export function visibleFields(i: Instruction | null, c: Customer): InstructionField[] {
  return instructionFields(i).filter((f) => customerFieldValue(f, c) == null && !isAccountField(f))
}

export function pickupOptions(i: Instruction | null): FieldOption[] {
  return instructionFields(i).find(isPickupField)?.options ?? []
}

export function isFieldRequired(f: InstructionField): boolean {
  if (typeof f.isRequired === "boolean") return f.isRequired
  if (typeof f.required === "boolean") return f.required
  return true
}

export function validateFields(fields: InstructionField[], values: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const f of fields) {
    const label = f.label || f.name
    const v = (values[f.name] ?? "").trim()
    if (isFieldRequired(f) && !v) {
      errors[f.name] = `${label} is required`
      continue
    }
    if (!v || !f.validation) continue
    try {
      if (!new RegExp(f.validation).test(v)) errors[f.name] = f.validationMessage || `Check ${label}`
    } catch {
      /* malformed server regex: the required check still applies */
    }
  }
  return errors
}

// ── Guest account details ─────────────────────────────────────────────────────────────────────────────────────────
// In the app these come from the customer's saved accounts (the instruction's BankAccount field). Guests have none,
// so the page asks for the values and sends them as FieldValues under the names the back-end reads:
// Interac email (EMAIL_FIELD_NAMES in banknote-apaylo.helper.ts) and BankName/AccountNumber/Country
// (buildBanknoteReceiverDetails). Same rule as the app: E-Transfer when paying us, Wire/EFT when receiving CAD.

/** Customer gives CAD (buys foreign notes). Otherwise they sell foreign notes for CAD. */
export const isBuying = (c: CreateResponse) => c.FromCurrency === "CAD"

export type GuestAccountKind = "interac" | "bank" | null

export function guestAccountKind(c: CreateResponse, payingId: number | null): GuestAccountKind {
  const m = findInstruction(c.LocalInstructions, payingId)?.PaymentMethod
  if (m === "ETRANSFER") return "interac"
  if (!isBuying(c) && (m === "WIRE" || m === "EFT")) return "bank"
  return null
}

export const INTERAC_EMAIL = "InteracRequestEmail"
export const BANK_FIXED = { Currency: "CAD", Country: "Canada" } as const

export type GuestInput = { name: string; label: string; digits?: [number, number]; max: number }
export const BANK_INPUTS: GuestInput[] = [
  // Two-column grid, row by row: Institution | Transit, then Account Number | Bank Name.
  { name: "InstitutionNumber", label: "Institution Number", digits: [3, 3], max: 3 },
  { name: "TransitNumber", label: "Bank Transit Number", digits: [5, 5], max: 5 },
  { name: "AccountNumber", label: "Bank Account Number", digits: [5, 12], max: 12 },
  { name: "BankName", label: "Bank Name", max: 100 },
]

/** The value shown in an account input: only what the guest typed. The Interac email starts empty, never copied from the contact email. */
export function guestValue(name: string, ch: Choices, _customer: Customer): string {
  return ch.fieldValues[name] ?? ""
}

export function guestAccountErrors(c: CreateResponse, customer: Customer, ch: Choices): Record<string, string> {
  const kind = guestAccountKind(c, ch.payingId)
  const errors: Record<string, string> = {}
  if (kind === "interac") {
    const v = guestValue(INTERAC_EMAIL, ch, customer).trim()
    if (!EMAIL_RE.test(v) || v.length > 100) errors[INTERAC_EMAIL] = "Enter a valid email for the Interac request"
  }
  if (kind === "bank") {
    for (const f of BANK_INPUTS) {
      const v = (ch.fieldValues[f.name] ?? "").trim()
      if (!v) errors[f.name] = `${f.label} is required`
      else if (f.digits && !new RegExp(`^\\d{${f.digits[0]},${f.digits[1]}}$`).test(v)) {
        errors[f.name] = f.digits[0] === f.digits[1] ? `${f.label} must be ${f.digits[0]} digits` : `${f.label} must be ${f.digits[0]}–${f.digits[1]} digits`
      }
    }
  }
  return errors
}

function guestAccountValues(c: CreateResponse, customer: Customer, ch: Choices): Array<{ name: string; value: string }> {
  const kind = guestAccountKind(c, ch.payingId)
  if (kind === "interac") return [{ name: INTERAC_EMAIL, value: guestValue(INTERAC_EMAIL, ch, customer).trim() }]
  if (kind !== "bank") return []
  return [
    { name: "AccountHolderName", value: `${customer.firstName} ${customer.lastName}`.trim() },
    ...BANK_INPUTS.map((f) => ({ name: f.name, value: (ch.fieldValues[f.name] ?? "").trim() })),
    { name: "Currency", value: BANK_FIXED.Currency },
    { name: "Country", value: BANK_FIXED.Country },
  ]
}

// ── Alignment (whole notes) ───────────────────────────────────────────────────────────────────────────────────────
/** alignment is [round up, round down], or null when the amount is already a whole-note amount. */
export function alignmentChoices(c: CreateResponse): AlignmentOption[] | null {
  const list = (c.alignment ?? []).filter((a) => a?.key)
  return list.length > 1 ? list : null
}

/** The foreign currency side of a booking: the notes we pay out (buying) or take in (selling), and its exact amount. */
export function foreignSide(c: CreateResponse): { currency: string; exact: number; payout: boolean } {
  const payout = c.FromCurrency === "CAD"
  return payout
    ? { currency: c.ToCurrency, exact: c.ToAmount, payout }
    : { currency: c.FromCurrency, exact: c.FromAmount, payout }
}

/** The whole-note option nearest the exact amount (the design's "Closest"); on a tie, the first one. */
export function closestChoice(c: CreateResponse): AlignmentOption | null {
  const list = alignmentChoices(c)
  if (!list) return null
  const { payout, exact } = foreignSide(c)
  const gap = (o: AlignmentOption) => Math.abs((payout ? o.toAmount : o.fromAmount) - exact)
  return list.reduce((best, o) => (gap(o) < gap(best) ? o : best), list[0])
}

/** Amounts the customer will actually pay and get, after the whole-note choice. */
export function chosenAmounts(c: CreateResponse, alignmentKey: string | null) {
  const a = c.alignment?.find((o) => o.key === alignmentKey)
  return a ? { pay: a.fromAmount, get: a.toAmount } : { pay: c.FromAmount, get: c.ToAmount }
}

/**
 * What the customer actually receives: `get` minus the chosen local instruction's fee when that fee is charged in the
 * currency they receive (FEE comes only when they receive CAD, and is deducted from the payout). Display only: the
 * submit body still sends the amounts from chosenAmounts.
 */
export function receiveAmount(c: CreateResponse, get: number, local: Instruction | null | undefined): number {
  const fee = instructionFee(local)
  if (fee == null || (local?.Currency || c.ToCurrency) !== c.ToCurrency) return get
  return Math.max(0, round2(get - fee))
}

// ── Compliance (above the threshold the API sends option lists)──────────────────────────────────────────────────
export const isOther = (v: string) => /^other\b/i.test(v.trim())

// ── Submit ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** phoneNumber holds the national digits; phoneCountry the ISO code picked next to it (Canada by default). */
export type Customer = { firstName: string; lastName: string; email: string; phoneNumber: string; phoneCountry?: string }

export const customerCountry = (c: Customer): CountryCode => (isPhoneCountry(c.phoneCountry) ? c.phoneCountry : DEFAULT_PHONE_COUNTRY)
export const customerPhone = (c: Customer) => phoneE164(c.phoneNumber, customerCountry(c))

export type Choices = {
  receivingId: number | null // foreign instruction
  payingId: number | null // local instruction
  alignmentKey: string | null
  fieldValues: Record<string, string>
  purpose: string
  purposeOther: string
  source: string
  sourceOther: string
}

export function buildSubmit(c: CreateResponse, customer: Customer, ch: Choices): SubmitRequest | { error: string } {
  const foreign = findInstruction(c.ForeignInstructions, ch.receivingId)
  const local = findInstruction(c.LocalInstructions, ch.payingId)
  const buying = isBuying(c)
  if (!isSelectable(c, foreign, ch.alignmentKey)) return { error: buying ? "Choose how you'd like to receive your cash." : "Choose how you'd like to pay us." }
  if (!isSelectable(c, local, ch.alignmentKey)) return { error: buying ? "Choose how you'd like to pay us." : "Choose how you'd like to receive your money." }
  if (alignmentChoices(c) && !ch.alignmentKey) return { error: "Choose an amount in whole notes." }
  const accountErrors = Object.values(guestAccountErrors(c, customer, ch))
  if (accountErrors.length) return { error: accountErrors[0] }

  // Account details first: the back-end takes the first email-like value as the Interac address.
  const FieldValues: Array<{ name: string; value: string }> = guestAccountValues(c, customer, ch)
  for (const f of [...instructionFields(foreign), ...instructionFields(local)]) {
    if (isAccountField(f) || FieldValues.some((v) => v.name === f.name)) continue
    const value = (customerFieldValue(f, customer) ?? ch.fieldValues[f.name] ?? "").trim()
    if (value) FieldValues.push({ name: f.name, value })
  }
  const purpose = isOther(ch.purpose) ? ch.purposeOther.trim() : ch.purpose
  const source = isOther(ch.source) ? ch.sourceOther.trim() : ch.source

  return {
    BankNoteRequestId: c.Id,
    LocalInstructionId: local.Id,
    ForeignInstructionId: foreign.Id,
    ...(ch.alignmentKey ? { AlignmentKey: ch.alignmentKey } : {}),
    ...(FieldValues.length ? { FieldValues } : {}),
    ...(c.PurposeOfTransaction && purpose ? { PurposeOfTransaction: purpose } : {}),
    ...(c.SourceOfFund && source ? { SourceOfFund: source } : {}),
    firstName: customer.firstName.trim(),
    lastName: customer.lastName.trim(),
    email: customer.email.trim(),
    phoneNumber: customerPhone(customer),
  }
}

// ── Status ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type StatusView = "awaiting_payment" | "in_review" | "ready" | "completed" | "cancelled" | "expired"

export function statusView(s: RequestStatus, userMarkedPaid?: string | null): StatusView {
  switch (s) {
    case "Booked":
    case "PendingClient":
      return userMarkedPaid ? "in_review" : "awaiting_payment"
    case "Pending":
    case "Verification":
    case "WaitingSignature":
      return "in_review"
    case "Approved":
    case "Collection":
      return "ready"
    case "Completed":
      return "completed"
    case "Canceled":
      return "cancelled"
    case "Expired":
      return "expired"
  }
}

export function detailsStatus(d: DetailsResponse): StatusView {
  return statusView(d.ConversionDetails.TransferStatus, d.ConversionDetails.UserMarkedPaid)
}

// ── Small helpers ─────────────────────────────────────────────────────────────────────────────────────────────────
export const round2 = (n: number) => Math.round(n * 100) / 100

export const money = (n: number) =>
  n.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * The fee create returned on an instruction (FEE: local, non-cash, customer receives CAD), or null.
 * 0 counts as no fee: the back-end also sends 0 when no fee tier matches.
 */
export function instructionFee(i: Instruction | null | undefined): number | null {
  if (!i || i.FEE == null) return null
  const fee = Number(i.FEE)
  return Number.isFinite(fee) && fee > 0 ? fee : null
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
