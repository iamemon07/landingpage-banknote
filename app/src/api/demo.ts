// Demo mode: answers every route in the browser with sample data in the API's own shapes. Nothing leaves the page.
// Bookings are kept in localStorage so the order link (?ref=) works after a reload.
// Shapes follow the guest API (banknotepublic.service.ts): instruction cards, pickupLocation options, notices.
import { ApiError, type Route } from "./errors"
import type { CreateResponse, DetailsResponse, ExchangePair, Instruction, InstructionField, SubmitRequest, TrackingResponse } from "./types"

const PAIRS: Array<[string, number, number]> = [
  // foreign, Sell rate (foreign per 1 CAD), Buy rate (CAD per 1 foreign)
  ["USD", 0.69908, 1.3802],
  ["EUR", 0.6511, 1.5025],
  ["GBP", 0.5534, 1.7741],
]
/** Above this CAD amount the API sends purpose / source-of-funds lists (SourceReasonCAD on the server). */
const COMPLIANCE_CAD = 2500

const leg = (id: number, type: "BUY" | "SELL", foreign: string, rate: number) => ({
  Id: id,
  BaseMinAmount: null,
  BaseMaxAmount: null,
  IsActive: true,
  Type: type,
  ExchangeRate: String(rate),
  ExchangeRateCalculated: String(rate),
  BaseCurrency: "CAD",
  QuoteCurrency: foreign,
  BaseLabel: "Canadian Dollar",
  QuoteLabel: foreign,
})

const pairs = (): ExchangePair[] =>
  PAIRS.map(([cur, sell, buy], i) => ({
    Conversion: `CAD/${cur}`,
    Sell: leg(i * 2 + 1, "SELL", cur, sell),
    Buy: leg(i * 2 + 2, "BUY", cur, buy),
  }))

const HOURS: Array<Record<string, string>> = [
  { monday: "10:00 - 18:00" },
  { tuesday: "10:00 - 18:00" },
  { wednesday: "10:00 - 18:00" },
  { thursday: "10:00 - 18:00" },
  { friday: "10:00 - 18:00" },
  { saturday: "11:00 - 16:00" },
  { sunday: "Closed" },
]

const PICKUP_FIELD: InstructionField = {
  name: "pickupLocation",
  label: "Location",
  type: "select",
  order: 1,
  isRequired: true,
  options: [
    {
      label: "Toronto Retail Shop",
      value: "Toronto Retail Shop",
      address: "111 Queens Quay W, Toronto, ON M5J 2T5, Canada",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=111+Queens+Quay+W+Toronto",
      location: "43.6400,-79.3800",
      tel: "+1 647-343-1011",
      available: HOURS,
    },
    {
      label: "Head Branch",
      value: "Head Branch",
      address: "604-4576 Yonge St, North York, ON M2N 6N4, Canada",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=4576+Yonge+St+North+York",
      available: HOURS,
    },
  ],
}

/** The app's saved-account picker; the guest API sends it with no options (clearGuestBankAccounts). */
const BANK_ACCOUNT_FIELD: InstructionField = { name: "BankAccount", label: "Bank Account", type: "select", order: 1, isRequired: true, options: [] }

function card(
  Id: number,
  CurrencyType: Instruction["CurrencyType"],
  PaymentMethod: Instruction["PaymentMethod"],
  Title: string,
  Description: string,
  Currency: string,
  opts: { IsActive?: boolean; IconType?: string; Fields?: InstructionField[]; TransactionType?: Instruction["TransactionType"]; FEE?: number } = {},
): Instruction {
  return {
    Id,
    CurrencyType,
    TransactionType: opts.TransactionType ?? (CurrencyType === "LocalCurrency" ? "Send" : "PickupDropOff"),
    PaymentMethod,
    Title,
    Description,
    IconType: opts.IconType ?? "",
    Currency,
    IsActive: opts.IsActive ?? true,
    Details: null,
    Fields: opts.Fields ?? null,
    ProviderId: null,
    Expiry: "2d",
    ExpiryExplanation: "Pay within 2 days.",
    ...(opts.FEE != null ? { FEE: opts.FEE } : {}),
  }
}

