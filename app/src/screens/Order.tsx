// The order page (?ref=RequestId), also where the confirmation email lands:
// "Thanks for submitting your order!", payment instructions, notices, and the booking's details.
import { WarningCircle as PiWarningCircle } from "@phosphor-icons/react"
import { ArrowLeft, Check, Download, Link2, X } from "lucide-react"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { api, ApiError, type FileKind } from "../api/client"
import type { DetailsResponse, PaymentMethod, TrackingResponse, TrackingStep } from "../api/types"
import { asset, RLBN } from "../config"
import { parsePhoneNumberFromString } from "libphonenumber-js"
import { detailsStatus, money, rateText, type StatusView } from "../lib/booking"
import { placeFromDetails, type Place } from "../lib/places"
import { orderUrl } from "../lib/handover"
import { clearClientServePagePath, openReportProblem } from "../lib/support"
import { SafeHtml } from "../lib/text"
import { Alert, Btn, copyText, CopyButton, Flag, HoursMapLink, Modal, Notice, OrderSkeleton, Toast } from "../ui"
import { CancelPaymentModal, markedPaidText, ReceiptPicker, ReceiptPromptModal } from "./OrderActions"

// The design keeps one title for the whole life of an order (submitted, paid, funded, ready, completed).
// Only a cancelled / expired order has its own (the design's closed state).
const SUBMITTED = "Thanks for submitting your order!"
const TITLES: Record<StatusView, string> = {
  awaiting_payment: SUBMITTED,
  in_review: SUBMITTED,
  ready: SUBMITTED,
  completed: SUBMITTED,
  cancelled: "Your cash order is canceled!",
  expired: "Your cash order is canceled!",
}

const isReference = (name: string, label: string) => /reference|memo/i.test(`${name} ${label}`)
/** A note in the instructions ("Attention: Your reference MUST appear…"): text to read, not a value to copy. */
const isNoteRow = (name: string, label: string) => /attention|important|note\b|notice/i.test(`${name} ${label}`)
const isCash = (m: PaymentMethod | null) => m === "CASH_PICKUP" || m === "CASH_DELIVERY"
/** Receipts are for bank funding only (wire, EFT, bill payment), as in the app; never cash or E-Transfer. */
const isWireOrBill = (m: PaymentMethod | null, label: string | null) =>
  !isCash(m) && m !== "ETRANSFER" && /wire|bill|eft/i.test(`${m ?? ""} ${label ?? ""}`)
type ApiNotice = DetailsResponse["Notices"][number]

/** "We have sent you an Interac request email to a@b.c. …" with the address in bold. */
function boldEmail(text: string) {
  const m = text.match(/[^\s@]+@[^\s@]+\.[^\s@.]+/)
  if (!m || m.index == null) return text
  return (
    <>
      {text.slice(0, m.index)}
      <b>{m[0]}</b>
      {text.slice(m.index + m[0].length)}
    </>
  )
}

function ApiNoticeBox({ n }: { n: ApiNotice }) {
  if (n.Type === "Error") return <CancelNotice title={n.Title} aside={n.Subtitle} html={n.Description} />
  const tone = (n.Type || "Default").toLowerCase() as "info" | "warning" | "error" | "default"
  // The back-end sends this one without an Icon; the app's card shows the exclamation mark before its title.
  const icon = n.Icon ?? (n.Code === "OWN_ACCOUNT_ONLY" ? "WarningCircle" : null)
  return (
    <Notice tone={tone} icon={icon} image={n.Image} title={n.Title} aside={n.Subtitle}>
      {n.Description ? <SafeHtml html={n.Description} /> : null}
    </Notice>
  )
}

/** The app's CancellationNoticeCard: "Order canceled by you", "Payment time expired" (with its date), … */
function CancelNotice({ title, aside, html }: { title: string; aside?: string | null; html?: string | null }) {
  return (
    <div className="bn-cnote" role="status">
      <div className="bn-cnote-head">
        <span className="bn-cnote-title">
          <PiWarningCircle size={24} aria-hidden />
          <b>{title}</b>
        </span>
        {aside && <b className="bn-cnote-aside">{aside}</b>}
      </div>
      {html && (
        <div className="bn-cnote-body">
          <SafeHtml html={html} />
        </div>
      )}
    </div>
  )
}

