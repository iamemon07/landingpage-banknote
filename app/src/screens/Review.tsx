// "Review & Submit", then "Submit Booking?" → API submit → the order page.
import { MoneyWavy as PiMoneyWavy } from "@phosphor-icons/react"
import { ChevronLeft } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { api, ApiError } from "../api/client"
import type { CreateResponse, Instruction } from "../api/types"
import {
  alignmentChoices,
  BANK_FIXED,
  BANK_INPUTS,
  buildSubmit,
  guestAccountErrors,
  guestAccountKind,
  guestValue,
  INTERAC_EMAIL,
  isBuying,
  chosenAmounts,
  findInstruction,
  iconKey,
  isPickupField,
  instructionFee,
  instructionFields,
  money,
  customerCountry,
  pickupOptions,
  rateText,
  type Choices,
  type Customer,
} from "../lib/booking"
import { phoneLabel } from "../lib/phone"
import { placeFromOption } from "../lib/places"
import { RichText } from "../lib/text"
import { Alert, Btn, HoursMapLink, InteracLogo, MethodIcon, Modal, Notice, TextInput, TimerPill } from "../ui"

type Props = {
  booking: CreateResponse
  rate?: string // the pair leg's ExchangeRateCalculated as sent
  customer: Customer
  choices: Choices
  startedAt: number
  onChoices: (c: Choices) => void
  onAdjust: () => void
  onChangePaying: () => void
  onChangeDetails: () => void
  onBack: () => void
  onCancel: () => void
  onExpired: () => void
  onSubmitted: (requestId: string) => void
  /** true while the booking is being submitted (leaving isn't questioned then, as in the app) */
  onBusy?: (busy: boolean) => void
}

