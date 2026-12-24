// The Pay / Receive card at the top of the booking page.
import { ArrowDownLeft, ArrowUpRight } from "lucide-react"
import type { CreateResponse, Instruction } from "../api/types"
import { instructionFee, money, rateText, receiveAmount } from "../lib/booking"
import { Flag } from "../ui"

/** `fee`: the chosen local instruction; its FEE (if any) is shown on the Fee line. */
export function Summary({ booking, rate, pay, get, fee, onAdjust }: { booking: CreateResponse; rate?: string; pay: number; get: number; fee?: Instruction | null; onAdjust?: () => void }) {
  const feeAmount = instructionFee(fee)
  const from = booking.FromCurrency
  const to = booking.ToCurrency
  // the fee (once a paying method with one is chosen) comes off the payout
  const net = receiveAmount(booking, get, fee)
  return (
    <section className="bn-summary" aria-label="Your exchange">
      <div className="bn-summary-top">
        <div>
          <span className="bn-label">
            <ArrowUpRight size={16} /> Pay
          </span>
          <b className="bn-with-flag">
            <Flag currency={from} />
            {from} {money(pay)}
          </b>
          {/* whole bank notes only: the same "Adjust the amount again" as Review & Submit */}
          {onAdjust && (
            <button type="button" className="bn-summary-adjust" onClick={onAdjust}>
              Adjust the amount again
            </button>
          )}
        </div>
        <div>
          <span className="bn-label">
            <ArrowDownLeft size={16} /> Receive
          </span>
          <b className="bn-with-flag">
            <Flag currency={to} />
            {to} {money(net)}
          </b>
        </div>
      </div>
      <dl className="bn-lines">
        <div>
          <dt>Exchange rate</dt>
          <dd>{rateText(from, to, rate, booking.Rate)}</dd>
        </div>
        <div>
          <dt>Fee</dt>
          <dd>{feeAmount == null ? "0.00" : `${fee?.Currency || booking.ToCurrency} ${money(feeAmount)}`}</dd>
        </div>
        <div className="bn-total">
          <dt>You will get</dt>
          <dd>
            {to} {money(net)}
          </dd>
        </div>
      </dl>
    </section>
  )
}