/** "Aug 18 2026 | 18:09" (the app's formatCancelAlertExpiryTime). */
function expiryTime(iso: string | null | undefined): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const month = d.toLocaleDateString("en-US", { month: "short" })
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).slice(0, 5)
  return `${month} ${d.getDate()} ${d.getFullYear()} | ${time}`
}

/** justSubmitted: arriving straight from "Submit Booking" — offer the order link once (not on a reload or the emailed link). */
export function Order({ refId, onNew, justSubmitted = false }: { refId: string; onNew: () => void; justSubmitted?: boolean }) {
  const [d, setD] = useState<DetailsResponse | null>(null)
  const [t, setT] = useState<TrackingResponse | null>(null)
  const [err, setErr] = useState("")
  const [tab, setTab] = useState<"updates" | "details">("updates")
  const [copied, setCopied] = useState<"" | "ok" | "fail">("")
  const [toast, setToast] = useState({ message: "", id: 0 })
  const hideToast = useCallback(() => setToast((t) => ({ ...t, message: "" })), [])
  const [linkAsk, setLinkAsk] = useState(justSubmitted)
  // the guest's actions
  const [busy, setBusy] = useState<"" | "paid" | "unpaid" | "cancel" | "upload" | FileKind>("")
  const [actionErr, setActionErr] = useState("")
  const [cancelOpen, setCancelOpen] = useState(false)
  const [promptOpen, setPromptOpen] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [uploadErr, setUploadErr] = useState("")
  // The receipts on file when the receipt popup opened (the app's receiptPromptBaselineUrlsRef). The popup lists
  // these plus its own picks; the reload after uploading must not add the just-uploaded files a second time.
  const [promptSaved, setPromptSaved] = useState<string[]>([])

  const load = useCallback(async () => {
    setErr("")
    // The timeline is extra: if it can't load, the page still works from getDetails.
    const [details, tracking] = await Promise.allSettled([api.details(refId), api.tracking(refId)])
    if (details.status === "fulfilled") setD(details.value)
    else setErr((details.reason as ApiError).message)
    setT(tracking.status === "fulfilled" ? tracking.value : null)
  }, [refId])

  // the chat reports the real page again once the order page is left (the app's clearClientServePagePath)
  useEffect(() => clearClientServePagePath, [])

  useEffect(() => {
    void load()
  }, [load])

  // Copy Order Link (top button or the popup): a toast says it worked; if the browser blocks copying, the link is
  // shown on the page to copy by hand.
  const copyLink = () =>
    void copyText(orderUrl(refId)).then((ok) => {
      setCopied(ok ? "ok" : "fail")
      if (ok) {
        setToast((t) => ({ message: "Order link copied!", id: t.id + 1 }))
        setTimeout(() => setCopied(""), 2000)
      }
    })

  /** Runs one action, then reloads the booking so every part of the page follows the new state. */
  async function act(kind: NonNullable<typeof busy>, run: () => Promise<unknown>, ok = ""): Promise<boolean> {
    setBusy(kind)
    setActionErr("")
    try {
      await run()
      // success: the green toast (top right, gone after 5 s), not a card on the page
      if (ok) setToast((t) => ({ message: ok, id: t.id + 1 }))
      await load()
      return true
    } catch (e) {
      setActionErr((e as ApiError).message)
      return false
    } finally {
      setBusy("")
    }
  }
  const download = (kind: FileKind) => void act(kind, () => api.downloadFile(refId, kind))
  const markPaid = () => act("paid", () => api.markPaid(refId))
  const upload = async (list: File[]) => {
    if (!list.length) return false
    setUploadErr("")
    // Clear the local picks as soon as the upload succeeds, before act() reloads the booking: otherwise the reloaded
    // receipts and the same local files show side by side for a moment (1 file → 2, 2 → 4).
    return act(
      "upload",
      async () => {
        await api.uploadReceipts(refId, list)
        setFiles([])
      },
      "File uploaded!",
    )
  }

  if (!d && !err) return <OrderSkeleton label="Loading your booking…" />
  if (!d) {
    return (
      <div className="bn-order">
        {err ? (
          <>
            <Alert>{err}</Alert>
            <div className="bn-actions">
              <Btn variant="outline" onClick={() => void load()}>
                Try again
              </Btn>
              <Btn onClick={onNew}>Start a new booking</Btn>
            </div>
          </>
        ) : null}
      </div>
    )
  }

  const c = d.ConversionDetails
  const status = detailsStatus(d)
  const awaiting = status === "awaiting_payment"
  const closed = status === "cancelled" || status === "expired"
  const interac = d.Notices.find((n) => n.Code === "INTERAC_REQUEST_SENT")
  const notices = d.Notices.filter((n) => n !== interac)
  const payCash = isCash(c.PayingMethod)
  const place = placeFromDetails(d.LocationDetails)
  // A cancelled or expired order ends with a TRANSFER_CANCELLED step. Every step the API sends is shown, as the app's
  // PaymentTrackingTimeline does (the step a cancel stopped included, with when it started).
  const hasCancelStep = !!t?.steps?.some((s) => s.state === "cancelled")
  const steps = t?.steps ?? []
  // As in the app: paying in cash shows the timeline right away; other methods show payment instructions until paid.
  // Cancelled or expired: the timeline stays, ending in the cancel step (the app's hasCancelledTrackingSteps).
  const showTimeline = steps.length > 0 && (closed ? hasCancelStep : payCash || !awaiting)
  const showInstructions = awaiting && !showTimeline

  // "Report A Problem" (the app's reportProblemLink): only with the tracking timeline, never on the unpaid
  // instructions or the Details tab. Where it sits follows the app: paying cash, in the actions row after
  // "Cancel Payment"; with the receipt upload, on its left opposite "Submit File"; otherwise under the timeline.
  const showReport = showTimeline
  const reportInActions = showReport && payCash && !closed

  // The app's rules (FxBookingProcess, Bank Notes):
  const pendingClient = !c.TransferStatus || c.TransferStatus === "PendingClient"
  const markedPaid = c.UserMarkedPaid
  const receipts = d.Receipts ?? []
  const finished = closed || status === "completed"
  const fundingDone = !!t?.steps?.some((s) => /BOOKING_FUNDING|FUNDS_RECEIVED|TRANSACTION_FUNDING/i.test(s.key) && s.state === "completed")
  const wireOrBill = isWireOrBill(c.PayingMethod, c.PayingMethodLabel)
  const canCancel = pendingClient && !markedPaid && c.IsCancelable && !closed
  const showPaid = pendingClient && !payCash && !markedPaid && !receipts.length && !closed
  const showNotPaid = pendingClient && !!markedPaid && !receipts.length && !payCash
  const showUpload = wireOrBill && !finished && !fundingDone && (!!markedPaid || receipts.length > 0 || !pendingClient)
  // As the design: the line goes once the funds are received (Funded), not only when the order is closed.
  const paidLine = markedPaid && !payCash && !finished && !fundingDone ? markedPaidText(markedPaid) : ""
  /** "You marked this transaction as paid on …" with "I Have Not Paid" on its right. */
  const paidRow = (
    <div className="bn-paidrow">
      {paidLine ? <b>{paidLine}</b> : <span />}
      {showNotPaid && (
        <Btn variant="outline" className="bn-notpaid" onClick={() => void act("unpaid", () => api.clearPaid(refId))} busy={busy === "unpaid"}>
          I Have Not Paid
        </Btn>
      )}
    </div>
  )
  const reportLink = (
    <button type="button" className="bn-report" onClick={() => openReportProblem(refId)}>
      Report A Problem
    </button>
  )
  const iHavePaid = () => {
    setUploadErr("")
    if (wireOrBill) {
      setPromptSaved(receipts)
      setPromptOpen(true)
    }
    else void markPaid()
  }

  return (
    <div className="bn-order">
      <div className="bn-order-top">
        <a className="bn-round" href={RLBN.home} aria-label="Back to RemitLand">
          <ArrowLeft size={18} />
        </a>
        <h1>Book foreign bank notes</h1>
        <Btn size="sm" onClick={copyLink} title={orderUrl(refId)}>
          <Link2 size={16} /> {copied === "fail" ? "Copy failed" : "Copy Order Link"}
        </Btn>
      </div>
      {copied === "fail" && (
        <Alert tone="info">
          Copy this link: <span className="bn-break">{orderUrl(refId)}</span>
        </Alert>
      )}

      <div className="bn-thanks">
        <img src={asset("media/hand.png")} alt="" width={72} height={72} />
        <h2>{TITLES[status]}</h2>
      </div>

      <div className="bn-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "updates"} className={tab === "updates" ? "is-active" : ""} onClick={() => setTab("updates")}>
          Updates
        </button>
        <button type="button" role="tab" aria-selected={tab === "details"} className={tab === "details" ? "is-active" : ""} onClick={() => setTab("details")}>
          Details
        </button>
      </div>

      {tab === "updates" ? (
        <div className="bn-stack">
          {showTimeline && t && (
            <>
              {/* the app shows the confirmation number above the timeline for every bank-notes order */}
              <ConfirmBox id={c.RequestId ?? t.requestId ?? refId} />
              <Timeline
                steps={steps}
                place={place}
                lastStepFooter={
                  c.HasHandoverReceipt ? (
                    <Btn variant="outline" size="sm" onClick={() => download("receipt")} busy={busy === "receipt"}>
                      <Download size={16} /> Payment Receipt
                    </Btn>
                  ) : null
                }
              />
            </>
          )}

          {showInstructions && (
            <>
              {interac ? (
                <div className="bn-callout">{boldEmail(interac.Title)}</div>
              ) : (
                d.PaymentInstructions.length > 0 && (
                  <div className="bn-callout">
                    Please transfer the <b>payable amount</b> using the payment instructions below. Once completed, click “I
                    Have Paid” to confirm your payment. We'll then begin the payout process, which you can track in the next
                    step.
                  </div>
                )
              )}

              <div className="bn-section-head">
                <h3>Account You Should Pay to</h3>
                {d.PaymentInstructions.length > 0 && (
                  <Btn variant="soft" size="sm" onClick={() => download("instructions")} busy={busy === "instructions"}>
                    <Download size={16} /> Instructions
                  </Btn>
                )}
              </div>

              <section className="bn-paygrid">
                <div className="bn-payfield">
                  <small>Payable Amount</small>
                  <b className="bn-big">
                    {c.FromCurrency} {money(c.FromAmount)}
                  </b>
                </div>
                <div className="bn-payfield">
                  <small>Paying method</small>
                  <b>{c.PayingMethodLabel ?? "—"}</b>
                </div>
                {d.PaymentInstructions.map((row) => {
                  const ref = isReference(row.Name, row.Label)
                  // As the app's bank-notes instructions (showCopyButtons): every value can be copied, not only
                  // the rows the API flags Copyable.
                  const copyable = !!row.Value && (row.Copyable || !isNoteRow(row.Name, row.Label))
                  return (
                    <div key={row.Name} className={`bn-payfield${ref ? " is-ref" : ""}`}>
                      <small>{row.Label}</small>
                      <div className="bn-payvalue">
                        <b>{row.Value}</b>
                        {copyable && <CopyButton text={row.Value} label={`Copy ${row.Label}`} />}
                      </div>
                      {ref && <small className="bn-note">This reference is needed to be included as part of the payment.</small>}
                    </div>
                  )
                })}
              </section>
            </>
          )}

          {(showInstructions ? notices : d.Notices).map((n) => (
            <ApiNoticeBox key={n.Code + n.Title} n={n} />
          ))}

          {status === "expired" && !d.Notices.some((n) => n.Type === "Error") && (
            <CancelNotice
              title="Payment time expired"
              aside={expiryTime(t?.expireDateTime)}
              html="This transaction has been canceled due to payment time expiry. You may submit a new order if needed."
            />
          )}

          {!awaiting && !closed && !showTimeline && !d.Notices.length && <p className="bn-muted">We'll email you at each step of your order.</p>}
        </div>
      ) : (
        <OrderDetails d={d} place={place} refId={refId} />
      )}

      {tab === "updates" && (paidLine || showNotPaid) && !showUpload && paidRow}

      {tab === "updates" && showUpload && (
        <section className="bn-upload">
          {(paidLine || showNotPaid) && paidRow}
          <div>
            <p className="bn-upload-lead">
              You may now upload the payment receipt. This can speed up the approval process - <span className="bn-optional">Optional</span>
            </p>
            <ReceiptPicker files={files} saved={receipts} disabled={busy === "upload"} onChange={setFiles} onError={setUploadErr} />
          </div>
          <Alert>{uploadErr}</Alert>
          <div className={`bn-upload-actions${showReport ? " has-report" : ""}`}>
            {showReport && reportLink}
            <Btn onClick={() => void upload(files)} disabled={!files.length} busy={busy === "upload"}>
              Submit File
            </Btn>
          </div>
        </section>
      )}

      {tab === "updates" && showReport && !reportInActions && !showUpload && <div className="bn-report-row">{reportLink}</div>}

      <Alert>{actionErr}</Alert>

      {tab === "updates" && (canCancel || showPaid || reportInActions) && (
        <div className="bn-order-actions">
          {canCancel && (
            <Btn variant="danger" onClick={() => setCancelOpen(true)}>
              Cancel Payment
            </Btn>
          )}
          {reportInActions && reportLink}
          <span className="bn-spacer" />
          {showPaid && (
            <>
              <Btn variant="outline" onClick={() => (window.location.href = RLBN.home)}>
                I'll Pay Later
              </Btn>
              <Btn variant="yellow" onClick={iHavePaid} busy={busy === "paid"}>
                I have Paid
              </Btn>
            </>
          )}
        </div>
      )}

      {/* "Copy the order link", once after submitting. Copy copies and closes (the top button then says "Link copied");
          "No need, Thanks", Escape or a click outside just close it. */}
      <Modal open={linkAsk && !!d} onClose={() => setLinkAsk(false)} label="Copy the order link" size="md">
        <h2 className="bn-linkask-title">Copy the order link</h2>
        <p className="bn-linkask-text">
          We’ve emailed your payment instructions. When you’re ready to pay, check your inbox or copy your order link to
          quickly return to this page.
        </p>
        <div className="bn-linkask-actions">
          <Btn variant="outline" onClick={() => setLinkAsk(false)}>
            No need, Thanks
          </Btn>
          <Btn
            onClick={() => {
              copyLink()
              setLinkAsk(false)
            }}
          >
            Copy Order Link
          </Btn>
        </div>
      </Modal>

      <Toast title="Successfully" message={toast.message} id={toast.id} onDone={hideToast} />

      <CancelPaymentModal
        open={cancelOpen}
        busy={busy === "cancel"}
        error={cancelOpen ? actionErr : ""}
        onClose={() => {
          setCancelOpen(false)
          setActionErr("")
        }}
        onConfirm={(reason) =>
          void act("cancel", () => api.cancel(refId, reason)).then((ok) => ok && setCancelOpen(false))
        }
      />

      <ReceiptPromptModal
        open={promptOpen}
        busy={busy === "upload" || busy === "paid"}
        saved={promptSaved}
        error={uploadErr || (promptOpen ? actionErr : "")}
        onError={setUploadErr}
        onClose={() => setPromptOpen(false)}
        onSkip={() => {
          setPromptOpen(false)
          void markPaid()
        }}
        onUpload={async (list) => {
          if ((await upload(list)) && (await markPaid())) setPromptOpen(false)
        }}
      />
    </div>
  )
}

/** Confirmation number: the guest shows it at the branch desk. */
function ConfirmBox({ id }: { id: string | null | undefined }) {
  // the app's isUsableConfirmationNumber
  if (!id?.trim() || /^(undefined|null)$/i.test(id.trim())) return null
  return (
    <div className="bn-confirmbox">
      <div>
        <b>Confirmation number</b>
        <small>You must give this number to the storefront desk at the selected location.</small>
      </div>
      <span className="bn-confirmbox-id">
        <b>{id}</b>
        <CopyButton text={id} label="Copy confirmation number" />
      </span>
    </div>
  )
}

/** "Thursday, 25 November 2025 | 21:30" */
function stepDate(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const day = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).replace(/^(\w+) /, "$1, ")
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })
  return `${day} | ${time}`
}