type Stored = {
  create: CreateResponse
  submit?: SubmitRequest
  status: DetailsResponse["ConversionDetails"]["TransferStatus"]
  paidAt?: string | null
  receipts?: string[]
  cancelReason?: string
  cancelledAt?: string
}
const KEY = "rlbn-demo"
const all = (): Record<string, Stored> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Stored>
  } catch {
    return {}
  }
}
const save = (ref: string, s: Stored) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...all(), [ref]: s }))
  } catch {
    /* private mode */
  }
}
const byId = (id: number) => Object.values(all()).find((s) => s.create.Id === id)
const round2 = (n: number) => Math.round(n * 100) / 100
const wait = () => new Promise((r) => setTimeout(r, 400))

export async function demo(route: Route, b: Record<string, unknown>): Promise<unknown> {
  await wait()

  if (route === "pairs") return pairs()

  // try an address containing "taken" to see the existing-account prompt
  if (route === "email-exists") return { exists: /taken|exists/i.test(String(b.email)) }
  if (route === "bank-name") {
    // A few real institution numbers so Demo mode shows the auto-fill and the read-only Bank Name;
    // 815 shows a credit-union group (Bank Name stays open). The full list is on the back-end.
    const known: Record<string, { name: string; kind: "bank" | "creditUnionCentral" }> = {
      "001": { name: "Bank of Montreal (BMO)", kind: "bank" },
      "002": { name: "The Bank of Nova Scotia (Scotiabank)", kind: "bank" },
      "003": { name: "Royal Bank of Canada (RBC)", kind: "bank" },
      "004": { name: "The Toronto-Dominion Bank (TD Canada Trust)", kind: "bank" },
      "006": { name: "National Bank of Canada", kind: "bank" },
      "010": { name: "Canadian Imperial Bank of Commerce (CIBC)", kind: "bank" },
      "815": { name: "Fédération des caisses Desjardins du Québec", kind: "creditUnionCentral" },
    }
    const inst = String(b.institutionNumber ?? "")
    const hit = known[inst] ?? null
    return {
      Found: !!hit,
      InstitutionNumber: /^\d{3}$/.test(inst) ? inst : null,
      TransitNumber: /^\d{5}$/.test(String(b.transitNumber ?? "")) ? String(b.transitNumber) : null,
      BankName: hit?.name ?? null,
      Kind: hit?.kind ?? null,
      IsExact: hit?.kind === "bank",
    }
  }

  if (route === "book") return book(String(b.from), String(b.to), Number(b.foreignAmount))

  if (route === "submit") {
    const req = b as unknown as SubmitRequest
    const s = byId(Number(req.BankNoteRequestId))
    if (!s?.create.RequestId) throw new ApiError("rejected", "Banknote request not found.", 404)
    if (s.create.ExpireDateTime && Date.parse(s.create.ExpireDateTime) < Date.now()) {
      throw new ApiError("rejected", "This booking has expired. Please start again.", 400)
    }
    const picked = s.create.alignment?.find((a) => a.key === req.AlignmentKey)
    if (picked) {
      s.create.FromAmount = picked.fromAmount
      s.create.ToAmount = picked.toAmount
    }
    const expires = new Date(Date.now() + 2 * 86_400_000).toISOString()
    s.create.ExpireDateTime = expires
    save(s.create.RequestId, { ...s, submit: req, status: "PendingClient" })
    return {
      Id: s.create.Id,
      Status: "PendingClient",
      ExpireDateTime: expires,
      title: "Bank Notes order submitted successfully.",
      subtitle: "Please proceed with payment instructions",
      message: "Bank Notes order submitted successfully.",
    }
  }

  const s = all()[String(b.requestId)]
  if (!s?.submit) throw new ApiError("rejected", "We could not find this booking.", 404)
  const ref = String(b.requestId)

  // After submitting: the same rules as the back-end's BanknoteService
  if (route === "mark-paid") {
    const paidAt = s.paidAt ?? new Date().toISOString()
    save(ref, { ...s, paidAt })
    return { userMarkedPaid: paidAt, message: "Banknote transfer marked as paid successfully." }
  }
  if (route === "clear-paid") {
    save(ref, { ...s, paidAt: null })
    return { message: "Marked-as-paid cleared." }
  }
  if (route === "cancel") {
    if (s.status === "Canceled") throw new ApiError("rejected", "Banknote transfer was already canceled.", 400)
    if (s.status !== "PendingClient" || s.paidAt) throw new ApiError("rejected", "This banknote transfer cannot be canceled.", 400)
    save(ref, { ...s, status: "Canceled", cancelReason: String(b.reason ?? ""), cancelledAt: new Date().toISOString() })
    return { message: "Banknote transfer canceled successfully." }
  }
  if (route === "receipts") {
    const names = ((b.files as File[] | undefined) ?? []).map(
      (f) => `Remitland/Users/guest-banknote/APP/BankNotes/${ref}/${f?.name ?? "receipt.pdf"}`,
    )
    const receipts = [...(s.receipts ?? []), ...names]
    save(ref, { ...s, receipts })
    return { receipt: receipts.join(","), message: "Receipt uploaded." }
  }
  return route === "tracking" ? tracking(s) : details(s)
}

