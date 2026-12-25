// Shapes of the guest banknote API, from back-end/src/banknote/models (contracts of PRs #1524 and #1525).
// Keep in step with the back-end: these are the raw API objects, the plugin's PHP routes pass them through.

export type PaymentMethod = "CASH_DELIVERY" | "CASH_PICKUP" | "BILLPAYMENT" | "ETRANSFER" | "EFT" | "WIRE"

export type RequestStatus =
  | "PendingClient"
  | "Pending"
  | "Booked"
  | "Approved"
  | "Completed"
  | "Canceled"
  | "Expired"
  | "Collection"
  | "Verification"
  | "WaitingSignature"

// ── getExchangePairs ──────────────────────────────────────────────────────────────────────────────────────────────
export type PairLeg = {
  Id: number
  BaseMinAmount: number | null
  BaseMaxAmount: number | null
  IsActive: boolean
  Type: "BUY" | "SELL"
  ExchangeRate: string
  ExchangeRateCalculated: string
  BaseCurrency: string
  QuoteCurrency: string
  BaseLabel: string
  QuoteLabel: string
}

/** Conversion is "REF/FOREIGN", e.g. "CAD/USD". Sell = customer gives REF; Buy = customer gives FOREIGN. */
export type ExchangePair = {
  Conversion: string
  Sell?: PairLeg
  Buy?: PairLeg
  Favorite?: boolean
  Tags?: string
}

// ── create ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Field option. Pickup locations add address, map link, hours (live from the back-end). */
export type FieldOption = {
  label: string
  value: string
  address?: string
  location?: string // "lat,lng"
  googleMapsUrl?: string
  pictureUrl?: string
  tel?: string
  available?: Array<Record<string, string>> // [{ monday: "10:00 - 18:00" }, …]
  hoursNote?: string
}

export type InstructionField = {
  id?: number
  name: string
  label?: string
  type?: string
  order?: number
  required?: boolean
  isRequired?: boolean
  validation?: string
  validationMessage?: string
  options?: FieldOption[]
}

export type Instruction = {
  Id: number
  CurrencyType: "LocalCurrency" | "ForeignCurrency"
  TransactionType: "Send" | "PickupDropOff" | "Delivery" | "Receive"
  PaymentMethod: PaymentMethod | null
  Title: string | null
  Description: string | null
  IconType: string
  Currency: string
  IsActive: boolean
  Details: unknown
  Fields: unknown
  ProviderId: number | null
  Expiry: string | null
  ExpiryExplanation: string | null
  /** Payout fee in Currency (CAD). On local, non-cash instructions when the customer receives CAD (banknote/public/create). */
  FEE?: number | null
  /** Smallest amount this method allows, in its own Currency (RL_Banknote_Limitation). Missing / null = no minimum. */
  Min?: number | null
  /** Largest amount this method allows, in its own Currency (RL_Banknote_Limitation). Missing / null = no maximum. */
  Max?: number | null
}

export type AlignmentOption = {
  fromCurrency: string
  toCurrency: string
  fromAmount: number
  toAmount: number
  key: string
  rate: number
  round: number | null
}

export type Option = { label: string; value: string }

export type CreateResponse = {
  Id: number
  RequestId: string | null
  Status: RequestStatus
  ExpireDateTime: string | null
  FromAmount: number
  FromCurrency: string
  ToAmount: number
  ToCurrency: string
  Rate: number
  Credit: string | null
  Debit: string | null
  LocalInstructions: Instruction[]
  ForeignInstructions: Instruction[]
  PurposeOfTransaction: Option[] | null
  SourceOfFund: Option[] | null
  /** [round up, round down]; null when the amount is already on a whole-note step */
  alignment: AlignmentOption[] | null
}

// ── submit ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type SubmitRequest = {
  BankNoteRequestId: number
  LocalInstructionId: number
  ForeignInstructionId: number
  AlignmentKey?: string
  FieldValues?: Array<{ name: string; value: string }>
  PurposeOfTransaction?: string
  SourceOfFund?: string
  RefrenceNote?: string // sic: the API's spelling
  firstName: string
  lastName: string
  phoneNumber: string
  email: string
}