export function Review(p: Props) {
  const { booking: b, customer: c, choices: ch } = p
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const onBusy = p.onBusy
  useEffect(() => onBusy?.(busy), [busy, onBusy])
  const [err, setErr] = useState("")
  const [seen, setSeen] = useState<Set<string>>(() => new Set())
  const honeypot = useRef<HTMLInputElement>(null)

  const local = findInstruction(b.LocalInstructions, ch.payingId)
  const fee = instructionFee(local)
  const foreign = findInstruction(b.ForeignInstructions, ch.receivingId)
  const { pay, get } = chosenAmounts(b, ch.alignmentKey)
  const pickupField = instructionFields(foreign).find(isPickupField)
  const pickup = pickupField ? pickupOptions(foreign).find((o) => o.value === ch.fieldValues[pickupField.name]) : null
  const buying = isBuying(b)
  // Buying: the customer pays us with a local method and gets foreign cash. Selling: pays in foreign cash, gets CAD.
  const payWith = buying ? local : foreign
  const getWith = buying ? foreign : local
  const account = guestAccountKind(b, ch.payingId)
  const accountErrs = guestAccountErrors(b, c, ch)
  const showErr = (k: string) => (seen.has(k) ? accountErrs[k] ?? "" : "")
  const accountReady = Object.keys(accountErrs).length === 0
  const setField = (name: string, v: string) => p.onChoices({ ...ch, fieldValues: { ...ch.fieldValues, [name]: v } })

  // Bank Name comes from the 3-digit Institution Number (back-end lookupBankName).
  // Found && IsExact → the platform fills the name and Bank Name is read-only.
  // Unknown number, credit-union group (8xx), invalid number or failed lookup → Bank Name is open for the
  // guest; a name the platform filled earlier is cleared, a typed one is kept. The back-end submit enforces it too.
  const latest = useRef({ ch, onChoices: p.onChoices })
  latest.current = { ch, onChoices: p.onChoices }
  const autoBankName = useRef("")
  const [bankNameLocked, setBankNameLocked] = useState(false)
  const institution = ch.fieldValues.InstitutionNumber ?? ""
  useEffect(() => {
    /** Open Bank Name again and take back a name the platform filled. */
    const release = () => {
      setBankNameLocked(false)
      const filled = autoBankName.current
      autoBankName.current = ""
      if (!filled) return
      const { ch: now, onChoices } = latest.current
      if ((now.fieldValues.BankName ?? "").trim() === filled) {
        onChoices({ ...now, fieldValues: { ...now.fieldValues, BankName: "" } })
      }
    }
    if (account !== "bank" || !/^\d{3}$/.test(institution)) {
      release()
      return
    }
    let live = true
    api
      .bankName(institution, latest.current.ch.fieldValues.TransitNumber ?? "")
      .then((r) => {
        if (!live) return
        if (!r.Found || !r.IsExact || !r.BankName) {
          release()
          return
        }
        const { ch: now, onChoices } = latest.current
        autoBankName.current = r.BankName
        setBankNameLocked(true)
        if ((now.fieldValues.BankName ?? "").trim() !== r.BankName) {
          onChoices({ ...now, fieldValues: { ...now.fieldValues, BankName: r.BankName } })
        }
      })
      .catch(() => {
        if (live) release() // lookup is a convenience: on failure the guest types the name
      })
    return () => {
      live = false
    }
  }, [account, institution])

  function askSubmit() {
    setErr("")
    setConfirm(true)
  }

  async function submit() {
    const body = buildSubmit(b, c, ch)
    if ("error" in body) {
      setConfirm(false)
      setErr(body.error)
      return
    }
    setBusy(true)
    setErr("")
    try {
      await api.submit(body, { website: honeypot.current?.value ?? "", elapsed: Date.now() - p.startedAt })
      p.onSubmitted(b.RequestId ?? "")
    } catch (e) {
      setConfirm(false)
      setBusy(false)
      setErr((e as ApiError).message)
    }
  }


  // The Interac email field, shown in Receiver details.
  const interacEmail = (
    <TextInput
      name={INTERAC_EMAIL}
      label={buying ? "Interac Request Email" : "Interac Email"}
      required
      type="email"
      autoComplete="off"
      maxLength={100}
      icon={<InteracLogo className="bn-ico-interac" />}
      value={guestValue(INTERAC_EMAIL, ch, c)}
      onChange={(v) => setField(INTERAC_EMAIL, v)}
      error={showErr(INTERAC_EMAIL)}
    />
  )

  return (
    <div className="bn-review-page">
      <div className="bn-head">
        <h1>Book foreign bank notes</h1>
        <TimerPill until={b.ExpireDateTime} onEnd={p.onExpired} />
      </div>

      <div className="bn-review" onBlur={(e) => {
        const name = (e.target as HTMLInputElement).name
        if (name && !seen.has(name)) setSeen(new Set(seen).add(name))
      }}>
        <h2 className="bn-review-title">Review &amp; Submit</h2>
        <p className="bn-review-sub">You are {buying ? "buying" : "selling"} foreign bank notes</p>

        <section className="bn-rv-card">
          <h3 className="bn-rv-title">Transaction details</h3>
          <div className="bn-rv-amount bn-rv-pay">
            <span className="bn-rv-big">You pay</span>
            <span className="bn-rv-right">
              <span className="bn-rv-amt">
                <MethodChip instruction={payWith} />
                <b>{b.FromCurrency} {money(pay)}</b>
              </span>
              {alignmentChoices(b) && (
                <button type="button" className="bn-rv-adjust" onClick={p.onAdjust}>
                  Adjust the amount again
                </button>
              )}
            </span>
          </div>
          <Row label="Exchange rate" compact bordered={false}>
            {rateText(b.FromCurrency, b.ToCurrency, p.rate, b.Rate)}
          </Row>
          <Row label="Fee" compact>
            {fee == null ? "0" : `${local?.Currency || b.ToCurrency} ${money(fee)}`}
          </Row>
          <div className="bn-rv-amount bn-rv-get">
            <span className="bn-rv-big">You get</span>
            <span className="bn-rv-amt">
              <MethodChip instruction={getWith} named={!buying} />
              <b>{b.ToCurrency} {money(get)}</b>
            </span>
          </div>
        </section>

        {local && (
          <section className="bn-rv-card">
            <h3 className="bn-rv-title">{buying ? "Paying method" : "Receiving method"}</h3>
            <div className="bn-rv-body">
              <div className="bn-rv-paybox">
                <span className="bn-rv-paymain">
                  {/* The Interac logo is its own rounded tile (as the design), other methods an icon in a circle. */}
                  <span className={iconKey(local) === "interac" ? "bn-rv-paylogo" : "bn-rv-payico"}>
                    <MethodIcon instruction={local} />
                  </span>
                  <span className="bn-rv-paytext">
                    <b>{local.Title}</b>
                    {local.Description && (
                      <small>
                        <RichText text={local.Description} />
                      </small>
                    )}
                  </span>
                </span>
                <button type="button" className="bn-rv-change bn-rv-change-gold" onClick={p.onChangePaying}>
                  Change
                </button>
              </div>

              {account === "interac" && buying && (
                <Notice icon="WarningCircle" title="This money must come from your account">
                  Only pay from an account in your name. We reject payments from anyone else, even family or friends.
                  We will send the payment request to this email.
                </Notice>
              )}

              {account === "bank" && (
                <Notice icon="Info" title="We make the payment only to a bank account under your name">
                  Make sure the local bank account details belong to you. We will not proceed the payment to anyone
                  else, even family or friends.
                </Notice>
              )}
            </div>
          </section>
        )}

        <section className="bn-rv-card">
          <h3 className="bn-rv-title">Receiver details</h3>
          {/* the account the money goes through (new design): Interac email or the bank account, above the contact rows */}
          {account === "interac" && <div className="bn-rv-body bn-rv-recv-email">{interacEmail}</div>}
          {account === "bank" && (
            <div className="bn-rv-body bn-rv-recv-email">
              <div className="bn-grid-2 bn-rv-grid">
                <TextInput label="First Name" required value={c.firstName} onChange={() => undefined} disabled />
                <TextInput label="Last Name" required value={c.lastName} onChange={() => undefined} disabled />
                <TextInput label="Currency" required value={BANK_FIXED.Currency} onChange={() => undefined} disabled />
                <TextInput label="Country" required value={BANK_FIXED.Country} onChange={() => undefined} disabled />
                {BANK_INPUTS.map((f) => (
                  <TextInput
                    key={f.name}
                    name={f.name}
                    label={f.label}
                    required
                    inputMode={f.digits ? "numeric" : undefined}
                    maxLength={f.max}
                    value={ch.fieldValues[f.name] ?? ""}
                    onChange={(v) => setField(f.name, f.digits ? v.replace(/\D/g, "") : v)}
                    error={showErr(f.name)}
                    // Read-only, not disabled: disabled fades the filled name so it looks empty.
                    readOnly={f.name === "BankName" && bankNameLocked}
                    title={
                      f.name === "BankName" && bankNameLocked
                        ? "Filled in from the Institution Number. Change the Institution Number to change it."
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>
          )}
          <Row label="Receiver's name" emphasize compact bordered={false}>
            {c.firstName} {c.lastName}
          </Row>
          <Row label="Phone number" emphasize compact bordered={false}>
            {phoneLabel(c.phoneNumber, customerCountry(c))}
          </Row>
          <Row label="Email address" emphasize compact bordered={false}>
            <span className="bn-break">{c.email}</span>
          </Row>
        </section>

        {(pickup || foreign) && (
          <section className="bn-rv-card">
            <h3 className="bn-rv-title">{pickup ? "Selected location" : "Receiving method"}</h3>
            <div className="bn-rv-body">
              <div className="bn-rv-locbox">
                <span className="bn-rv-loctext">
                  <b>{pickup ? pickup.label : foreign?.Title}</b>
                  {pickup && (
                    <small>
                      {pickup.address && (
                        <>
                          {pickup.address}
                          <span className="bn-rv-dot">•</span>
                        </>
                      )}
                      <HoursMapLink place={placeFromOption(pickup)} className="bn-rv-maplink" />
                    </small>
                  )}
                </span>
                <button type="button" className="bn-rv-change" onClick={p.onChangeDetails}>
                  Change
                </button>
              </div>
            </div>
          </section>
        )}

        <input ref={honeypot} name="website" tabIndex={-1} autoComplete="off" className="bn-hp" aria-hidden="true" />
        <Alert>{err}</Alert>

        <div className="bn-actions bn-actions-split">
          <Btn variant="outline" onClick={p.onBack}>
            <ChevronLeft size={18} /> Back
          </Btn>
          <Btn variant="yellow" onClick={askSubmit} disabled={!accountReady} title={accountReady ? undefined : "Complete the account details above"}>
            Submit Booking
          </Btn>
        </div>
        <button type="button" className="bn-cancel-link" onClick={p.onCancel}>
          Cancel Process
        </button>
      </div>

      <Modal open={confirm} onClose={() => !busy && setConfirm(false)} label="Submit Booking?" size="sm">
        <h2 className="bn-modal-title bn-modal-title-sm">Submit Booking?</h2>
        <p className="bn-modal-text">
          After submitting, you'll receive payment instructions to complete your booking. Please review your information
          carefully before continuing.
        </p>
        <div className="bn-modal-actions">
          <Btn variant="outline" size="sm" onClick={() => setConfirm(false)} disabled={busy}>
            Cancel
          </Btn>
          <Btn size="sm" onClick={submit} busy={busy}>
            Yes, Submit Booking
          </Btn>
        </div>
      </Modal>
    </div>
  )
}

const isCash = (i: Instruction | null) => i?.PaymentMethod === "CASH_PICKUP" || i?.PaymentMethod === "CASH_DELIVERY"

/** "Cash" chip next to an amount; when selling, the CAD side names its method (e.g. Local Bank Transfer). */
function MethodChip({ instruction: i, named }: { instruction: Instruction | null; named?: boolean }) {
  if (isCash(i))
    return (
      <span className="bn-cash">
        <PiMoneyWavy size={14} weight="fill" aria-hidden /> Cash
      </span>
    )
  if (!named || !i) return null
  return (
    <span className="bn-cash">
      <MethodIcon instruction={i} size={14} fill /> {i.Title ?? i.PaymentMethod}
    </span>
  )
}

/** A label/value row of the review cards (as the app's reviewRow). */
function Row(p: { label: string; children: ReactNode; emphasize?: boolean; bordered?: boolean; compact?: boolean }) {
  return (
    <div className={["bn-rv-row", p.compact && "is-compact", p.bordered !== false && "is-bordered"].filter(Boolean).join(" ")}>
      <span>{p.label}</span>
      <span className={p.emphasize ? "is-strong" : undefined}>{p.children}</span>
    </div>
  )
}
