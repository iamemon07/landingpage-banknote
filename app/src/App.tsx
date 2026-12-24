// The flow (Figma "Bank notes from landing page", CAD → foreign):
//   Lock ("Book Transaction", rate held 30 min) → Details (method, contact, location, paying, terms)
//   → "Currency Amount Adjustment Required" (whole notes) → Review & Submit → "Submit Booking?" → Order (?ref=)
import { useCallback, useEffect, useRef, useState } from "react"
import type { CreateResponse } from "./api/types"
import { RLBN } from "./config"
import { alignmentChoices, closestChoice, isBuying, isSelectable, type Choices, type Customer } from "./lib/booking"
import { bookingRef, clearBooking, dropFlow, goToOrder, loadFlow, markLocked, readHandover, saveFlow, type Method } from "./lib/handover"
import { Adjust } from "./screens/Adjust"
import { Details } from "./screens/Details"
import { Lock } from "./screens/Lock"
import { Order } from "./screens/Order"
import { Review } from "./screens/Review"
import { Btn, CloseX, Modal, Page } from "./ui"

type Flow = {
  booking: CreateResponse
  rate?: string // the pair leg's ExchangeRateCalculated as sent
  customer: Customer
  choices: Choices
  agreed: boolean
  startedAt: number
}

const emptyCustomer: Customer = { firstName: "", lastName: "", email: "", phoneNumber: "", phoneCountry: "CA" }

// The website's Pickup / Home Delivery button names the receiving method: it is picked for the customer when this
// booking offers it and it is active (buying notes). Otherwise the customer picks it, as before.
const METHOD_CODE = { pickup: "CASH_PICKUP", delivery: "CASH_DELIVERY" } as const

function receivingFor(booking: CreateResponse, method: Method): number | null {
  if (!method || !isBuying(booking)) return null
  const alignmentKey = closestChoice(booking)?.key ?? null
  // Not when the amount is outside that method's Min / Max: the customer then sees it disabled and picks another.
  return (
    booking.ForeignInstructions.find((i) => i.PaymentMethod === METHOD_CODE[method] && isSelectable(booking, i, alignmentKey))?.Id ?? null
  )
}

