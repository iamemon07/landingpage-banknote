// "Book Transaction": lock the rate for 30 minutes (POST book → API create).
// From the calculator with lock=1 the website already asked, so it books straight away.
// Opened without an amount (a direct visit), the modal also asks for the currencies and amount.
import { useEffect, useMemo, useState } from "react"
import { api, ApiError } from "../api/client"
import type { CreateResponse, ExchangePair } from "../api/types"
import { RLBN } from "../config"
import { cadAmountFor, findQuote, foreignAmountFor, money } from "../lib/booking"
import { Alert, BookingSkeleton, Btn, Loading, Modal, Page, TextInput } from "../ui"

type Props = {
  initial: { from: string; to: string; amount: number; lock: boolean }
  /** rate: the pair leg's ExchangeRateCalculated as sent, for the exchange-rate line */
  onBooked: (c: CreateResponse, rate: string) => void
}

export function Lock({ initial, onBooked }: Props) {
  const [pairs, setPairs] = useState<ExchangePair[] | null>(null)
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount) : "")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  // pending: waiting for rates before booking on its own; running: that booking is under way
  const [auto, setAuto] = useState<"pending" | "running" | "off">(initial.lock && initial.amount > 0 ? "pending" : "off")
  const askAmount = !(initial.amount > 0)

  useEffect(() => {
    api.pairs().then(setPairs, (e: ApiError) => setErr(e.message))
  }, [])

  const currencies = useMemo(() => {
    const set = new Set<string>()
    for (const p of pairs ?? []) p.Conversion.toUpperCase().split("/").forEach((c) => set.add(c))
    return [...set].sort()
  }, [pairs])

  const quote = pairs ? findQuote(pairs, from, to) : null
  const value = Number(amount)
  const foreign = quote && value > 0 ? foreignAmountFor(quote, value) : 0
  const cad = quote && foreign ? cadAmountFor(quote, foreign) : 0
  const overLimit = cad > RLBN.limitCad
  const unavailable = !!pairs && !quote

  async function lock() {
    if (!quote || !foreign || overLimit) return
    setBusy(true)
    setErr("")
    try {
      onBooked(await api.book(from, to, foreign), quote.rateSent)
    } catch (e) {
      setAuto("off")
      setErr((e as ApiError).message)
      setBusy(false)
    }
  }

  useEffect(() => {
    if (auto !== "pending" || !pairs) return
    if (quote && foreign && !overLimit) {
      setAuto("running")
      void lock()
    } else {
      setAuto("off") // the handed-over amount can't be booked: show the modal with the reason
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairs])

  const leave = () => {
    window.location.href = RLBN.home
  }

  if (auto !== "off" && !err) {
    return (
      <Page login wide>
        <BookingSkeleton label="Locking your rate…" />
      </Page>
    )
  }

  return (
    <Page>
      <Modal open label="Book Transaction" size="md" onClose={leave}>
        <h2 className="bn-modal-title">Book Transaction</h2>
        <p className="bn-modal-lead">
          We will lock the exchange rate for you for <b>the next 30min</b> for you to complete the process. Please follow the
          steps.
        </p>

        {askAmount && pairs && (
          <div className="bn-grid-3">
            <label className="bn-native">
              <span>You send</span>
              <select value={from} onChange={(e) => setFrom(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="bn-native">
              <span>They receive</span>
              <select value={to} onChange={(e) => setTo(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <TextInput label={`Amount (${from})`} inputMode="decimal" value={amount} onChange={(v) => setAmount(v.replace(/[^0-9.]/g, ""))} />
          </div>
        )}

        {!pairs && !err && <Loading text="Loading today's rates…" />}
        {unavailable && <Alert>This currency pair isn't available for online booking right now.</Alert>}
        {overLimit && (
          <Alert tone="info">
            Online bookings are up to CAD {money(RLBN.limitCad)}. For a larger amount, <a href={RLBN.signup}>create an account</a>{" "}
            or <a href={RLBN.branch}>visit the branch</a>.
          </Alert>
        )}
        <Alert>{err}</Alert>

        <div className="bn-modal-actions">
          <Btn variant="outline" onClick={leave}>
            Cancel
          </Btn>
          <Btn onClick={lock} busy={busy} disabled={!quote || !foreign || overLimit}>
            Lock Rate &amp; Proceed
          </Btn>
        </div>
      </Modal>
    </Page>
  )
}
