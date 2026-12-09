// The browser talks to WordPress only (plugin routes in includes/rest.php), which forwards to the RemitLand API.
// In Demo mode every call is answered in the browser by ./demo.ts and nothing is sent anywhere.
import { RLBN } from "../config"
import { demo } from "./demo"
import { ApiError, type Route } from "./errors"
import type {
  CreateResponse,
  DetailsResponse,
  EmailExistsResponse,
  ExchangePair,
  SubmitRequest,
  SubmitResponse,
  TrackingResponse,
} from "./types"

export { ApiError }

async function call<T>(route: Route, body?: Record<string, unknown>): Promise<T> {
  if (RLBN.demo) return demo(route, body ?? {}) as Promise<T>

  const isGet = route === "pairs"
  let res: Response
  try {
    res = await fetch(RLBN.api + route, {
      method: isGet ? "GET" : "POST",
      credentials: "same-origin",
      headers: isGet ? undefined : { "Content-Type": "application/json" },
      body: isGet ? undefined : JSON.stringify(body ?? {}),
    })
  } catch {
    throw new ApiError("network", "We couldn't reach RemitLand. Check your connection and try again.")
  }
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

  /** website + elapsed are the bot checks the plugin's submit route expects. */
  submit: (body: SubmitRequest, bot: { website: string; elapsed: number }) =>
    call<SubmitResponse>("submit", { ...body, ...bot }),

  details: (requestId: string) => call<DetailsResponse>("details", { requestId }),

  /** Status timeline (back-end publicTracking). */
  tracking: (requestId: string) => call<TrackingResponse>("tracking", { requestId }),
}