/**
 * The app's resolveStepTimestamp: completedAt ?? startedAt ?? timestamp; none for the step in progress, except the
 * step a cancel stopped (the next one is cancelled), which shows when it started.
 */
function stepStamp(s: TrackingStep, next?: TrackingStep): string | null {
  if (s.state === "current" && next?.state !== "cancelled") return null
  return s.completedAt ?? s.startedAt ?? s.timestamp ?? null
}

/** The publicTracking steps: completed = green check, current = yellow, pending = grey, cancelled = red. */
/** lastStepFooter: under the last step's text, as the app's PaymentTrackingTimeline (Payment Receipt). */
function Timeline({ steps, place, lastStepFooter }: { steps: TrackingStep[]; place: Place | null; lastStepFooter?: ReactNode }) {
  return (
    <ol className="bn-timeline">
      {steps.map((s, i) => {
        const next = steps[i + 1]
        const stamp = stepDate(stepStamp(s, next))
        // As the app: the action shows on current and completed steps; a description equal to the label is skipped.
        // Not on the completed pickup ("Cash Paid"): the cash is already picked up, so Hours & Map is redundant.
        const pickedUp = s.key === "PICKUP" && s.state === "completed"
        const showAction = !!s.action && !pickedUp && (s.state === "current" || s.state === "completed")
        const desc = s.description?.trim() && s.description.trim().toLowerCase() !== s.label.trim().toLowerCase() ? s.description.trim() : ""
        return (
          <li key={s.key + i} className={`is-${s.state}`}>
            <span className="bn-tl-dot" aria-hidden>
              {s.state === "completed" ? <Check size={12} strokeWidth={3} /> : s.state === "cancelled" ? <X size={12} strokeWidth={3} /> : null}
            </span>
            {next && <span className={`bn-tl-line${s.state === "completed" && next.state !== "pending" ? " is-solid" : ""}`} aria-hidden />}
            <div className="bn-tl-body">
              <div className="bn-tl-head">
                {/* "Cash Received • at Toronto DT branch Hours & Map", then the date: the link follows the title inline. */}
                <span className="bn-tl-title">
                  <b>{s.label}</b>
                  {showAction && s.action && (
                    <>
                      {" "}
                      {place ? (
                        <HoursMapLink place={place} />
                      ) : (
                        <a className="bn-maplink" href={s.action.url} target="_blank" rel="noopener">
                          {s.action.label || "Hours & Map"}
                        </a>
                      )}
                    </>
                  )}
                </span>
                {stamp && <small>{stamp}</small>}
              </div>
              {desc && <p>{desc}</p>}
              {!next && lastStepFooter && <div className="bn-tl-footer">{lastStepFooter}</div>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** The app's formatRequestDate: "Wednesday 20 Jan 2026 • 20:30". */
function requestDate(iso: string | null): string {
  if (!iso?.trim()) return ""
  const t = new Date(iso.trim())
  if (Number.isNaN(t.getTime())) return iso.trim()
  const day = t.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" })
  const time = t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).slice(0, 5)
  return `${day} • ${time}`
}

/** The app's formatReceiverPhone: "+1 (647) 343 1011" for North America, international format elsewhere. */
function branchPhone(v: string): string {
  const p = parsePhoneNumberFromString(v)
  if (!p || !p.isValid()) return v
  if (p.countryCallingCode !== "1") return p.formatInternational()
  return `+${p.countryCallingCode} ${p.formatNational().replace(/-/g, " ")}`
}

/** The app's resolveBankNotesLocationSectionKind → the location card's title. */
function locationTitle(kind: string | null | undefined): string {
  const k = String(kind ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_")
  const pickup = k.includes("PICKUP") || k.includes("PICK_UP")
  const dropoff = k.includes("DROPOFF") || k.includes("DROP_OFF") || k.includes("DROP")
  if (pickup && dropoff) return "Pickup / Drop-off Location Details"
  if (dropoff) return "Drop-off Location Details"
  return "Pickup Location Details"
}

/**
 * The Details tab, as the app's BankNotesDetailsPanel (getDetails): Conversion Details in two columns, Receiver
 * Details (name, the bank account when cash goes to a bank account, the note), the location, the ID reminder.
 * Every section shows for every paying method (E-Transfer included), whatever the order's status.
 */
function OrderDetails({ d, place, refId }: { d: DetailsResponse; place: Place | null; refId: string }) {
  const c = d.ConversionDetails
  const r = d.ReceiverDetails
  const loc = d.LocationDetails
  const rate = rateText(c.FromCurrency, c.ToCurrency, c.Rate) || c.CalculatedRate?.trim() || "—"
  const date = requestDate(c.RequestDate)
  const receiverName = (r?.FullName || r?.SenderDetails?.FullName || "").trim()
  const note = (r?.AdditionalRequest ?? "").trim()
  // the app's isCashToOnlineBankTransfer: cash paid in, received to a wire or EFT bank account
  const cashToBank = isCash(c.PayingMethod) && /wire|eft/i.test(`${c.ReceivingMethod ?? ""} ${c.ReceivingMethodLabel ?? ""}`)
  const bankAccount = cashToBank ? (r?.BankAccount ?? "").trim() : null
  const address = (loc?.Address || place?.address || place?.label || "").trim()
  const contact = (loc?.BranchContact || place?.phone || "").trim()
  // Every order shows every card, whatever the paying method (E-Transfer included) or status (cancelled, expired):
  // a section the API leaves out shows "—" instead of disappearing. Location: whenever a side is cash (a branch is
  // involved); an all-bank order has no location at all.
  const showLocation = !!loc || isCash(c.PayingMethod) || isCash(c.ReceivingMethod)
  return (
    <div className="bn-details">
      <ConfirmBox id={c.RequestId ?? refId} />

      <DetailsCard title="Conversion Details">
        <div className="bn-dgrid">
          <div className="bn-dcol">
            <DetailsField k="You pay" v={`${c.FromCurrency} ${money(c.FromAmount)}`} className="is-pay" />
            <DetailsField k="Exchange rate" v={rate} />
            {c.PayingMethodLabel?.trim() && <DetailsField k="Paying method" v={c.PayingMethodLabel} />}
            {c.PurposeOfTransaction?.trim() && <DetailsField k="Purpose" v={c.PurposeOfTransaction.trim()} />}
          </div>
          <div className="bn-dcol">
            <DetailsField k="You get" v={`${c.ToCurrency} ${money(c.ToAmount)}`} className="is-get" />
            {date && <DetailsField k="Request date" v={date} />}
            {c.ReceivingMethodLabel?.trim() && <DetailsField k="Receiving method" v={c.ReceivingMethodLabel} />}
          </div>
        </div>
      </DetailsCard>

      <DetailsCard title="Receiver Details">
        <div className="bn-dgrid bn-dgrid-even">
          <div className="bn-dcol">
            <DetailsField k="Receiver's name" v={receiverName || "—"} />
            {bankAccount != null && (
              <DetailsField
                k="Bank account"
                v={
                  bankAccount ? (
                    <span className="bn-dflag">
                      <Flag currency={c.ToCurrency} />
                      <span>{bankAccount}</span>
                    </span>
                  ) : (
                    "-"
                  )
                }
              />
            )}
          </div>
          <DetailsField k="Note" v={note || "-"} />
        </div>
      </DetailsCard>

      {showLocation && (
        <DetailsCard title={locationTitle(loc?.Kind)}>
          <div className="bn-dgrid bn-dgrid-loc">
            {(address || !place) && (
              <DetailsField
                k="Selected location"
                v={
                  <>
                    {address || "—"}
                    {address && place && (
                      <>
                        <span className="bn-ddot">{" • "}</span>
                        <HoursMapLink place={place} />
                      </>
                    )}
                  </>
                }
              />
            )}
            <DetailsField k="Contact number" v={contact ? branchPhone(contact) : "—"} />
            {!address && place && <DetailsField k="Hours & Map" v={<HoursMapLink place={place} />} />}
          </div>
        </DetailsCard>
      )}

      <div className="bn-idcard">
        <div className="bn-idcard-head">
          <PiWarningCircle size={24} aria-hidden />
          <b>Bring a government Issued ID</b>
        </div>
        <p>
          Make sure to bring a valid government Issued ID when you get to the location. We need it for identifying you
          before collecting the cash.
        </p>
      </div>
    </div>
  )
}

/** The app's DetailsCard: grey title bar over a light body. */
function DetailsCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bn-dcard">
      <h3>{title}</h3>
      <div className="bn-dcard-body">{children}</div>
    </section>
  )
}

/** The app's DetailsField: grey label, semibold value. */
function DetailsField({ k, v, className }: { k: string; v: ReactNode; className?: string }) {
  return (
    <div className={`bn-dfield${className ? ` ${className}` : ""}`}>
      <small>{k}</small>
      <b>{v}</b>
    </div>
  )
}
