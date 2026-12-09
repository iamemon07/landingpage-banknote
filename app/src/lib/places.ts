// A branch for the "Hours & Map" popup, from a pickupLocation option (create) or getDetails.LocationDetails.
// Hours follow the app's mapPickupAvailableHours: Saturday first, missing or "closed" days shown as Closed.
import type { DetailsResponse, FieldOption } from "../api/types"

export type Place = {
  label: string
  address: string | null
  phone: string | null
  mapsUrl: string | null
  location: string | null // "lat,lng"
  note: string | null
  hours: Array<{ day: string; hours: string; closed: boolean }>
}

const DAYS = ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday"]
const cap = (d: string) => d.replace(/^./, (c) => c.toUpperCase())

function entries(available: unknown): Array<Record<string, string>> {
  let v = available
  if (typeof v === "string") {
    try {
      v = JSON.parse(v)
    } catch {
      return []
    }
  }
  if (Array.isArray(v)) return v.filter((e) => e && typeof e === "object") as Array<Record<string, string>>
  if (v && typeof v === "object") return [v as Record<string, string>]
  return []
}

export function openingHours(available: unknown): Place["hours"] {
  const byDay = new Map<string, string>()
  for (const e of entries(available)) {
    for (const [day, hours] of Object.entries(e)) {
      const k = day.trim().toLowerCase()
      if (k) byDay.set(k, String(hours ?? "").trim())
    }
  }
  if (!byDay.size) return []
  const row = (day: string, h: string) => {
    const closed = !h || /closed/i.test(h)
    return { day: cap(day), hours: closed ? "Closed" : h, closed }
  }
  const out = DAYS.map((d) => {
    const h = byDay.get(d) ?? ""
    byDay.delete(d)
    return row(d, h)
  })
  for (const [d, h] of byDay) out.push(row(d, h))
  return out
}

const mapsSearch = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`

export function placeFromOption(o: FieldOption | null | undefined): Place | null {
  if (!o) return null
  const label = o.label?.trim() || o.value
  const address = o.address?.trim() || null
  return {
    label,
    address,
    phone: o.tel?.trim() || null,
    mapsUrl: o.googleMapsUrl?.trim() || mapsSearch([label, address].filter(Boolean).join(", ")),
    location: o.location?.trim() || null,
    note: o.hoursNote?.trim() || null,
    hours: openingHours(o.available),
  }
}

export function placeFromDetails(l: DetailsResponse["LocationDetails"]): Place | null {
  if (!l) return null
  const label = (l.Label ?? l.Value ?? "").trim() || "Selected location"
  const address = l.Address?.trim() || null
  return {
    label,
    address,
    phone: l.BranchContact?.trim() || null,
    mapsUrl: l.HoursAndMapUrl?.trim() || mapsSearch([label, address].filter(Boolean).join(", ")),
    location: l.Location?.trim() || null,
    note: l.HoursNote?.trim() || null,
    hours: openingHours(l.Available),
  }
}

/** Google Maps embed that needs no API key: by coordinates when known, else by address. */
export function mapEmbedUrl(p: Place): string | null {
  const coords = p.location && /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(p.location) ? p.location.replace(/\s/g, "") : null
  const q = coords ?? [p.label, p.address].filter(Boolean).join(", ")
  return q ? `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=15&output=embed` : null
}