export type SubmitResponse = {
  Id: number
  Status: RequestStatus
  ExpireDateTime: string | null
  title: string
  subtitle: string | null
  message: string
}

// ── getDetails ────────────────────────────────────────────────────────────────────────────────────────────────────
export type PartyDetails = {
  FullName: string | null
  PhoneNumber: string | null
  Email: string | null
  Address: string | null
}

export type DetailsResponse = {
  ConversionDetails: {
    RequestId: string | null
    Status: "Pending" | "Success" | "Refunded" | "Cancelled"
    TransferStatus: RequestStatus
    FromAmount: number
    FromCurrency: string
    ToAmount: number
    ToCurrency: string
    Rate: number
    CalculatedRate: string
    Charge: number
    /** What the customer actually gets: ToAmount minus the fee when it comes off the payout. */
    ReceiveAmount?: number | null
    RequestDate: string
    ExpireDateTime: string | null
    PayingMethod: PaymentMethod | null
    PayingMethodLabel: string | null
    ReceivingMethod: PaymentMethod | null
    ReceivingMethodLabel: string | null
    IsCancelable: boolean
    UserMarkedPaid: string | null
    HasHandoverReceipt: boolean
    PurposeOfTransaction: string | null
    SourceOfFund: string | null
  }
  ReceiverDetails: PartyDetails & {
    SenderType: "MYSELF" | "SOMEONE_ELSE"
    SenderDetails: PartyDetails
    AdditionalRequest: string | null
    PickupTimingInstruction: string | null
    BankAccount: string | null
    BankAccountCountry: string | null
  }
  PaymentInstructions: Array<{ Name: string; Label: string; Value: string; Copyable: boolean; Type: "details" | "fields" }>
  LocationDetails: {
    Kind: string
    Label: string | null
    Value: string | null
    Address: string | null
    BranchContact: string | null
    HoursAndMapUrl: string | null
    Location: string | null
    PictureUrl: string | null
    HoursNote: string | null
    Available: Array<Record<string, string>>
  } | null
  Notices: Array<{
    Code: string
    Type: "Default" | "Info" | "Warning" | "Error"
    Title: string
    Subtitle: string | null
    Description: string | null
    Icon: string | null
    Image: string | null
  }>
  Receipts: string[]
}

export type EmailExistsResponse = { exists: boolean }

// ── lookupBankName (POST banknote/public/lookupBankName, no login) ──
export type BankNameLookupResponse = {
  Found: boolean
  InstitutionNumber: string | null
  TransitNumber: string | null
  BankName: string | null
  Kind: "bank" | "trust" | "creditUnion" | "creditUnionCentral" | "government" | "other" | null
  /** Found && IsExact: fill Bank Name and make it read-only. false (unknown number or a credit-union group): leave it open. */
  IsExact: boolean
}

// ── publicTracking (GET banknote/publicTracking, no login) ────────────────────────────────────────────────────────
export type TrackingStep = {
  key: string // ORDER_BOOKED, BOOKING_FUNDING, AWAITING_DROP_OFF, TRANSFER_VERIFICATION, PAYOUT_PROCESS, BANK_NOTES_PREPARATION, PICKUP…
  label: string
  labelShort?: string
  description: string | null
  state: "completed" | "current" | "pending" | "cancelled"
  startedAt: string | null
  completedAt: string | null
  timestamp: string | null
  action?: { label: string; url: string } | null
}

export type TrackingResponse = {
  requestId: string
  status: RequestStatus
  flow: "CASH_TO_OTHER" | "CASH_TO_CASH" | "OTHER_TO_CASH"
  fromCurrency: string
  toCurrency: string
  reference?: string | null
  paymentMethod?: string | null
  expireDateTime?: string | null
  userMarkedPaid?: string | null
  steps: TrackingStep[]
}
