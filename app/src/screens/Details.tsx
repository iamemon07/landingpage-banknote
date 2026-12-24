// The booking page (Figma "Book foreign bank notes"): receiving method → contact details and location →
// purpose / source of funds (above the threshold) → note → how to pay us → terms. Fields appear as the previous part is chosen, as in the designs.
// Every method, location and extra field comes from the booked request (API create), nothing is hard-coded.
import { Circle as PiCircle, RadioButton as PiRadioButton } from "@phosphor-icons/react"
import { Mail, MapPin, Package, User } from "lucide-react"
import { useEffect, useRef, useState, type FormEvent } from "react"
import { api } from "../api/client"
import type { CreateResponse, Instruction, InstructionField } from "../api/types"
import { RLBN } from "../config"
import {
  alignmentChoices,
  chosenAmounts,
  EMAIL_RE,
  customerCountry,
  findInstruction,
  foreignSide,
  isBuying,
  isSelectable,
  limitAmount,
  limitIssue,
  isNoteField,
  isOther,
  instructionFee,
  isPickupField,
  money,
  pickupOptions,
  soleActive,
  validateFields,
  visibleFields,
  type Choices,
  type Customer,
  iconKey,
} from "../lib/booking"
import { phoneOk } from "../lib/phone"
import { placeFromOption } from "../lib/places"
import { RichText } from "../lib/text"
import { Alert, Btn, Hero, Checkbox, Dropdown, FieldError, HoursMapLink, MethodIcon, Notice, PhoneInput, TextInput, TimerPill, type DropOption } from "../ui"
import { Summary } from "./Summary"

type Props = {
  booking: CreateResponse
  rate?: string
  customer: Customer
  choices: Choices
  agreed: boolean
  onCustomer: (c: Customer) => void
  onChoices: (c: Choices) => void
  onAgreed: (v: boolean) => void
  onCreate: () => void
  onAdjust: () => void
  onCancel: () => void
  onExpired: () => void
  focusPaying?: boolean
}

export function detailsErrors(booking: CreateResponse, c: Customer, ch: Choices): Record<string, string> {
  const foreign = findInstruction(booking.ForeignInstructions, ch.receivingId)
  const local = findInstruction(booking.LocalInstructions, ch.payingId)
  const buying = isBuying(booking)
  const foreignFields = visibleFields(foreign, c)
  return {
    receiving: isSelectable(booking, foreign, ch.alignmentKey) ? "" : buying ? "Choose a receiving method" : "Choose how you'd like to pay",
    firstName: c.firstName.trim() ? "" : "Enter your first name",
    lastName: c.lastName.trim() ? "" : "Enter your last name",
    phoneNumber: phoneOk(c.phoneNumber, customerCountry(c)) ? "" : c.phoneNumber ? "Phone Number is not valid!" : "Phone Number is required!",
    email: EMAIL_RE.test(c.email.trim()) && c.email.trim().length <= 50 ? "" : "Enter a valid email",
    ...validateFields(foreignFields, ch.fieldValues),
    purpose: booking.PurposeOfTransaction && !(isOther(ch.purpose) ? ch.purposeOther.trim() : ch.purpose) ? "Choose a purpose" : "",
    source: booking.SourceOfFund && !(isOther(ch.source) ? ch.sourceOther.trim() : ch.source) ? "Choose a source of funds" : "",
    paying: isSelectable(booking, local, ch.alignmentKey) ? "" : buying ? "Choose how you'd like to pay" : "Choose how you'd like to receive your money",
    ...validateFields(localOnlyFields(local, foreignFields, c), ch.fieldValues),
  }
}

/** A local instruction's fields minus the ones already asked for above (e.g. the same pickup location when selling). */
function localOnlyFields(local: Instruction | null, foreignFields: InstructionField[], c: Customer): InstructionField[] {
  const asked = new Set(foreignFields.map((f) => f.name))
  return visibleFields(local, c).filter((f) => !asked.has(f.name))
}

