// The guest's actions on a submitted booking, as the app's request-process page (FxBookingProcess, Bank Notes):
// "Cancel Payment" (CancelPaymentModal), "I have Paid" with the optional receipt prompt for wire / bill payment,
// "You marked this transaction as paid on …" with "I Have Not Paid", and the receipt upload.
import { FileText, Upload, X } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { RLBN } from "../config"
import { Alert, Btn, CloseX, Dropdown, Modal, TextInput } from "../ui"

// ── Cancel Payment ───────────────────────────────────────────────────────────────────────────────────────────────
/** The app's conversion.fxBooking.cancelPaymentModal.reasonOptions. */
const CANCEL_REASONS = [
  "I found a better way",
  "Changed my mind",
  "Incorrect payment details",
  "Payment amount is incorrect",
  "Other",
]
const OTHER_MAX = 500

export function CancelPaymentModal(props: {
  open: boolean
  busy: boolean
  error: string
  onClose: () => void
  onConfirm: (reason: string) => void
}) {
  const [reason, setReason] = useState("")
  const [other, setOther] = useState("")
  useEffect(() => {
    if (!props.open) {
      setReason("")
      setOther("")
    }
  }, [props.open])

  const isOther = reason === "Other"
  const ready = reason !== "" && (!isOther || other.trim() !== "")
  const close = () => !props.busy && props.onClose()

  return (
    <Modal open={props.open} onClose={close} label="Cancel Payment?" size="leave">
      <CloseX onClick={close} className="bn-leave-x" />
      <h2 className="bn-cancelpay-title">Cancel Payment?</h2>
      <p className="bn-leave-text">You’re about to cancel This payment. Are you sure you want to proceed?</p>
      <Dropdown
        label="Cancellation Reason"
        value={reason}
        options={CANCEL_REASONS.map((r) => ({ value: r, title: r }))}
        onChange={(v) => {
          setReason(v)
          if (v !== "Other") setOther("")
        }}
      />
      {isOther && (
        <TextInput label="Please specify" required maxLength={OTHER_MAX} value={other} onChange={setOther} disabled={props.busy} />
      )}
      <Alert>{props.error}</Alert>
      <div className="bn-cancelpay-actions">
        <a href={RLBN.terms} target="_blank" rel="noopener noreferrer" className="bn-cancelpay-terms">
          Terms &amp; Conditions
        </a>
        <span className="bn-spacer" />
        <Btn variant="outline" onClick={close} disabled={props.busy}>
          Close
        </Btn>
        <Btn variant="red" onClick={() => ready && props.onConfirm(isOther ? other.trim() : reason)} disabled={!ready} busy={props.busy}>
          Cancel Payment
        </Btn>
      </div>
    </Modal>
  )
}

// ── Receipt files ────────────────────────────────────────────────────────────────────────────────────────────────
/** The app's ADD_MONEY_RECEIPT_ACCEPT_TYPES ("PDF, DOCX, JPG, PNG"); the back-end takes 5 files of 10 MB. */
const ACCEPT = ".pdf,.docx,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png"
const MAX_FILES = 5
const MAX_MB = 10
const okType = (f: File) => /\.(pdf|docx|jpe?g|png)$/i.test(f.name)

/** "abc/1712-x1y2-guest-banknote-receipt.pdf" → "receipt.pdf" */
const savedName = (key: string) => {
  const last = key.split("/").pop() ?? key
  return last.replace(/^\d+-[a-z0-9]+-guest-banknote-/i, "")
}

/** Pick files (click or drop): already uploaded ones listed above, new ones with a remove button. */
export function ReceiptPicker(props: { files: File[]; saved: string[]; disabled?: boolean; onChange: (files: File[]) => void; onError: (msg: string) => void }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  function add(list: FileList | null) {
    if (!list?.length) return
    const next = [...props.files]
    for (const f of Array.from(list)) {
      if (!okType(f)) return props.onError("Please upload a PDF, DOCX, JPG or PNG file.")
      if (f.size > MAX_MB * 1024 * 1024) return props.onError(`Each file can be up to ${MAX_MB} MB.`)
      if (!next.some((n) => n.name === f.name && n.size === f.size)) next.push(f)
    }
    if (next.length > MAX_FILES) return props.onError(`You can upload up to ${MAX_FILES} files at a time.`)
    props.onError("")
    props.onChange(next)
  }

  return (
    <div className="bn-receipts">
      {props.saved.length > 0 && (
        <ul className="bn-receipt-list" aria-label="Uploaded receipts">
          {props.saved.map((k) => (
            <li key={k} className="is-saved">
              <FileText size={16} aria-hidden /> <span>{savedName(k)}</span>
            </li>
          ))}
        </ul>
      )}
      {props.files.length > 0 && (
        <ul className="bn-receipt-list" aria-label="Files to upload">
          {props.files.map((f) => (
            <li key={f.name + f.size}>
              <FileText size={16} aria-hidden /> <span>{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => props.onChange(props.files.filter((x) => x !== f))} disabled={props.disabled}>
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label
        htmlFor={id}
        className={`bn-drop-zone${over ? " is-over" : ""}${props.disabled ? " is-disabled" : ""}`}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          if (!props.disabled) add(e.dataTransfer.files)
        }}
      >
        <Upload size={20} aria-hidden />
        <b>{props.saved.length || props.files.length ? "Upload new files" : "Upload Files"}</b>
        <small>PDF, DOCX, JPG, PNG · up to {MAX_MB} MB</small>
        <input
          ref={input}
          id={id}
          type="file"
          multiple
          accept={ACCEPT}
          disabled={props.disabled}
          onChange={(e) => {
            add(e.target.files)
            if (input.current) input.current.value = ""
          }}
        />
      </label>
    </div>
  )
}

/** "Do you have a receipt to upload?" — opened by "I have Paid" when paying by wire or bill payment. */
export function ReceiptPromptModal(props: {
  open: boolean
  busy: boolean
  saved: string[]
  error: string
  onError: (msg: string) => void
  onClose: () => void
  onSkip: () => void
  onUpload: (files: File[]) => void
}) {
  const [files, setFiles] = useState<File[]>([])
  useEffect(() => {
    if (props.open) setFiles([])
  }, [props.open])
  const close = () => !props.busy && props.onClose()

  return (
    <Modal open={props.open} onClose={close} label="Do you have a receipt to upload?" size="lg">
      <div className="bn-modal-head">
        <div>
          <h2 className="bn-modal-title bn-modal-title-sm">Do you have a receipt to upload?</h2>
          <p className="bn-receipt-lead">You may now upload the payment receipt. This can speed up the approval process.</p>
        </div>
        <CloseX onClick={close} />
      </div>
      <ReceiptPicker files={files} saved={props.saved} disabled={props.busy} onChange={setFiles} onError={props.onError} />
      <Alert>{props.error}</Alert>
      <div className="bn-modal-actions bn-receipt-actions">
        <Btn variant="outline" onClick={props.onSkip} disabled={props.busy}>
          Proceed without a receipt
        </Btn>
        <Btn variant="yellow" onClick={() => props.onUpload(files)} disabled={!files.length} busy={props.busy}>
          Upload receipt &amp; Proceed
        </Btn>
      </div>
    </Modal>
  )
}

/** "You marked this transaction as paid on December 10 at 14:05" (the app's formatMarkedAsPaidDate). */
export function markedPaidText(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const day = d.toLocaleDateString("en-US", { month: "long", day: "numeric" })
  const time = d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })
  return `You marked this transaction as paid on ${day} at ${time}`
}
