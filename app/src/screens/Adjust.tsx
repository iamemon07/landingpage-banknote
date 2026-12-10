// "Currency Amount Adjustment Required": we don't carry coins, so the customer picks the whole-note amount
// above or below (API create → alignment [round up, round down]).
import { ArrowRight } from "lucide-react"
import { useEffect, useState } from "react"
import type { AlignmentOption, CreateResponse } from "../api/types"
import { money } from "../lib/booking"
import { Btn, CloseX, Flag, Modal } from "../ui"

type Props = {
  open: boolean
  booking: CreateResponse
  options: AlignmentOption[]
  value: string | null
  onApply: (key: string) => void
  onClose: () => void
}

export function Adjust({ open, booking, options, value, onApply, onClose }: Props) {
  const [pick, setPick] = useState(value ?? options[0]?.key ?? "")
  // reset to the saved choice when it opens (keyed on the option keys: the array is rebuilt on every render)
  const keys = options.map((o) => o.key).join("|")
  useEffect(() => {
    if (open) setPick(value ?? options[0]?.key ?? "")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value, keys])

  return (
    <Modal open={open} onClose={onClose} label="Currency Amount Adjustment Required" size="lg">
      <div className="bn-modal-head">
        <h2 className="bn-modal-title bn-modal-title-md">Currency Amount Adjustment Required</h2>
        <CloseX onClick={onClose} />
      </div>
      <p className="bn-modal-text">
        {booking.FromCurrency} {money(booking.FromAmount)} equals to {booking.ToCurrency} {money(booking.ToAmount)}.{" "}
        <b>We don't carry coins</b>. You may proceed with one of these {options.length} options:
      </p>
      <div className="bn-align" role="radiogroup" aria-label="Whole-note amounts">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={pick === o.key}
            className={`bn-align-opt${pick === o.key ? " is-selected" : ""}`}
            onClick={() => setPick(o.key)}
          >
            <span className="bn-radio" aria-hidden />
            <span className="bn-align-box">
              <small>Pay</small>
              <span>
                <Flag currency={o.fromCurrency} /> <em>{o.fromCurrency}</em> <b>{money(o.fromAmount)}</b>
              </span>
            </span>
            <span className="bn-align-arrow" aria-hidden>
              <ArrowRight size={16} />
            </span>
            <span className="bn-align-box">
              <small>Receive</small>
              <span>
                <Flag currency={o.toCurrency} /> <em>{o.toCurrency}</em> <b>{money(o.toAmount)}</b>
              </span>
            </span>
          </button>
        ))}
      </div>
      <div className="bn-modal-actions bn-modal-actions-end bn-adjust-actions">
        <Btn onClick={() => pick && onApply(pick)} disabled={!pick}>
          Apply the Changes
        </Btn>
      </div>
    </Modal>
  )
}