export function Details(p: Props) {
  const { booking, customer: c, choices: ch } = p
  // Errors show for a field once the guest has left it, so an untouched form isn't all red.
  const [seen, setSeen] = useState<Set<string>>(() => new Set())
  // functional update: browser autofill fills several fields in one go, and each must stay marked
  const markSeen = (name: string | undefined) => {
    if (name) setSeen((s) => (s.has(name) ? s : new Set(s).add(name)))
  }
  const [account, setAccount] = useState<"" | "exists">("")
  // the email last sent to emailExists, so autofill + blur don't ask twice and a late answer for an old email is ignored
  const emailAsked = useRef("")
  const payRef = useRef<HTMLDivElement>(null)

  const foreign = findInstruction(booking.ForeignInstructions, ch.receivingId)
  const local = findInstruction(booking.LocalInstructions, ch.payingId)
  const foreignFields = visibleFields(foreign, c)
  const localFields = localOnlyFields(local, foreignFields, c)
  const buying = isBuying(booking)
  // Selling foreign notes: the only way in is usually cash at a branch, picked for the customer (as in the app).
  const onChoices = p.onChoices
  const { pay, get } = chosenAmounts(booking, ch.alignmentKey)
  // Min / Max of each method, against the foreign amount after the whole-note choice (as the back-end checks at submit)
  const amount = limitAmount(booking, ch.alignmentKey)
  const currency = foreignSide(booking).currency
  const limitOf = (i: Instruction) => (i.IsActive ? limitIssue(i, amount, currency) : null)
  const soleForeign = buying ? null : soleActive(booking.ForeignInstructions, (i) => limitOf(i) == null)

  const errs = detailsErrors(booking, c, ch)
  const show = (k: string) => (seen.has(k) ? errs[k] ?? "" : "")
  // Progressive reveal: contact + location (+ purpose/source above the threshold) once receiving is chosen;
  // paying once those are complete.
  const receivingDone = !errs.receiving
  const contactKeys = ["firstName", "lastName", "phoneNumber", "email", ...foreignFields.map((f) => f.name), "purpose", "source"]
  const contactDone = receivingDone && contactKeys.every((k) => !errs[k])
  const valid = Object.values(errs).every((e) => !e) && p.agreed

  useEffect(() => {
    if (soleForeign != null && ch.receivingId !== soleForeign) onChoices({ ...ch, receivingId: soleForeign })
  }, [soleForeign, ch, onChoices])

  // A method picked before the amount changed (whole-note choice) that no longer fits its Min / Max is unpicked.
  useEffect(() => {
    const dropForeign = foreign != null && !isSelectable(booking, foreign, ch.alignmentKey)
    const dropLocal = local != null && !isSelectable(booking, local, ch.alignmentKey)
    if (dropForeign || dropLocal)
      onChoices({ ...ch, receivingId: dropForeign ? null : ch.receivingId, payingId: dropLocal ? null : ch.payingId })
  }, [booking, foreign, local, ch, onChoices])

  useEffect(() => {
    if (p.focusPaying) payRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
  }, [p.focusPaying])

  const setC = (k: keyof Customer) => (v: string) => p.onCustomer({ ...c, [k]: v })
  const setField = (name: string, v: string) => p.onChoices({ ...ch, fieldValues: { ...ch.fieldValues, [name]: v } })
  const foreignInput = (f: InstructionField) => (
    <InstructionInput key={f.name} field={f} instruction={foreign} value={ch.fieldValues[f.name] ?? ""} onChange={(v) => setField(f.name, v)} error={show(f.name)} />
  )

  async function checkEmail(value: string = c.email) {
    const email = value.trim()
    if (!EMAIL_RE.test(email) || email === emailAsked.current) return
    emailAsked.current = email
    try {
      const { exists } = await api.emailExists(email)
      if (emailAsked.current === email) setAccount(exists ? "exists" : "")
    } catch {
      if (emailAsked.current === email) setAccount("") // a convenience only; never blocks the booking
    }
  }

  // Browser autofill / a picked suggestion fills fields the guest never types in or leaves, so no blur fires:
  // treat such a fill like leaving the field (show its check, look the email up). Typing still waits for blur.
  function onFilled(e: FormEvent<HTMLDivElement>) {
    const el = e.target as HTMLInputElement
    if (!el.name || !("value" in el)) return
    const kind = (e.nativeEvent as InputEvent).inputType
    const filled = document.activeElement !== el || !kind || kind === "insertReplacementText"
    if (!filled) return
    markSeen(el.name)
    if (el.name === "email") void checkEmail(el.value)
  }

  const receivingOptions: DropOption[] = booking.ForeignInstructions.map((i) => {
    const limit = limitOf(i)
    return {
      value: String(i.Id),
      title: i.Title ?? i.PaymentMethod ?? "Receiving method",
      subtitle: !i.IsActive ? "Coming soon" : limit ? `Not available for this amount (${limit})` : <RichText text={i.Description} />,
      icon: <MethodIcon instruction={i} />,
      disabled: !i.IsActive || limit != null,
      badge: i.IsActive ? undefined : "Coming soon",
    }
  })

  return (
    <div className="bn-book">
      <div className="bn-head">
        <div>
          <h1>Book foreign bank notes</h1>
          <p>{buying ? "Book a location and time to collect the cash" : "Book a location and time to drop off the cash"}</p>
        </div>
        <TimerPill until={booking.ExpireDateTime} onEnd={p.onExpired} />
      </div>

      <div className="bn-cols">
        <div className="bn-form" onBlur={(e) => markSeen((e.target as HTMLInputElement).name)} onChange={onFilled}>
          <Summary booking={booking} rate={p.rate} pay={pay} get={get} fee={local} onAdjust={alignmentChoices(booking) ? p.onAdjust : undefined} />

          <h2 className="bn-h2">Details</h2>
          {soleForeign != null ? (
            <Notice icon="Lightbulb">
              You pay the amount in cash at the location selected below. Come to the location to complete the process
              after the booking creation.
            </Notice>
          ) : (
          <Dropdown
            label={buying ? "Receiving method" : "Paying method"}
            required
            icon={<Package size={18} />}
            value={ch.receivingId == null ? "" : String(ch.receivingId)}
            options={receivingOptions}
            error={show("receiving")}
            onChange={(v) => p.onChoices({ ...ch, receivingId: Number(v) })}
          />
          )}

          {receivingDone && (
            <>
              <div className="bn-grid-2">
                <TextInput name="firstName" label="First Name" required icon={<User size={18} />} autoComplete="given-name" maxLength={99} value={c.firstName} onChange={setC("firstName")} error={show("firstName")} />
                <TextInput name="lastName" label="Last Name" required icon={<User size={18} />} autoComplete="family-name" maxLength={99} value={c.lastName} onChange={setC("lastName")} error={show("lastName")} />
                <PhoneInput
                  name="phoneNumber"
                  label="Phone Number"
                  required
                  country={customerCountry(c)}
                  digits={c.phoneNumber}
                  onChange={(phoneCountry, phoneNumber) => p.onCustomer({ ...c, phoneCountry, phoneNumber })}
                  error={show("phoneNumber")}
                />
                <TextInput
                  name="email"
                  label="Email Address"
                  required
                  type="email"
                  autoComplete="email"
                  maxLength={50}
                  icon={<Mail size={18} />}
                  value={c.email}
                  onChange={(v) => {
                    setAccount("")
                    emailAsked.current = ""
                    setC("email")(v)
                  }}
                  onBlur={() => void checkEmail()}
                  error={show("email")}
                />
              </div>
              {account === "exists" && (
                <Alert tone="info">
                  This email already has a RemitLand account. <a href={RLBN.signin}>Log in</a> to book from your account, or
                  continue as a guest.
                </Alert>
              )}
              {foreignFields.filter((f) => !isNoteField(f)).map(foreignInput)}

              {/* Above the threshold (e.g. 10k CAD): asked with the details, above the note and before how to pay. */}
              {booking.PurposeOfTransaction && (
                <ComplianceSelect
                  name="purpose"
                  label="Purpose of transaction"
                  options={booking.PurposeOfTransaction}
                  value={ch.purpose}
                  other={ch.purposeOther}
                  onChange={(purpose, purposeOther) => p.onChoices({ ...ch, purpose, purposeOther })}
                  error={show("purpose")}
                />
              )}
              {booking.SourceOfFund && (
                <ComplianceSelect
                  name="source"
                  label="Source of funds"
                  options={booking.SourceOfFund}
                  value={ch.source}
                  other={ch.sourceOther}
                  onChange={(source, sourceOther) => p.onChoices({ ...ch, source, sourceOther })}
                  error={show("source")}
                />
              )}

              {foreignFields.filter(isNoteField).map(foreignInput)}
            </>
          )}

          {contactDone && (
            <div ref={payRef} className="bn-pay">
              <h2 className="bn-h2">{buying ? "How would you like to pay us?" : "How would you like to receive your money?"}</h2>
              <div className="bn-methods" role="radiogroup" aria-label={buying ? "How would you like to pay us?" : "How would you like to receive your money?"}>
                {booking.LocalInstructions.map((i) => (
                  <MethodCard
                    key={i.Id}
                    instruction={i}
                    limit={limitOf(i)}
                    selected={i.Id === ch.payingId}
                    onSelect={() => p.onChoices({ ...ch, payingId: i.Id })}
                  />
                ))}
              </div>
              <FieldError>{show("paying") && errs.paying}</FieldError>
              {localFields.map((f) => (
                <InstructionInput key={f.name} field={f} instruction={local} value={ch.fieldValues[f.name] ?? ""} onChange={(v) => setField(f.name, v)} error={show(f.name)} />
              ))}
            </div>
          )}

          <div className="bn-terms">
            <Checkbox checked={p.agreed} onChange={p.onAgreed}>
              I have read and agree to the{" "}
              <a href={RLBN.terms} target="_blank" rel="noopener">
                Terms &amp; Conditions
              </a>
            </Checkbox>
          </div>

          <div className="bn-actions bn-actions-split">
            <Btn variant="outline" onClick={p.onCancel}>
              Cancel
            </Btn>
            <Btn disabled={!valid} title={valid ? undefined : "Complete the form and accept the Terms & Conditions"} onClick={p.onCreate}>
              Place an order
            </Btn>
          </div>
        </div>

        <Hero />
      </div>
    </div>
  )
}

