// The booking page (Figma "Book foreign bank notes"): receiving method → contact details and location →
// how to pay us → terms. Fields appear as the previous part is chosen, as in the designs.
// Every method, location and extra field comes from the booked request (API create), nothing is hard-coded.
import { Circle as PiCircle, RadioButton as PiRadioButton } from "@phosphor-icons/react"
import { Mail, MapPin, Package, User } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { api } from "../api/client"
import type { CreateResponse, Instruction, InstructionField } from "../api/types"
import { asset, RLBN } from "../config"
import {
  chosenAmounts,
  EMAIL_RE,
  customerCountry,
  findInstruction,
  isBuying,
  isOther,
  isPickupField,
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
import { Alert, Btn, Checkbox, Dropdown, FieldError, HoursMapLink, MethodIcon, Notice, PhoneInput, TextInput, TimerPill, type DropOption } from "../ui"
import { Summary } from "./Summary"

type Props = {
  booking: CreateResponse
  customer: Customer
  choices: Choices
  agreed: boolean
  onCustomer: (c: Customer) => void
  onChoices: (c: Choices) => void
  onAgreed: (v: boolean) => void
  onCreate: () => void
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
    receiving: foreign?.IsActive ? "" : buying ? "Choose a receiving method" : "Choose how you'd like to pay",
    firstName: c.firstName.trim() ? "" : "Enter your first name",
    lastName: c.lastName.trim() ? "" : "Enter your last name",
    phoneNumber: phoneOk(c.phoneNumber, customerCountry(c)) ? "" : c.phoneNumber ? "Check the phone number" : "Enter your phone number",
    email: EMAIL_RE.test(c.email.trim()) && c.email.trim().length <= 50 ? "" : "Enter a valid email",
    ...validateFields(foreignFields, ch.fieldValues),
    paying: local?.IsActive ? "" : buying ? "Choose how you'd like to pay" : "Choose how you'd like to receive your money",
    ...validateFields(localOnlyFields(local, foreignFields, c), ch.fieldValues),
    purpose: booking.PurposeOfTransaction && !(isOther(ch.purpose) ? ch.purposeOther.trim() : ch.purpose) ? "Choose a purpose" : "",
    source: booking.SourceOfFund && !(isOther(ch.source) ? ch.sourceOther.trim() : ch.source) ? "Choose a source of funds" : "",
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
  const markSeen = (name: string | undefined) => name && !seen.has(name) && setSeen(new Set(seen).add(name))
  const [account, setAccount] = useState<"" | "exists">("")
  const payRef = useRef<HTMLDivElement>(null)

  const foreign = findInstruction(booking.ForeignInstructions, ch.receivingId)
  const local = findInstruction(booking.LocalInstructions, ch.payingId)
  const foreignFields = visibleFields(foreign, c)
  const localFields = localOnlyFields(local, foreignFields, c)
  const buying = isBuying(booking)
  // Selling foreign notes: the only way in is usually cash at a branch, picked for the customer (as in the app).
  const soleForeign = buying ? null : soleActive(booking.ForeignInstructions)
  const onChoices = p.onChoices
  const { pay, get } = chosenAmounts(booking, ch.alignmentKey)

  const errs = detailsErrors(booking, c, ch)
  const show = (k: string) => (seen.has(k) ? errs[k] ?? "" : "")
  // Progressive reveal: contact + location once receiving is chosen; paying once those are complete.
  const receivingDone = !errs.receiving
  const contactKeys = ["firstName", "lastName", "phoneNumber", "email", ...foreignFields.map((f) => f.name)]
  const contactDone = receivingDone && contactKeys.every((k) => !errs[k])
  const valid = Object.values(errs).every((e) => !e) && p.agreed

  useEffect(() => {
    if (soleForeign != null && ch.receivingId !== soleForeign) onChoices({ ...ch, receivingId: soleForeign })
  }, [soleForeign, ch, onChoices])

  useEffect(() => {
    if (p.focusPaying) payRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
  }, [p.focusPaying])

  const setC = (k: keyof Customer) => (v: string) => p.onCustomer({ ...c, [k]: v })
  const setField = (name: string, v: string) => p.onChoices({ ...ch, fieldValues: { ...ch.fieldValues, [name]: v } })

  async function checkEmail() {
    const email = c.email.trim()
    if (!EMAIL_RE.test(email)) return
    try {
      setAccount((await api.emailExists(email)).exists ? "exists" : "")
    } catch {
      setAccount("") // a convenience only; never blocks the booking
    }
  }

  const receivingOptions: DropOption[] = booking.ForeignInstructions.map((i) => ({
    value: String(i.Id),
    title: i.Title ?? i.PaymentMethod ?? "Receiving method",
    subtitle: i.IsActive ? <RichText text={i.Description} /> : "Coming soon",
    icon: <MethodIcon instruction={i} />,
    disabled: !i.IsActive,
    badge: i.IsActive ? undefined : "Coming soon",
  }))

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
        <div className="bn-form" onBlur={(e) => markSeen((e.target as HTMLInputElement).name)}>
          <Summary booking={booking} pay={pay} get={get} />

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
                    setC("email")(v)
                  }}
                  onBlur={checkEmail}
                  error={show("email")}
                />
              </div>
              {account === "exists" && (
                <Alert tone="info">
                  This email already has a RemitLand account. <a href={RLBN.signin}>Log in</a> to book from your account, or
                  continue as a guest.
                </Alert>
              )}
              {foreignFields.map((f) => (
                <InstructionInput key={f.name} field={f} instruction={foreign} value={ch.fieldValues[f.name] ?? ""} onChange={(v) => setField(f.name, v)} error={show(f.name)} />
              ))}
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
                    selected={i.Id === ch.payingId}
                    onSelect={() => p.onChoices({ ...ch, payingId: i.Id })}
                  />
                ))}
              </div>
              <FieldError>{show("paying") && errs.paying}</FieldError>
              {localFields.map((f) => (
                <InstructionInput key={f.name} field={f} instruction={local} value={ch.fieldValues[f.name] ?? ""} onChange={(v) => setField(f.name, v)} error={show(f.name)} />
              ))}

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
              Create Booking
            </Btn>
          </div>
        </div>

        <figure className="bn-hero" aria-hidden>
          <img src={asset("media/counter.webp")} alt="" />
        </figure>
      </div>
    </div>
  )
}

/** A payment option card ("How would you like to pay us?"), as the app's SelectableMethodCard (gold accent, radio). */
function MethodCard({ instruction: i, selected, onSelect }: { instruction: Instruction; selected: boolean; onSelect: () => void }) {
  const on = selected && i.IsActive
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={!i.IsActive}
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
        {i.Description && (
          <small>
            <RichText text={i.Description} />
          </small>
        )}
      </span>
      <span className="bn-method-radio" aria-hidden>
        {on ? <PiRadioButton size={20} weight="fill" /> : <PiCircle size={20} />}
      </span>
    </button>
  )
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