function book(from: string, to: string, foreign: number): CreateResponse {
  const fromRef = from === "CAD"
  const cur = fromRef ? to : from
  const p = PAIRS.find(([c]) => c === cur)
  if (!p) throw new ApiError("route", "This currency is not available for online booking right now.", 422)
  const rate = fromRef ? p[1] : p[2]
  const cad = (n: number) => round2(fromRef ? n / rate : n * rate)
  const up = Math.ceil(foreign)
  const down = Math.max(1, Math.floor(foreign))
  const opt = (n: number) => ({
    fromCurrency: from,
    toCurrency: to,
    fromAmount: fromRef ? cad(n) : n,
    toAmount: fromRef ? n : cad(n),
    key: `${fromRef ? cad(n) : n}_${from}_${fromRef ? n : cad(n)}_${to}`,
    rate,
    round: 1,
  })
  const ref = String(Math.floor(10_000_000 + Math.random() * 89_999_999))
  const cadValue = cad(foreign)
  const compliance = cadValue >= COMPLIANCE_CAD
  const create: CreateResponse = {
    Id: Math.floor(Math.random() * 1_000_000),
    RequestId: ref,
    Status: "Booked",
    ExpireDateTime: new Date(Date.now() + 30 * 60_000).toISOString(),
    FromAmount: fromRef ? cadValue : foreign,
    FromCurrency: from,
    ToAmount: fromRef ? foreign : cadValue,
    ToCurrency: to,
    Rate: rate,
    Credit: null,
    Debit: null,
    LocalInstructions: fromRef ? [
      card(1, "LocalCurrency", "WIRE", "Domestic Wire Transfer", "Payment instructions will be shared after the booking creation. It usually takes 0-1 business days to arrive", "CAD", { IconType: "bank" }),
      card(2, "LocalCurrency", "ETRANSFER", "E-Transfer", "An E-transfer request will be sent to your email to complete the payment. It takes <b>0-1 business days</b> to arrive.", "CAD", { IconType: "interac", Fields: [BANK_ACCOUNT_FIELD] }),
      card(3, "LocalCurrency", "CASH_PICKUP", "Cash", "Payable at location selected", "CAD", { IconType: "money", Fields: [PICKUP_FIELD] }),
      card(4, "LocalCurrency", "BILLPAYMENT", "Bill Payment", "Payment instructions will be shared after the payment creation. It usually takes 3-4 business days to arrive", "CAD", { IconType: "receipt" }),
    ] : [
      // Selling foreign notes: how the customer receives CAD (TransactionType Receive)
      card(7, "LocalCurrency", "WIRE", "Local Bank Transfer", "Get the money in your Canadian bank account. It usually takes 0-2 business days to arrive.", "CAD", { IconType: "bank", TransactionType: "Receive", Fields: [BANK_ACCOUNT_FIELD], FEE: 5 }),
      card(8, "LocalCurrency", "CASH_PICKUP", "Cash", "Collect CAD cash at the location selected", "CAD", { IconType: "money", TransactionType: "Receive", Fields: [PICKUP_FIELD] }),
    ],
    ForeignInstructions: !fromRef ? [
      // Selling: the customer brings the foreign cash to a branch
      card(9, "ForeignCurrency", "CASH_PICKUP", "Cash", "Pay the amount in cash at the location selected.", cur, { IconType: "money", Fields: [PICKUP_FIELD] }),
    ] : [
      card(5, "ForeignCurrency", "CASH_PICKUP", "Cash Pickup", "Collect your cash from a nearby branch or agent.", cur, { IconType: "package", Fields: [PICKUP_FIELD] }),
      card(6, "ForeignCurrency", "CASH_DELIVERY", "Home Delivery", "Coming Soon", cur, { IconType: "van", IsActive: false }),
    ],
    PurposeOfTransaction: compliance
      ? [
          { value: "Travel Expenses", label: "Travel Expenses" },
          { value: "Gift", label: "Gift" },
          { value: "Living Expenses", label: "Living Expenses" },
          { value: "Other", label: "Other" },
        ]
      : null,
    SourceOfFund: compliance
      ? [
          { value: "employment_income", label: "Employment income" },
          { value: "savings", label: "Savings" },
          { value: "Other", label: "Other" },
        ]
      : null,
    alignment: up === down ? null : [opt(up), opt(down)],
  }
  save(ref, { create, status: "Booked" })
  return create
}

