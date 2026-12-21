// The browser talks to WordPress only (plugin routes in includes/rest.php), which forwards to the RemitLand API.
// In Demo mode every call is answered in the browser by ./demo.ts and nothing is sent anywhere.
import { RLBN } from "../config"
import { demo, demoFile } from "./demo"
import { ApiError, type Route } from "./errors"
import type {
  BankNameLookupResponse,
  CreateResponse,
  DetailsResponse,
  EmailExistsResponse,
  ExchangePair,
  SubmitRequest,
  SubmitResponse,
  TrackingResponse,
} from "./types"

export { ApiError }

async function call<T>(route: Route, body?: Record<string, unknown> | FormData): Promise<T> {
  if (RLBN.demo) {
    const b = body instanceof FormData ? { requestId: body.get("requestId"), files: body.getAll("files[]") } : body
    return demo(route, b ?? {}) as Promise<T>
  }

  const isGet = route === "pairs"
  const isForm = body instanceof FormData
  let res: Response
  try {
    res = await fetch(RLBN.api + route, {
      method: isGet ? "GET" : "POST",
      credentials: "same-origin",
      headers: isGet || isForm ? undefined : { "Content-Type": "application/json" },
      body: isGet ? undefined : isForm ? body : JSON.stringify(body ?? {}),
    })
  } catch {
    throw new ApiError("network", "We couldn't reach RemitLand. Check your connection and try again.")
  }
  return answer<T>(res)
}

async function answer<T>(res: Response): Promise<T> {
  const json = (await res.json().catch(() => null)) as
    | { ok?: boolean; data?: T; code?: string; message?: string }
    | null
  if (!res.ok || !json?.ok) {
    throw new ApiError(json?.code ?? "unavailable", json?.message ?? "Booking is temporarily unavailable.", res.status)
  }
  return json.data as T
}

export const api = {
  pairs: () => call<ExchangePair[]>("pairs"),

  /** Books for 30 minutes at guest rates. foreignAmount is in the non-CAD currency (see lib/booking.ts). */
  book: (from: string, to: string, foreignAmount: number) =>
    call<CreateResponse>("book", { from, to, foreignAmount }),

  emailExists: (email: string) => call<EmailExistsResponse>("email-exists", { email }),

  /** Bank name for a Canadian 3-digit institution number (transit optional; it does not pick the bank). */
  bankName: (institutionNumber: string, transitNumber = "") =>
    call<BankNameLookupResponse>("bank-name", { institutionNumber, transitNumber }),

  /** website + elapsed are the bot checks the plugin's submit route expects. */
  submit: (body: SubmitRequest, bot: { website: string; elapsed: number }) =>
    call<SubmitResponse>("submit", { ...body, ...bot }),

  details: (requestId: string) => call<DetailsResponse>("details", { requestId }),

  /** Status timeline (back-end publicTracking). */
  tracking: (requestId: string) => call<TrackingResponse>("tracking", { requestId }),

  // ── After submitting (the app's same actions, as a guest) ──
  /** "I have Paid"; the time is set by the server. */
  markPaid: (requestId: string) => call<{ userMarkedPaid: string; message: string }>("mark-paid", { requestId }),
  /** "I Have Not Paid". */
  clearPaid: (requestId: string) => call<{ message: string }>("clear-paid", { requestId }),
  /** "Cancel Payment" with the reason picked or typed. */
  cancel: (requestId: string, reason: string) => call<{ message: string }>("cancel", { requestId, reason }),
  /** Payment receipts: PDF, DOCX, JPG or PNG, up to 5 files of 10 MB. */
  uploadReceipts: (requestId: string, files: File[]) => {
    const form = new FormData()
    form.append("requestId", requestId)
    for (const f of files) form.append("files[]", f, f.name)
    return call<{ receipt: string; message: string }>("receipts", form)
  },
  /** Saves one of the booking's PDFs: the payment Instructions or the signed Receipt (as in the app; no Confirmation File for bank notes). */
  downloadFile: (requestId: string, kind: FileKind) => downloadFile(requestId, kind),
}

export type FileKind = "instructions" | "receipt"
const FILE_NAMES: Record<FileKind, string> = { instructions: "Instructions", receipt: "Receipt" }

async function downloadFile(requestId: string, kind: FileKind): Promise<void> {
  let blob: Blob
  if (RLBN.demo) {
    blob = await demoFile(requestId, kind)
  } else {
    let res: Response
    try {
      res = await fetch(`${RLBN.api}file?requestId=${encodeURIComponent(requestId)}&kind=${kind}`, { credentials: "same-origin" })
    } catch {
      throw new ApiError("network", "We couldn't reach RemitLand. Check your connection and try again.")
    }
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("application/pdf")) {
      await answer<unknown>(res) // throws the route's own message
      throw new ApiError("unavailable", "The file is temporarily unavailable.", res.status)
    }
    blob = await res.blob()
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `RemitLand-${FILE_NAMES[kind]}-${requestId}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
