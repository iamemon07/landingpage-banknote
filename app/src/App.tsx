// The flow (Figma "Bank notes from landing page", CAD → foreign):
//   Lock ("Book Transaction", rate held 30 min) → Details (method, contact, location, paying, terms)
//   → "Currency Amount Adjustment Required" (whole notes) → Review & Submit → "Submit Booking?" → Order (?ref=)
import { useCallback, useEffect, useState } from "react"
import type { CreateResponse } from "./api/types"
import { RLBN } from "./config"
import { alignmentChoices, type Choices, type Customer } from "./lib/booking"
import { dropFlow, goToOrder, loadFlow, markLocked, readHandover, saveFlow } from "./lib/handover"
import { Adjust } from "./screens/Adjust"
import { Details } from "./screens/Details"
import { Lock } from "./screens/Lock"
import { Order } from "./screens/Order"
import { Review } from "./screens/Review"
import { Btn, Modal, Page } from "./ui"

type Flow = {
  booking: CreateResponse
  customer: Customer
  choices: Choices
  agreed: boolean
  startedAt: number
}

const emptyCustomer: Customer = { firstName: "", lastName: "", email: "", phoneNumber: "", phoneCountry: "CA" }

function startFlow(booking: CreateResponse): Flow {
  return {
    booking,
    customer: emptyCustomer,
    choices: {
      receivingId: null, // the customer picks it (Figma: empty "Receiving method" first)
      payingId: null,
      alignmentKey: null,
      fieldValues: {},
      purpose: "",
      purposeOther: "",
      source: "",
      sourceOther: "",
    },
    agreed: false,
    startedAt: Date.now(),
  }
}

export function App() {
  const handover = readHandover()
  const [orderRef, setOrderRef] = useState(handover.kind === "order" ? handover.ref : "")
  const [flow, setFlow] = useState<Flow | null>(() => {
    if (handover.kind === "order") return null
    // a fresh "Lock Rate & Proceed" from the calculator always books anew (lock=1 is removed once booked)
    if (handover.lock) {
      dropFlow()
      return null
    }
    const saved = loadFlow()
    return saved ? { ...saved, startedAt: Date.now() - 60_000 } : null
  })
  const [step, setStep] = useState<"details" | "review">("details")
  const [adjust, setAdjust] = useState<"" | "create" | "review">("")
  const [cancelAsk, setCancelAsk] = useState(false)
  const [expired, setExpired] = useState(false)
  const [focusPaying, setFocusPaying] = useState(false)

  // keep the booking and the form for a reload in this tab
  useEffect(() => {
    if (flow) saveFlow({ booking: flow.booking, customer: flow.customer, choices: flow.choices, agreed: flow.agreed })
  }, [flow])

  // Back/forward between Details and Review
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [step, orderRef])

  const onExpired = useCallback(() => setExpired(true), [])
  const update = (patch: Partial<Flow>) => setFlow((f) => (f ? { ...f, ...patch } : f))

  const restart = () => {
    dropFlow()
    setFlow(null)
    setExpired(false)
    setStep("details")
  }
  const leave = () => {
    dropFlow()
    window.location.href = RLBN.home
  }

  // ── Order page ──
  if (orderRef) {
    return (
      <Page>
        <Order
          refId={orderRef}
          onNew={() => {
            setOrderRef("")
            const url = new URL(window.location.href)
            url.search = ""
            window.history.replaceState(null, "", url)
          }}
        />
      </Page>
    )
  }

  // ── Lock the rate ──
  if (!flow) {
    const initial = handover.kind === "new" ? handover : { from: "CAD", to: "USD", amount: 0, lock: false }
    return (
      <Lock
        initial={initial}
        onBooked={(booking) => {
          markLocked()
          setFlow(startFlow(booking))
          setStep("details")
        }}
      />
    )
  }

  const { booking } = flow
  const choices = alignmentChoices(booking)

  return (
    <Page login={step === "details"} wide>
      {step === "details" ? (
        <Details
          booking={booking}
          customer={flow.customer}
          choices={flow.choices}
          agreed={flow.agreed}
          focusPaying={focusPaying}
          onCustomer={(customer) => update({ customer })}
          onChoices={(c) => update({ choices: c })}
          onAgreed={(agreed) => update({ agreed })}
          onCreate={() => {
            setFocusPaying(false)
            if (choices) setAdjust("create")
            else setStep("review")
          }}
          onCancel={() => setCancelAsk(true)}
          onExpired={onExpired}
        />
      ) : (
        <Review
          booking={booking}
          customer={flow.customer}
          choices={flow.choices}
          startedAt={flow.startedAt}
          onChoices={(c) => update({ choices: c })}
          onAdjust={() => setAdjust("review")}
          onChangePaying={() => {
            setFocusPaying(true)
            setStep("details")
          }}
          onChangeDetails={() => {
            setFocusPaying(false)
            setStep("details")
          }}
          onBack={() => setStep("details")}
          onCancel={() => setCancelAsk(true)}
          onExpired={onExpired}
          onSubmitted={(ref) => {
            dropFlow()
            goToOrder(ref)
            setOrderRef(ref)
          }}
        />
      )}

      {choices && (
        <Adjust
          open={!!adjust}
          booking={booking}
          options={choices}
          value={flow.choices.alignmentKey}
          onClose={() => setAdjust("")}
          onApply={(alignmentKey) => {
            update({ choices: { ...flow.choices, alignmentKey } })
            setAdjust("")
            setStep("review")
          }}
        />
      )}

      <Modal open={cancelAsk} onClose={() => setCancelAsk(false)} label="Cancel booking?" size="sm">
        <h2 className="bn-modal-title bn-modal-title-sm">Cancel this booking?</h2>
        <p className="bn-modal-text">Your locked rate will be released and the details you entered will be cleared.</p>
        <div className="bn-modal-actions">
          <Btn variant="outline" size="sm" onClick={() => setCancelAsk(false)}>
            Keep booking
          </Btn>
          <Btn size="sm" onClick={leave}>
            Yes, cancel
          </Btn>
        </div>
      </Modal>

      <Modal open={expired} label="Rate lock ended" size="sm">
        <h2 className="bn-modal-title bn-modal-title-sm">Your rate lock has ended</h2>
        <p className="bn-modal-text">Rates are held for 30 minutes. Lock today's rate again to continue.</p>
        <div className="bn-modal-actions">
          <Btn variant="outline" size="sm" onClick={leave}>
            Back to website
          </Btn>
          <Btn size="sm" onClick={restart}>
            Lock a new rate
          </Btn>
        </div>
      </Modal>
    </Page>
  )
}
