# RemitLand Bank Notes (WordPress plugin)

Guest bank-note booking for the website, on the RemitLand API's public banknote endpoints
(back-end PRs #1524, #1525; Jira RL-2790).

```
Calculator (RemitLand Site) ──▶ /book-bank-notes/?from=CAD&to=USD&amount=1000&method=pickup   (this plugin's page)
React app (assets/app.js)  ──▶ /wp-json/remitland-banknotes/v1/<route>                 (includes/rest.php)
WordPress                   ──▶ <API address>/banknote/public/<action>                  (includes/api.php)
```

| Page route (browser → WP) | API action (WP → NestJS) | Notes |
|---|---|---|
| `GET pairs` | `getExchangePairs` | cached 60 s, also used for the CAD limit check |
| `POST book {from,to,foreignAmount}` | `create` | holds the rate 30 min; blocked above the CAD limit |
| `POST email-exists {email}` | `emailExists` | offers sign-in to existing customers |
| `POST submit {…SubmitRequest, website, elapsed}` | `submit` | honeypot + 4 s minimum; only known fields forwarded |
| `POST details {requestId}` | `getDetails` | order link `?ref=<RequestId>` |

## Layout

```
remitland-banknotes.php   plugin header, rls_booking handover, conflict guard with "RemitLand Booking"
includes/settings.php     Settings → RemitLand Bank Notes (on/off, Demo mode, API address, CAD limit, API check)
includes/api.php          server-to-server calls, error mapping, pairs cache, CAD value of a booking
includes/rest.php         the page's routes, input checks, rate limits
includes/page.php         serves /book-bank-notes/, prints window.RLBN, loads assets/ or the Vite dev server
assets/                   BUILD OUTPUT (app.js, app.css) — do not edit
app/                      React + TypeScript source (not shipped in the zip)
  src/api/types.ts        API shapes from back-end/src/banknote/models
  src/api/client.ts       fetch wrapper; Demo mode → src/api/demo.ts
  src/lib/booking.ts      pure logic: rate rule, instruction pick, alignment, submit body, status mapping
  src/lib/handover.ts     calculator query string, order link, booking kept in sessionStorage
  src/screens/            Lock → Details (+ Adjust modal) → Review (+ confirm) → Order, to the Figma flow
  src/ui.tsx, styles.css  shared components and styles (Poppins, scoped under .bn)
  public/                 logo, flags, media (copied to ../assets on build)
```

## Work on it

```bash
cd app
npm install
npm run dev        # http://localhost:5173/?from=CAD&to=USD&amount=1000&method=pickup  (Demo mode, no WordPress)
npm run build      # typecheck + write ../assets/app.js and ../assets/app.css
npm run zip        # build + ../dist/remitland-banknotes-<version>.zip, ready to upload
```

Against a real WordPress with hot reload: add `define( 'RLBN_DEV_SERVER', 'http://localhost:5173' );` to
wp-config.php and keep `npm run dev` running. Remove it before going live.

## Install on dev

1. Deactivate **RemitLand Booking** (same page address). This plugin pauses itself while that one is active.
2. Plugins → Add New → Upload → `dist/remitland-banknotes-<version>.zip` → Activate.
3. Settings → RemitLand Bank Notes: tick **Online booking**. Keep **Demo mode** on to click through with sample data.
4. To use the real API: fill **API address** (e.g. `https://<dev-api-host>/api`), untick Demo mode, Save.
   The page shows "✓ API reachable: N guest pairs" when WordPress can reach it.

## Rules the code follows

- Rate (same as `banknotepublic.service.ts`): Conversion `CAD/USD`, CAD is the reference. Giving CAD uses the
  **Sell** leg, `ForeignAmount = CAD × rate`. Giving foreign uses **Buy**, `CAD = foreign × rate`.
- Receiving methods = `ForeignInstructions`, paying methods = `LocalInstructions` (cards use the API's Title, Description, IconType; inactive = "Coming soon").
- Location = the `pickupLocation` field's `options` (address, googleMapsUrl, hours). Other instruction fields render as inputs/lists;
  first/last name, email and phone fields are filled from the form, saved-bank-account fields are skipped for guests.
- Above the threshold `create` returns `PurposeOfTransaction` / `SourceOfFund` lists: both become required ("Other" asks for text).
- `alignment` is `[round up, round down]`; the chosen `key` is sent as `AlignmentKey`.
- Every bank detail shown comes from `getDetails.PaymentInstructions`; none are written in the site.
- Direction: giving CAD = buying notes (local = how they pay us, foreign = how they get the cash). Giving foreign =
  selling (foreign = cash drop-off at a branch, picked automatically when it is the only one; local = "How would you like
  to receive your money?").
- Guest account details replace the app's saved-account picker (same rule as the app): **E-Transfer** paying →
  `InteracRequestEmail`; **Wire/EFT** receiving CAD → `AccountHolderName`, `BankName`, `AccountNumber` (5–12 digits),
  `InstitutionNumber` (3), `TransitNumber` (5), `Currency` CAD, `Country` Canada. They go first in `FieldValues`
  because the back-end takes the first email-like value as the Interac address.
- Notices render by `Type` with `Icon` (Lightbulb, Info) or `Image` (InteracLogo). `INTERAC_REQUEST_SENT` becomes the
  yellow callout on Updates.

## Open items

- Guest "Cancel Payment", "I have Paid", "Confirmation File" and "Instructions" need guest API routes (the in-app ones
  require a login). They are shown disabled; turn on `GUEST_ACTIONS_READY` in `app/src/screens/Order.tsx` when the
  routes exist.
- The confirmation email must link to this page: `<site>/book-bank-notes/?ref=<RequestId>` (`?requestID=` also works).
- `getDetails` returns guest bank details only as `BankAccount` ("BankName - AccountNumber") and `BankAccountCountry`;
  Institution, Transit and Currency are stored in `FieldValues` but not returned, so the Details tab can't show them.
  Needs a back-end change (Reza) if the design must show them.
- The back-end does not validate guest `FieldValues` against the instruction fields; the page validates them.
- Copy written on our side (not from the API): the cash callout on Updates, "Bring a valid ID Card" text and the
  "bank account under your name" note on Review. Confirm with design.
- Confirm whether RemitLand Site's own switch (`rls_booking_on`) must also be on for the calculator button.
