// "Review & Submit", then "Submit Booking?" → API submit → the order page.
import { Banknote, ChevronLeft, Mail } from "lucide-react"
import { useRef, useState } from "react"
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
  isPickupField,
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
import { Alert, Btn, HoursMapLink, MethodIcon, Modal, Notice, TextInput, TimerPill } from "../ui"

type Props = {
  booking: CreateResponse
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
}

export function Review(p: Props) {
  const { booking: b, customer: c, choices: ch } = p
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [seen, setSeen] = useState<Set<string>>(() => new Set())
  const honeypot = useRef<HTMLInputElement>(null)

  const local = findInstruction(b.LocalInstructions, ch.payingId)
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

        <section className="bn-card">
          <h3>Transaction details</h3>
          <div className="bn-kv bn-kv-lg">
            <span>You pay</span>
            <span className="bn-kv-right">
              <span className="bn-row">
                <MethodChip instruction={payWith} />
                <b>
                  {b.FromCurrency} {money(pay)}
                </b>
              </span>
              {alignmentChoices(b) && (
                <button type="button" className="bn-link" onClick={p.onAdjust}>
                  Adjust the amount again
                </button>
              )}
            </span>
          </div>
          <div className="bn-kv">
            <span>Exchange rate</span>
            <span>{rateText(b.FromCurrency, b.ToCurrency, b.Rate)}</span>
          </div>
          <div className="bn-kv">
            <span>Fee</span>
            <span>0.00</span>
          </div>
          <div className="bn-kv bn-kv-lg bn-kv-top">
            <span>You get</span>
            <span className="bn-kv-right bn-row">
              <MethodChip instruction={getWith} named={!buying} />
              <b>
                {b.ToCurrency} {money(get)}
              </b>
            </span>
          </div>
        </section>

        {local && (
          <section className="bn-card">
            <h3>{buying ? "Paying method" : "Receiving method"}</h3>
            <div className="bn-method is-selected is-static">
              <span className="bn-method-ico">
                <MethodIcon instruction={local} />
              </span>
              <span className="bn-method-text">
                <b>{local.Title}</b>
                <small>
                  <RichText text={local.Description} />
                </small>
              </span>
              <Btn variant="soft" size="sm" className="bn-change" onClick={p.onChangePaying}>
                Change
              </Btn>
            </div>

            {account === "interac" && (
              <>
                <TextInput
                  name={INTERAC_EMAIL}
                  label={buying ? "Interac Request Email" : "Interac Email"}
                  required
                  type="email"
                  autoComplete="email"
                  maxLength={100}
                  icon={<Mail size={18} />}
                  value={guestValue(INTERAC_EMAIL, ch, c)}
                  onChange={(v) => setField(INTERAC_EMAIL, v)}
                  error={showErr(INTERAC_EMAIL)}
                />
                {buying && (
                  <Notice image="InteracLogo" title="This money must come from your account">
                    Only pay from an account in your name. We reject payments from anyone else, even family or friends. We
                    will send the payment request to this email.
                  </Notice>
                )}
              </>
            )}

            {account === "bank" && (
              <>
                <div className="bn-grid-2">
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
                    />
                  ))}
                </div>
                <Notice icon="Info">
                  We make the payment only to a bank account under your name. Payments to anyone else's account, even
                  family or friends, will be rejected.
                </Notice>
              </>
            )}
          </section>
        )}

        <section className="bn-card">
          <h3>Receiver details</h3>
          <div className="bn-kv">
            <span>Receiver's name</span>
            <span>
              {c.firstName} {c.lastName}
            </span>
          </div>
          <div className="bn-kv">
            <span>Phone number</span>
            <span>{phoneLabel(c.phoneNumber, customerCountry(c))}</span>
          </div>
          <div className="bn-kv">
            <span>Email address</span>
            <span className="bn-break">{c.email}</span>
          </div>
        </section>

        {(pickup || foreign) && (
          <section className="bn-card">
            <h3>{pickup ? "Selected location" : "Receiving method"}</h3>
            <div className="bn-place">
              <span>
                <b>{pickup ? pickup.label : foreign?.Title}</b>
                {pickup?.address && (
                  <small>
                    {pickup.address}
                    {" • "}
                    <HoursMapLink place={placeFromOption(pickup)} />
                  </small>
                )}
              </span>
              <Btn variant="soft" size="sm" className="bn-change" onClick={p.onChangeDetails}>
                Change
              </Btn>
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
        <Banknote size={14} /> Cash
      </span>
    )
  if (!named || !i) return null
  return (
    <span className="bn-cash">
      <MethodIcon instruction={i} size={14} /> {i.Title ?? i.PaymentMethod}
    </span>
  )
}
