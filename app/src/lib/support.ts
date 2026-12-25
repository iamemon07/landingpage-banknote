// "Report A Problem": opens the ClientServe chat as the app's openClientServeReportProblem (Front-end lib/clientServe.ts)
// does for bank notes. public/clientserve.js loads the embed (the app's loader); this sets the same stable page path
// and prefill. Guests have no RemitLand user id, so the app's setAuth step (identity + extras) is skipped, as the app
// itself skips it without a signed-in profile; the request ID travels in the prefilled message.

declare global {
  interface Window {
    __CS_PAGE_PATH__?: string
    ClientServe?: {
      q: unknown[]
      setAuth: (auth: Record<string, unknown>) => void
      clearAuth: () => void
      open: (opts?: { text?: string }) => void
      close: () => void
    }
  }
}

/** The app's REPORT_PROBLEM_PAGE["bank-notes"]: the embed reads this instead of the real route. */
const REPORT_PROBLEM_PAGE = "/bank-notes/report-a-problem"

/** The app's reportProblemPrefill. */
function reportProblemPrefill(requestId: string) {
  if (requestId) return `I'd like to report a problem with my transaction request (ID: ${requestId})`
  return "I'd like to report a problem with my bank notes order"
}

/** Tells the embed the page path changed (it also polls every second). */
function notifyPageChange() {
  window.dispatchEvent(new Event("cs:locationchange"))
}

/** Clears the report-a-problem page path so the chat reports the real path again (on leaving the order page). */
export function clearClientServePagePath() {
  if (window.__CS_PAGE_PATH__ === undefined) return
  delete window.__CS_PAGE_PATH__
  notifyPageChange()
}

/** The app's openClientServeContactUs: the chat with an empty input; without the chat, the branch page. */
export function openContactUs(fallbackUrl: string) {
  clearClientServePagePath()
  const cs = window.ClientServe
  if (cs) cs.open()
  else window.location.href = fallbackUrl
}

/** Opens the chat with the report-a-problem context and a prefilled message; never auto-sends. */
export function openReportProblem(requestId: string | null | undefined) {
  const cs = window.ClientServe
  if (!cs) return
  window.__CS_PAGE_PATH__ = REPORT_PROBLEM_PAGE
  notifyPageChange()
  cs.open({ text: reportProblemPrefill(String(requestId ?? "").trim()) })
}