/** A payment option card ("How would you like to pay us?"), as the app's SelectableMethodCard (gold accent, radio). */
function MethodCard({ instruction: i, limit, selected, onSelect }: { instruction: Instruction; limit: string | null; selected: boolean; onSelect: () => void }) {
  const open = i.IsActive && limit == null
  const on = selected && open
  // Out of its Min / Max: as the app's card, only the reason in place of the description, no fee.
  const fee = open ? instructionFeeLabel(i) : null
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={!open}
      title={limit ? `Not available for this amount (${limit})` : undefined}
      onClick={onSelect}
      className={`bn-method${on ? " is-selected" : ""}`}
    >
      {iconKey(i) === "interac" ? (
        <span className="bn-method-logo">
          <MethodIcon instruction={i} />
        </span>
      ) : (
        <span className="bn-method-ico">
          <MethodIcon instruction={i} size={22} />
        </span>
      )}
      <span className="bn-method-text">
        <b>{i.Title ?? i.PaymentMethod}</b>
        {limit ? (
          <small>Not available for this amount ({limit})</small>
        ) : (
          i.Description && (
            <small>
              <RichText text={i.Description} />
            </small>
          )
        )}
        {fee && <small className="bn-method-fee">{fee}</small>}
      </span>
      <span className="bn-method-radio" aria-hidden>
        {on ? <PiRadioButton size={20} weight="fill" /> : <PiCircle size={20} />}
      </span>
    </button>
  )
}

