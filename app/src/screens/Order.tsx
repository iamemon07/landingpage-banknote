// The order page (?ref=RequestId), also where the confirmation email lands:
// "Thanks for submitting your order!", payment instructions, notices, and the booking's details.
import { ArrowLeft, Check, Download, Link2, X } from "lucide-react"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { api, ApiError } from "../api/client"
import type { DetailsResponse, PaymentMethod, TrackingResponse, TrackingStep } from "../api/types"
import { asset, RLBN } from "../config"
import { detailsStatus, money, type StatusView } from "../lib/booking"
import { phoneFromApi } from "../lib/phone"
import { placeFromDetails, type Place } from "../lib/places"
import { orderUrl } from "../lib/handover"
import { SafeHtml } from "../lib/text"
import { Alert, Btn, copyText, CopyButton, HoursMapLink, Notice, OrderSkeleton } from "../ui"

/**
 * Guest "Cancel Payment", "I Have Paid", "Confirmation File" and "Instructions" need guest API routes that don't
 * exist yet (the in-app ones require a login). Shown disabled until then; switch this on when they are added.
 */
const GUEST_ACTIONS_READY = false
const SOON = "Available soon"

const TITLES: Record<StatusView, string> = {
  awaiting_payment: "Thanks for submitting your order!",
  in_review: "We're checking your payment",
  ready: "Your cash is ready for pickup",
  completed: "Your order is complete",
  cancelled: "This booking was cancelled",
  expired: "This booking has expired",
}

const isReference = (name: string, label: string) => /reference|memo/i.test(`${name} ${label}`)
const isCash = (m: PaymentMethod | null) => m === "CASH_PICKUP" || m === "CASH_DELIVERY"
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
  const tone = (n.Type || "Default").toLowerCase() as "info" | "warning" | "error" | "default"
  return (
    <Notice tone={tone} icon={n.Icon} image={n.Image} title={n.Title} aside={n.Subtitle}>
      {n.Description ? <SafeHtml html={n.Description} /> : null}
    </Notice>
  )
}