function details(s: Stored): DetailsResponse {
  const c = s.create
  const sub = s.submit as SubmitRequest
  const name = `${sub.firstName} ${sub.lastName}`
  const party = { FullName: name, PhoneNumber: sub.phoneNumber, Email: sub.email, Address: null }
  const local = c.LocalInstructions.find((i) => i.Id === sub.LocalInstructionId)
  const foreign = c.ForeignInstructions.find((i) => i.Id === sub.ForeignInstructionId)
  const place = PICKUP_FIELD.options?.find((o) => o.value === sub.FieldValues?.find((f) => f.name === "pickupLocation")?.value)
  const fromRef = c.FromCurrency === "CAD"
  const expiry = c.ExpireDateTime ? new Date(c.ExpireDateTime) : null
  const ref = `APL${c.RequestId}`
  const field = (n: string) => sub.FieldValues?.find((f) => f.name.toLowerCase() === n.toLowerCase())?.value ?? null
  const isCash = (m?: string | null) => m === "CASH_PICKUP" || m === "CASH_DELIVERY"
  // Same as getDetails: buying → local pays us, foreign is received; selling → the other way round.
  const paying = fromRef ? local : foreign
  const receiving = fromRef ? foreign : local
  const etransfer = paying?.PaymentMethod === "ETRANSFER"
  const bankName = field("BankName")
  const bankAccount = isCash(paying?.PaymentMethod) && !isCash(receiving?.PaymentMethod) && (bankName || field("AccountNumber"))
    ? [bankName, field("AccountNumber")].filter(Boolean).join(" - ")
    : null
  const expiryNotice = {
    Code: "EXPIRY",
    Type: "Warning" as const,
    Title: "Expiry date",
    Subtitle: expiry ? expiry.toLocaleString("en-CA", { weekday: "long", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : null,
    Description: "This payment is valid until the time shown above. If not completed by then, it will expire and you'll need to create a new request.",
    Icon: null,
    Image: null,
  }
  const notices: DetailsResponse["Notices"] = []
  if (etransfer) {
    const email = field("InteracRequestEmail") ?? sub.email
    notices.push({ Code: "INTERAC_REQUEST_SENT", Type: "Default", Title: `We have sent you an Interac request email to ${email}. Please complete the payment.`, Subtitle: null, Description: null, Icon: null, Image: null })
  }
  if (!isCash(paying?.PaymentMethod)) {
    notices.push({
      Code: "OWN_ACCOUNT_ONLY",
      Type: "Info",
      Title: "This money must come from your account",
      Subtitle: null,
      Description: "Only pay from an account in your name. We reject payments from anyone else, even family or friends. We have sent the payment request to this email.",
      Icon: null,
      Image: etransfer ? "InteracLogo" : null,
    })
  }
  notices.push(expiryNotice)
  // Canceled / Expired: the back-end sends only the cancel or expiry notice (buildBanknoteNotices).
  if (s.status === "Canceled") {
    notices.splice(0, notices.length, {
      Code: "CANCELED_BY_USER",
      Type: "Error",
      Title: "Order canceled by you",
      Subtitle: null,
      Description: `This transfer has been canceled at your request due to "${s.cancelReason ?? ""}". You may submit a new order if needed.`,
      Icon: null,
      Image: null,
    })
  }
  if (s.status === "Expired") {
    const at = expiry ? `${expiry.toLocaleDateString("en-US", { month: "short" })} ${expiry.getDate()} ${expiry.getFullYear()} | ${expiry.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })}` : null
    notices.splice(0, notices.length, {
      Code: "PAYMENT_EXPIRED",
      Type: "Error",
      Title: "Payment time expired",
      Subtitle: at,
      Description: "This transaction has been canceled due to payment time expiry. You may submit a new order if needed.",
      Icon: null,
      Image: null,
    })
  }
  if (!fromRef && !isCash(receiving?.PaymentMethod)) {
    notices.push({ Code: "BANK_CREDIT_DELAY", Type: "Info", Title: "Keep in mind", Subtitle: null, Description: "It can take up to 2 working days for your bank to credit your account.", Icon: "Lightbulb", Image: null })
  }
  const payRows =
    fromRef && (local?.PaymentMethod === "WIRE" || local?.PaymentMethod === "BILLPAYMENT")
      ? [
          ["BeneficiaryName", "Beneficiary Name", "TEST Beneficiary (demo, do not pay)"],
          ["BeneficiaryAddress", "Beneficiary Address", "TEST address"],
          ["SwiftBIC", "Swift BIC", "TESTCAXX"],
          ["BankName", "Bank Name", "TEST Bank"],
          ["BankAddress", "Bank Address", "TEST bank address"],
          ["AccountNumber", "Account Number", "0000000000"],
          ["RoutingCode", "Canadian Routing Code", "CC000000000"],
          ["Reference", "Reference or Memo", ref],
        ].map(([Name, Label, Value]) => ({ Name, Label, Value, Copyable: true, Type: "details" as const }))
      : []
  return {
    ConversionDetails: {
      RequestId: c.RequestId,
      Status: "Pending",
      TransferStatus: s.status,
      FromAmount: c.FromAmount,
      FromCurrency: c.FromCurrency,
      ToAmount: c.ToAmount,
      ToCurrency: c.ToCurrency,
      Rate: c.Rate,
      CalculatedRate: fromRef ? `CAD 1 = ${c.ToCurrency} ${c.Rate}` : `${c.FromCurrency} 1 = CAD ${c.Rate}`,
      Charge: 0,
      RequestDate: new Date().toISOString(),
      ExpireDateTime: c.ExpireDateTime,
      PayingMethod: paying?.PaymentMethod ?? null,
      PayingMethodLabel: paying?.Title ?? null,
      ReceivingMethod: receiving?.PaymentMethod ?? null,
      ReceivingMethodLabel: receiving?.Title ?? null,
      IsCancelable: s.status === "PendingClient" && !s.paidAt,
      UserMarkedPaid: s.paidAt ?? null,
      HasHandoverReceipt: s.status === "Completed",
      PurposeOfTransaction: sub.PurposeOfTransaction ?? null,
      SourceOfFund: sub.SourceOfFund ?? null,
    },
    ReceiverDetails: {
      ...party,
      SenderType: "MYSELF",
      SenderDetails: party,
      AdditionalRequest: null,
      PickupTimingInstruction: isCash(receiving?.PaymentMethod) && fromRef ? "Drop by the branch 2 business days after your payment arrives." : null,
      BankAccount: bankAccount || null,
      BankAccountCountry: bankAccount ? field("Country") : null,
    },
    PaymentInstructions: payRows,
    LocationDetails: place
      ? {
          Kind: "PICKUP",
          Label: place.label,
          Value: place.value,
          Address: place.address ?? null,
          BranchContact: "+1 647-343-1011",
          HoursAndMapUrl: place.googleMapsUrl ?? null,
          Location: null,
          PictureUrl: null,
          HoursNote: null,
          Available: place.available ?? [],
        }
      : null,
    Notices: notices,
    Receipts: s.receipts ?? [],
  }
}

/** Same recipes as the back-end's banknote-tracking.builder (flow from which side pays / gets cash). */
function tracking(s: Stored): TrackingResponse {
  const c = s.create
  const sub = s.submit as SubmitRequest
  const fromRef = c.FromCurrency === "CAD"
  const local = c.LocalInstructions.find((i) => i.Id === sub.LocalInstructionId)
  const foreign = c.ForeignInstructions.find((i) => i.Id === sub.ForeignInstructionId)
  const paying = fromRef ? local : foreign
  const receiving = fromRef ? foreign : local
  const cash = (m?: string | null) => m === "CASH_PICKUP" || m === "CASH_DELIVERY"
  const where = sub.FieldValues?.find((f) => f.name === "pickupLocation")?.value ?? "the branch"
  const map = PICKUP_FIELD.options?.find((o) => o.value === where)?.googleMapsUrl
  const action = map ? { label: "Hours & Map", url: map } : null
  const now = new Date().toISOString()
  const done = (key: string, label: string, description: string) => ({ key, label, description, state: "completed" as const, startedAt: now, completedAt: now, timestamp: now, action: null })
  const pend = (key: string, label: string, act: TrackingResponse["steps"][number]["action"] = null) => ({ key, label, description: null, state: "pending" as const, startedAt: null, completedAt: null, timestamp: null, action: act })
  const payCash = cash(paying?.PaymentMethod)
  const getCash = cash(receiving?.PaymentMethod)
  const flow: TrackingResponse["flow"] = payCash ? (getCash ? "CASH_TO_CASH" : "CASH_TO_OTHER") : "OTHER_TO_CASH"
  const first = done("ORDER_BOOKED", "Order Submitted", "You successfully submitted a Bank Notes order.")
  const steps: TrackingResponse["steps"] =
    flow === "OTHER_TO_CASH"
      ? [
          first,
          { key: "BOOKING_FUNDING", label: "Funding In Progress", description: "We are waiting to receive your funds.", state: "current" as const, startedAt: now, completedAt: null, timestamp: now, action: null },
          pend("BANK_NOTES_PREPARATION", "Bank Notes Preparation"),
          pend("PICKUP", `Pickup • at ${where}`),
        ]
      : [
          first,
          { key: "AWAITING_DROP_OFF", label: `Awaiting Payment • at ${where}`, description: "We are waiting for you to come to the branch and pay your cash", state: "current" as const, startedAt: now, completedAt: null, timestamp: now, action },
          ...(flow === "CASH_TO_CASH"
            ? [pend("BANK_NOTES_PREPARATION", "Bank Notes Preparation"), pend("PICKUP", `Pickup • at ${where}`)]
            : [pend("TRANSFER_VERIFICATION", "Transfer Verification"), pend("PAYOUT_PROCESS", "Payout Process")]),
        ]
  // Completed (buying notes, cash pickup): every step done (the timeline hides Hours & Map once picked up).
  if (s.status === "Completed" && flow === "OTHER_TO_CASH") {
    steps.splice(
      0,
      steps.length,
      first,
      done("BOOKING_FUNDING", "Funded", "We have successfully received your funds."),
      done("BANK_NOTES_PREPARATION", "Bank Notes Ready For Pickup", "Your cash is ready for pickup now."),
      { ...done("PICKUP", `Cash Paid • at ${where}`, "You picked up your cash."), action },
    )
  }
  // Canceled / Expired: the real API keeps the funding step "current" (audit events) and appends TRANSFER_CANCELLED.
  if (s.status === "Canceled" || s.status === "Expired") {
    const at = s.status === "Expired" ? (c.ExpireDateTime ?? now) : (s.cancelledAt ?? now)
    steps.splice(2)
    steps.push({
      key: "TRANSFER_CANCELLED",
      label: "Order Canceled",
      description: "This order has been canceled. Please do not proceed with the payment.",
      state: "cancelled",
      startedAt: at,
      completedAt: at,
      timestamp: at,
      action: null,
    })
  }
  return {
    requestId: c.RequestId ?? "",
    status: s.status,
    flow,
    fromCurrency: c.FromCurrency,
    toCurrency: c.ToCurrency,
    reference: null,
    paymentMethod: paying?.Title ?? null,
    expireDateTime: c.ExpireDateTime,
    userMarkedPaid: null,
    steps,
  }
}

/** Demo mode: a one-page placeholder PDF in place of the API's document. */
export async function demoFile(requestId: string, kind: string): Promise<Blob> {
  await wait()
  if (!all()[requestId]?.submit) throw new ApiError("rejected", "We could not find this booking.", 404)
  const text = `RemitLand demo - ${kind} - ${requestId}`.replace(/[()\\]/g, "")
  const stream = `BT /F1 18 Tf 60 760 Td (${text}) Tj ET`
  const pdf = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "trailer << /Root 1 0 R >>",
    "%%EOF",
  ].join("\n")
  return new Blob([pdf], { type: "application/pdf" })
}