/**
 * "Fee: CAD 5.00" when create returned FEE on this instruction (local, non-cash, customer receives CAD).
 * Not shown for a missing or 0 fee: the back-end also sends 0 when no fee tier matches.
 */
function instructionFeeLabel(i: Instruction): string | null {
  const fee = instructionFee(i)
  return fee == null ? null : `Fee: ${i.Currency ? `${i.Currency} ` : ""}${money(fee)}`
}

/** One instruction field: the pickup location, a list, or text. */
function InstructionInput(props: {
  field: InstructionField
  instruction: Instruction | null
  value: string
  onChange: (v: string) => void
  error: string
}) {
  const { field: f } = props
  const label = f.label || f.name
  if (isPickupField(f)) {
    const options = pickupOptions(props.instruction)
    const selected = options.find((o) => o.value === props.value)
    return (
      <Dropdown
        label={label === f.name ? "Location" : label}
        required
        icon={<MapPin size={18} />}
        value={props.value}
        error={props.error}
        onChange={props.onChange}
        options={options.map((o) => ({ value: o.value, title: o.label, subtitle: o.address, icon: <MapPin size={18} /> }))}
        aside={<HoursMapLink place={placeFromOption(selected)} />}
        hint={selected?.address ? <span className="bn-addr">ⓘ {selected.address}</span> : null}
      />
    )
  }
  if (f.options?.length) {
    return (
      <Dropdown
        label={label}
        required={f.isRequired ?? f.required ?? true}
        value={props.value}
        error={props.error}
        onChange={props.onChange}
        options={f.options.map((o) => ({ value: o.value, title: o.label }))}
      />
    )
  }
  return <TextInput name={f.name} label={label} required={f.isRequired ?? f.required ?? true} value={props.value} onChange={props.onChange} error={props.error} />
}

/** Purpose / source of funds (above the threshold). "Other" asks for the text. */
function ComplianceSelect(props: {
  name: string
  label: string
  options: Array<{ label: string; value: string }>
  value: string
  other: string
  onChange: (value: string, other: string) => void
  error: string
}) {
  return (
    <>
      <Dropdown
        label={props.label}
        required
        value={props.value}
        error={isOther(props.value) ? "" : props.error}
        onChange={(v) => props.onChange(v, props.other)}
        options={props.options.map((o) => ({ value: o.value, title: o.label }))}
      />
      {isOther(props.value) && (
        <TextInput name={props.name} label={`${props.label} (please specify)`} required maxLength={500} value={props.other} onChange={(v) => props.onChange(props.value, v)} error={props.error} />
      )}
    </>
  )
}
