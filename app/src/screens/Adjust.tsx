// "Adjust the amount": we only handle whole bank notes, so the customer picks the whole-note amount
// closest to the exact one, or the other side of it (API create → alignment [round up, round down]).
// required (opened right after the rate is locked): a choice must be made, so no ✕, no Escape, no click outside;
// Cancel asks "Cancel Booking?" (leaving goes back to the calculator, staying returns here).
// Otherwise (reopened from Review, a choice already made): ✕, Escape, outside and Cancel just close it.
import { X } from "lucide-react"
import { useEffect, useState } from "react"
import type { AlignmentOption, CreateResponse } from "../api/types"
import { closestChoice, foreignSide, money } from "../lib/booking"
import { Btn, Flag, Modal } from "../ui"

type Props = {
  open: boolean
  booking: CreateResponse
  options: AlignmentOption[]
  value: string | null
  onApply: (key: string) => void
  required: boolean
  onCancel: () => void
}

export function Adjust({ open, booking, options, value, onApply, required, onCancel }: Props) {
  const closest = closestChoice(booking)?.key ?? options[0]?.key ?? ""
  const [pick, setPick] = useState(value ?? closest)
  // reset to the saved choice when it opens (keyed on the option keys: the array is rebuilt on every render)
  const keys = options.map((o) => o.key).join("|")
  useEffect(() => {
    if (open) setPick(value ?? closest)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value, keys])

  const side = foreignSide(booking)
  // the closest amount first, as the design lists it
  const list = [...options].sort((a, b) => Number(b.key === closest) - Number(a.key === closest))

  return (
    <Modal open={open} onClose={required ? undefined : onCancel} label="Adjust the amount" size="lg">
      <div className="bn-adj">
        <div className="bn-adj-head">
          <h2>Adjust the amount</h2>
          {!required && (
            <button type="button" className="bn-adj-x" onClick={onCancel} aria-label="Close">
              <X size={24} />
            </button>
          )}
        </div>
        <p className="bn-adj-text">
          We only {side.payout ? "pay out" : "accept"} whole {side.currency} bank notes, so {side.currency} {money(side.exact)} can’t be{" "}
          paid exactly. Pick the closest amount:
        </p>
        <div className="bn-adj-list" role="radiogroup" aria-label="Whole-note amounts">
          {list.map((o) => (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={pick === o.key}
              className={`bn-adj-opt${pick === o.key ? " is-selected" : ""}`}
              onClick={() => setPick(o.key)}
            >
              <span className="bn-adj-radio" aria-hidden />
              <span className="bn-adj-rows">
                <span>
                  <Flag currency={o.fromCurrency} size={28} /> <em>You pay</em> <b>{o.fromCurrency} {money(o.fromAmount)}</b>
                </span>
                <span>
                  <Flag currency={o.toCurrency} size={28} /> <em>You get</em> <b>{o.toCurrency} {money(o.toAmount)}</b>
                </span>
              </span>
              {o.key === closest && <span className="bn-adj-badge">Closest</span>}
            </button>
          ))}
        </div>
        <div className="bn-adj-actions">
          <Btn variant="outline" onClick={onCancel}>
            Cancel
          </Btn>
          <Btn onClick={() => pick && onApply(pick)} disabled={!pick}>
            Apply the changes
          </Btn>
        </div>
      </div>
    </Modal>
  )
}