export function Order({ refId, onNew }: { refId: string; onNew: () => void }) {
  const [d, setD] = useState<DetailsResponse | null>(null)
  const [t, setT] = useState<TrackingResponse | null>(null)
  const [err, setErr] = useState("")
  const [tab, setTab] = useState<"updates" | "details">("updates")
  const [copied, setCopied] = useState<"" | "ok" | "fail">("")

  const load = useCallback(async () => {
    setErr("")
    // The timeline is extra: if it can't load, the page still works from getDetails.
    const [details, tracking] = await Promise.allSettled([api.details(refId), api.tracking(refId)])
    if (details.status === "fulfilled") setD(details.value)
    else setErr((details.reason as ApiError).message)
    setT(tracking.status === "fulfilled" ? tracking.value : null)
  }, [refId])

  useEffect(() => {
    void load()
  }, [load])

  const copyLink = () =>
    void copyText(orderUrl(refId)).then((ok) => {
      setCopied(ok ? "ok" : "fail")
      setTimeout(() => setCopied(""), 2000)
    })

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
  // As in the app: paying in cash shows the timeline right away; other methods show payment instructions until paid.
  const showTimeline = !!t?.steps?.length && !closed && (payCash || !awaiting)
  const showInstructions = awaiting && !showTimeline

  return (
    <div className="bn-order">
      <div className="bn-order-top">
        <a className="bn-round" href={RLBN.home} aria-label="Back to RemitLand">
          <ArrowLeft size={18} />
        </a>
        <h1>Book foreign bank notes</h1>
        <Btn size="sm" onClick={copyLink} title={orderUrl(refId)}>
          <Link2 size={16} /> {copied === "ok" ? "Link copied" : copied === "fail" ? "Copy failed" : "Copy Order Link"}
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
        <Btn variant="soft" size="sm" className="bn-tabs-aside" disabled={!GUEST_ACTIONS_READY} title={GUEST_ACTIONS_READY ? undefined : SOON}>
          <Download size={16} /> Confirmation File
        </Btn>
      </div>

      {tab === "updates" ? (
        <div className="bn-stack">
          {showTimeline && t && (
            <>
              {place && <ConfirmBox id={c.RequestId ?? t.requestId} />}
              <Timeline steps={t.steps} place={place} />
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
                  <Btn variant="soft" size="sm" disabled={!GUEST_ACTIONS_READY} title={GUEST_ACTIONS_READY ? undefined : SOON}>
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
                  return (
                    <div key={row.Name} className={`bn-payfield${ref ? " is-ref" : ""}`}>
                      <small>{row.Label}</small>
                      <div className="bn-payvalue">
                        <b>{row.Value}</b>
                        {row.Copyable && <CopyButton text={row.Value} label={`Copy ${row.Label}`} />}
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

          {!awaiting && !showTimeline && !d.Notices.length && <p className="bn-muted">We'll email you at each step of your order.</p>}
        </div>
      ) : (
        <OrderDetails d={d} place={place} />
      )}

      {showInstructions && (
        <div className="bn-order-actions">
          <Btn variant="danger" disabled={!GUEST_ACTIONS_READY} title={GUEST_ACTIONS_READY ? undefined : SOON}>
            Cancel Payment
          </Btn>
          <span className="bn-spacer" />
          <Btn variant="outline" onClick={() => (window.location.href = RLBN.home)}>
            I'll Pay Later
          </Btn>
          <Btn variant="yellow" disabled={!GUEST_ACTIONS_READY} title={GUEST_ACTIONS_READY ? undefined : SOON}>
            I have Paid
          </Btn>
        </div>
      )}

      {showTimeline && (
        <div className="bn-order-actions">
          {awaiting && c.IsCancelable && (
            <Btn variant="danger" disabled={!GUEST_ACTIONS_READY} title={GUEST_ACTIONS_READY ? undefined : SOON}>
              Cancel Payment
            </Btn>
          )}
          {/* In the app this opens the signed-in support chat; guests get it when a guest channel exists. */}
          <button type="button" className="bn-link bn-report" disabled={!GUEST_ACTIONS_READY} title={GUEST_ACTIONS_READY ? undefined : SOON}>
            Report A Problem
          </button>
        </div>
      )}
    </div>
  )
}

/** Confirmation number: the guest shows it at the branch desk. */
function ConfirmBox({ id }: { id: string }) {
  if (!id) return null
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

/** The publicTracking steps: completed = green check, current = yellow, pending = grey, cancelled = red. */
function Timeline({ steps, place }: { steps: TrackingStep[]; place: Place | null }) {
  return (
    <ol className="bn-timeline">
      {steps.map((s, i) => {
        const next = steps[i + 1]
        return (
          <li key={s.key + i} className={`is-${s.state}`}>
            <span className="bn-tl-dot" aria-hidden>
              {s.state === "completed" ? <Check size={12} strokeWidth={3} /> : s.state === "cancelled" ? <X size={12} strokeWidth={3} /> : null}
            </span>
            {next && <span className={`bn-tl-line${s.state === "completed" && next.state !== "pending" ? " is-solid" : ""}`} aria-hidden />}
            <div className="bn-tl-body">
              <div className="bn-tl-head">
                <b>{s.label}</b>
                {s.state === "completed" && s.timestamp && <small>{stepDate(s.timestamp)}</small>}
                {s.action &&
                  (place ? (
                    <HoursMapLink place={place} />
                  ) : (
                    <a className="bn-maplink" href={s.action.url} target="_blank" rel="noopener">
                      {s.action.label || "Hours & Map"}
                    </a>
                  ))}
              </div>
              {s.description && s.state !== "pending" && <p>{s.description}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** "Wednesday, 20 Jan 2026 • 20:30" */
function requestDate(iso: string | null): string {
  if (!iso) return "—"
  const t = new Date(iso)
  if (Number.isNaN(t.getTime())) return iso
  const day = t.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" }).replace(/^(\w+) /, "$1, ")
  const time = t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })
  return `${day} • ${time}`
}

function OrderDetails({ d, place }: { d: DetailsResponse; place: Place | null }) {
  const c = d.ConversionDetails
  const r = d.ReceiverDetails
  const loc = d.LocationDetails
  return (
    <div className="bn-stack">
      {c.RequestId && loc && <ConfirmBox id={c.RequestId} />}

      <GridCard title="Conversion Details">
        <Cell k="You pay" v={`${c.FromCurrency} ${money(c.FromAmount)}`} big />
        <Cell k="You get" v={`${c.ToCurrency} ${money(c.ToAmount)}`} big />
        <Cell k="Exchange rate" v={c.CalculatedRate} />
        <Cell k="Request date" v={requestDate(c.RequestDate)} />
        <Cell k="Paying method" v={c.PayingMethodLabel} />
        <Cell k="Receiving method" v={c.ReceivingMethodLabel} />
        <Cell k="Purpose of transaction" v={c.PurposeOfTransaction} />
        <Cell k="Source of funds" v={c.SourceOfFund} />
      </GridCard>

      <GridCard title="Receiver Details">
        <Cell k="Name" v={r.FullName} />
        <Cell k="Phone number" v={phoneFromApi(r.PhoneNumber)} />
        <Cell k="Email address" v={r.Email} />
        <Cell k="Bank account" v={r.BankAccount} />
        <Cell k="Bank country" v={r.BankAccountCountry} />
        <Cell k="Pickup timing" v={r.PickupTimingInstruction} wide />
      </GridCard>

      {loc && (
        <GridCard title="Location details">
          <Cell
            k="Selected location"
            wide
            v={
              <>
                {loc.Label ?? loc.Value}
                {loc.Address && (
                  <small className="bn-cell-sub">
                    {loc.Address}
                    {place && (
                      <>
                        {" • "}
                        <HoursMapLink place={place} />
                      </>
                    )}
                  </small>
                )}
              </>
            }
          />
          <Cell k="Contact number" v={phoneFromApi(loc.BranchContact)} />
        </GridCard>
      )}

      {loc && (
        <Notice tone="warning" icon="Warning" title="Bring a valid ID Card">
          Please bring a valid government-issued photo ID with you when you visit the location.
        </Notice>
      )}
    </div>
  )
}

function GridCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bn-gcard">
      <h3>{title}</h3>
      <div className="bn-gcard-grid">{children}</div>
    </section>
  )
}

function Cell({ k, v, big, wide }: { k: string; v: ReactNode; big?: boolean; wide?: boolean }) {
  if (v == null || v === "") return null
  return (
    <div className={`bn-payfield${wide ? " is-wide" : ""}`}>
      <small>{k}</small>
      <b className={big ? "bn-big" : undefined}>{v}</b>
    </div>
  )
}