function startFlow(booking: CreateResponse, rate: string, method: Method): Flow {
  return {
    booking,
    rate,
    customer: emptyCustomer,
    choices: {
      // chosen on the website (Pickup → Cash Pickup); otherwise the customer picks it (Figma: empty "Receiving method")
      receivingId: receivingFor(booking, method),
      payingId: null,
      // the whole-note option closest to the exact amount stands until the customer picks another (design: "Closest")
      alignmentKey: closestChoice(booking)?.key ?? null,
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

// The booking kept in this tab, when the address names it (?booking=) or names none. Another booking's address
// (an old link) doesn't restore this one.
function savedFor(ref: string | undefined) {
  const saved = loadFlow()
  return saved && (!ref || bookingRef(saved.booking) === ref) ? saved : null
}

export function App() {
  // read once: the address is cleared after booking, but a new lock (after this one ends) starts from the same values
  const [handover] = useState(() => readHandover())
  const [orderRef, setOrderRef] = useState(handover.kind === "order" ? handover.ref : "")
  const [justSubmitted, setJustSubmitted] = useState(false) // the order page then offers "Copy the order link" once
  const [flow, setFlow] = useState<Flow | null>(() => {
    if (handover.kind === "order") return null
    // a fresh "Lock Rate & Proceed" from the calculator always books anew (lock=1 is removed once booked)
    if (handover.lock) {
      dropFlow()
      return null
    }
    const saved = savedFor(handover.booking)
    return saved ? { ...saved, startedAt: Date.now() - 60_000 } : null
  })
  const [step, setStep] = useState<"details" | "review">("details")
  // the whole-note popup: "required" once right after the rate is locked (a choice must be made); "review" from
  // Review's "Adjust the amount again" (closes freely, keeping the choice already made, as in 0.5.2)
  // Restored on a reload: a popup that was open (and still has amounts to pick from) opens again.
  const [adjust, setAdjust] = useState<"required" | "review" | null>(() => {
    if (handover.kind === "order" || handover.lock) return null
    const saved = savedFor(handover.booking)
    return saved?.adjust && alignmentChoices(saved.booking) ? saved.adjust : null
  })
  const [cancelAsk, setCancelAsk] = useState(false)
  const [expired, setExpired] = useState(false)
  const [focusPaying, setFocusPaying] = useState(false)

  // keep the booking and the form for a reload in this tab
  useEffect(() => {
    if (flow) saveFlow({ booking: flow.booking, rate: flow.rate, customer: flow.customer, choices: flow.choices, agreed: flow.agreed, adjust })
  }, [flow, adjust])

  // Back/forward between Details and Review
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [step, orderRef])

  const onExpired = useCallback(() => setExpired(true), [])
  const update = (patch: Partial<Flow>) => setFlow((f) => (f ? { ...f, ...patch } : f))

  const restart = () => {
    dropFlow()
    clearBooking()
    setFlow(null)
    setExpired(false)
    setAdjust(null)
    setStep("details")
  }
  const leave = () => {
    dropFlow()
    window.location.href = RLBN.home
  }

  // ── Leaving mid-booking (the app's useBlocker + CancelFxTransferDialog) ──
  // While a booking is in progress, any way out (the logo, Log in, any link, the browser's Back) asks "Cancel
  // Booking?" first. Not once the rate lock has ended, while submitting, or on the order page.
  const [submitting, setSubmitting] = useState(false)
  const guarded = !!flow && !orderRef && !expired && !submitting
  const exitTo = useRef<(() => void) | null>(null) // where the customer was going; null = the website
  const exiting = useRef(false)
  const stepRef = useRef(step)
  stepRef.current = step

  const askLeave = useCallback((go: (() => void) | null) => {
    exitTo.current = go
    setCancelAsk(true)
  }, [])

  // Links that leave the page in this tab. New-tab links (Terms) and the page's own popups are left alone.
  useEffect(() => {
    if (!guarded) return
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return
      const url = new URL(a.href, window.location.href)
      if (url.protocol !== "http:" && url.protocol !== "https:") return // mailto:, tel:
      const here = window.location
      if (url.origin === here.origin && url.pathname === here.pathname && url.search === here.search) return // #hash
      e.preventDefault()
      askLeave(() => window.location.assign(url.href))
    }
    document.addEventListener("click", onClick, true)
    return () => document.removeEventListener("click", onClick, true)
  }, [guarded, askLeave])

  // The browser's Back: an extra history entry catches it. On Review it steps back to Details (as the app's Back);
  // on Details it asks, and leaving goes one more step back, to where the customer came from.
  useEffect(() => {
    if (!guarded) return
    if (!window.history.state?.rlbnGuard) window.history.pushState({ rlbnGuard: true }, "", window.location.href)
    const onPop = () => {
      if (exiting.current) return
      if (stepRef.current === "review") {
        setStep("details")
        window.history.pushState({ rlbnGuard: true }, "", window.location.href)
        return
      }
      askLeave(() => {
        // this entry + the guard entry are all there is when the page was opened straight: go to the website instead
        if (window.history.length > 2) window.history.back()
        else window.location.assign(RLBN.home)
      })
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [guarded, askLeave])

  // After submitting, the guard's extra entry is still in the history: one Back press would land on the same page
  // and seem to do nothing. Step over it to where the customer came from.
  useEffect(() => {
    if (!orderRef) return
    const onPop = (e: PopStateEvent) => {
      if (!e.state?.rlbnGuard) window.history.back()
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [orderRef])

  // "Adjust the amount" → Cancel → Leave and Cancel: back to the page the customer came from (the website's
  // calculator), stepping over the guard's extra history entry; opened straight, to the website.
  const backToCalculator = useCallback(() => {
    if (window.history.length > 2) window.history.go(window.history.state?.rlbnGuard ? -2 : -1)
    else window.location.assign(RLBN.home)
  }, [])

  const stayInBooking = () => {
    setCancelAsk(false)
    exitTo.current = null
    // the Back press used up the guard entry: put it back
    if (guarded && !window.history.state?.rlbnGuard) window.history.pushState({ rlbnGuard: true }, "", window.location.href)
  }
  const confirmLeave = () => {
    exiting.current = true
    setCancelAsk(false)
    dropFlow()
    const go = exitTo.current
    exitTo.current = null
    if (go) go()
    else window.location.href = RLBN.home
  }

  // ── Order page ──
  if (orderRef) {
    return (
      <Page>
        <Order
          refId={orderRef}
          justSubmitted={justSubmitted}
          onNew={() => {
            setJustSubmitted(false)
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
    const initial = handover.kind === "new" ? handover : { from: "CAD", to: "USD", amount: 0, lock: false, method: null }
    return (
      <Lock
        initial={initial}
        onBooked={(booking, rate) => {
          markLocked({ kind: "new", ...initial }, booking)
          setFlow(startFlow(booking, rate, initial.method))
          setStep("details")
          // kept with the booking, so a reload before a choice is made shows the popup again
          if (alignmentChoices(booking)) setAdjust("required")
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
          rate={flow.rate}
          customer={flow.customer}
          choices={flow.choices}
          agreed={flow.agreed}
          focusPaying={focusPaying}
          onCustomer={(customer) => update({ customer })}
          onChoices={(c) => update({ choices: c })}
          onAgreed={(agreed) => update({ agreed })}
          onCreate={() => {
            setFocusPaying(false)
            setStep("review")
          }}
          onAdjust={() => setAdjust("review")}
          onCancel={() => askLeave(null)}
          onExpired={onExpired}
        />
      ) : (
        <Review
          booking={booking}
          rate={flow.rate}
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
          onCancel={() => askLeave(null)}
          onExpired={onExpired}
          onBusy={setSubmitting}
          onSubmitted={(ref) => {
            dropFlow()
            goToOrder(ref)
            setJustSubmitted(true)
            setOrderRef(ref)
          }}
        />
      )}

      {choices && (
        <Adjust
          open={adjust !== null}
          required={adjust === "required"}
          booking={booking}
          options={choices}
          value={flow.choices.alignmentKey}
          onCancel={() => (adjust === "required" ? askLeave(backToCalculator) : setAdjust(null))}
          onApply={(alignmentKey) => {
            update({ choices: { ...flow.choices, alignmentKey } })
            setAdjust(null)
          }}
        />
      )}

      {/* the app's CancelFxTransferDialog with the Bank notes copy (bankNotes.cancelConfirm) */}
      <Modal open={cancelAsk} onClose={stayInBooking} label="Cancel Booking?" size="leave">
        <CloseX onClick={stayInBooking} className="bn-leave-x" />
        <h2 className="bn-leave-title">Cancel Booking?</h2>
        <p className="bn-leave-text">
          Are you sure you want to cancel this booking process? If you leave now, your quoted rate will no longer be valid.
        </p>
        <div className="bn-leave-actions">
          <Btn variant="outline" onClick={stayInBooking}>
            Close
          </Btn>
          <Btn variant="red" onClick={confirmLeave}>
            Leave and Cancel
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
