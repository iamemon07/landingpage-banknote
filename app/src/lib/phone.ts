// Phone numbers with a country picker, like the app's DynamicPhoneNumber (libphonenumber-js).
// The form keeps the country (ISO) and the national digits; the API gets E.164 (+14165551234).
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js"
import { asset } from "../config"

export type PhoneCountry = { iso: CountryCode; name: string; code: string }

const regionName = (() => {
  try {
    const names = new Intl.DisplayNames(["en"], { type: "region" })
    return (iso: string) => names.of(iso) ?? iso
  } catch {
    return (iso: string) => iso
  }
})()

/** Every country libphonenumber knows, Canada and the US first (as in the app's withCanadaFirst). */
export const PHONE_COUNTRIES: PhoneCountry[] = (() => {
  const all = getCountries()
    .map((iso) => ({ iso, name: regionName(iso), code: getCountryCallingCode(iso) as string }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const first = ["CA", "US"].map((iso) => all.find((c) => c.iso === iso)!).filter(Boolean)
  return [...first, ...all.filter((c) => !first.includes(c))]
})()

export const DEFAULT_PHONE_COUNTRY: CountryCode = "CA"

export const isPhoneCountry = (v: string | undefined | null): v is CountryCode =>
  !!v && PHONE_COUNTRIES.some((c) => c.iso === v)

/** Ascension (+247) and Tristan da Cunha (+290) are part of Saint Helena and have no flag file of their own. */
const FLAG_ALIASES: Record<string, string> = { ac: "sh", ta: "sh" }
export const countryFlagUrl = (iso: string) => {
  const code = iso.toLowerCase()
  return asset(`flags/cc/${FLAG_ALIASES[code] ?? code}.svg`)
}

export const callingCode = (iso: CountryCode) => getCountryCallingCode(iso) as string

/** Digits only, without the country code if it was pasted in. */
export function nationalDigits(v: string, iso: CountryCode): string {
  const raw = v.trim()
  if (raw.startsWith("+")) {
    const parsed = parsePhoneNumberFromString(raw, iso)
    if (parsed?.nationalNumber) return String(parsed.nationalNumber)
  }
  return raw.replace(/\D/g, "").slice(0, 15)
}

/** "(416) 555-1234" for Canada, the local format elsewhere, as typed. */
export const formatNational = (digits: string, iso: CountryCode) => (digits ? new AsYouType(iso).input(digits) : "")

/** The app's check (DynamicPhoneNumber): libphonenumber's isValid for the picked country. */
export function phoneOk(digits: string, iso: CountryCode): boolean {
  if (!digits) return false
  const t = new AsYouType(iso)
  t.input(digits)
  return t.isValid()
}

export function phoneE164(digits: string, iso: CountryCode): string {
  return parsePhoneNumberFromString(digits, iso)?.number ?? `+${callingCode(iso)}${digits}`
}

/** "+1 (416) 555-1234" from the form's parts. */
export const phoneLabel = (digits: string, iso: CountryCode) => `+${callingCode(iso)} ${formatNational(digits, iso)}`

/** Same, from an E.164 value the API returns; anything else is shown as it is. */
export function phoneFromApi(v: string | null | undefined): string | null {
  if (!v) return null
  const p = parsePhoneNumberFromString(v)
  if (!p) return v
  // Numbers the metadata can't place (e.g. a 555 test number) still format by calling code.
  const iso = p.country ?? (p.countryCallingCode === "1" ? "CA" : undefined)
  if (!iso) return p.formatInternational()
  return `+${p.countryCallingCode} ${new AsYouType(iso).input(String(p.nationalNumber))}`
}
