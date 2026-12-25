=== RemitLand Bank Notes ===
Requires at least: 6.4
Requires PHP: 7.4
Stable tag: 1.9.4
License: Proprietary

Book foreign bank notes from the website without an account, connected to the RemitLand API's guest banknote endpoints.

== Description ==

* Serves /book-bank-notes/ (own page, no theme, noindex).
* Answers the rls_booking filter, so the RemitLand Site calculators show "Create booking" and hand over
  /book-bank-notes/?from=CAD&to=USD&amount=1000&rate=0.7092&method=pickup
  (the calculator's Pickup button; this page asks "Place an Order", then picks Cash Pickup for the customer)
* The browser only calls this plugin's routes (wp-json/remitland-banknotes/v1/...). WordPress forwards them to
  <API address>/banknote/public/{getExchangePairs,create,emailExists,submit,getDetails}.
* Settings → RemitLand Bank Notes: on/off, Demo mode, API address (or RLBN_API_BASE in wp-config.php), CAD limit.
* Do not run together with "RemitLand Booking": both serve /book-bank-notes/. This plugin pauses itself if that one is active.

== Changelog ==

= 1.9.4 =
* Removed the "Largest booking (CAD)" setting and its CAD cap. The amount limits come only from the API: each pair's BaseMinAmount / BaseMaxAmount (getExchangePairs), checked on the page before the rate is locked and again on the server, as in the app.

= 1.9.3 =
* New setting: App address (or RLBN_APP_URL in wp-config.php). Log in and Sign up go to <address>/auth/sign-in and /auth/sign-up instead of a built-in address; RemitLand Site uses it for Sign In and Open Account too. Empty: they go to the Contact page.
* A setting given in wp-config.php (API address, App address) no longer clears the saved value when Settings are saved.

= 1.9.2 =
* Place an Order: the pair's minimum and maximum (BaseMinAmount / BaseMaxAmount from getExchangePairs, the public API) are checked on the foreign amount before the rate is locked, as in the app: "Minimum amount is USD 502.00." or "To book amounts over USD 10,000.00, please contact us." in red, and Lock Rate & Proceed stays off. The server checks the same before asking the API.

= 1.9.1 =
* Payment and receiving methods: the Min / Max is now checked in the method's own currency, as the back-end does at submit. When buying, the ways to pay us use the CAD amount you pay ("Minimum CAD 100.00"), not the foreign amount you get. Before, a CAD 109.40 order for USD 70.00 was blocked with "Minimum USD 100.00".

= 1.9.0 =
* Booking page: once the rate is locked, the address names the booking: /book-bank-notes/?booking=<RequestId> (still no amount, rate or currencies). It only identifies the booking; a refresh restores it from this tab, and another booking's link doesn't restore this one. Starting over after the lock ends clears it.

= 1.8.9 =
* Booking page: once the rate is locked, the address is plain /book-bank-notes/ (no amount, rate or currencies in the URL). A refresh still restores the booking from this tab; a new lock after the 30 minutes is prefilled with the same amount.

= 1.8.8 =
* Booking page: a method outside its Min / Max now looks like the app's card: grey "Not available for this amount (Maximum USD 1,000.00)" in place of its description, no fee line, no red text.

= 1.8.7 =
* Booking page: a payment / receiving method whose Min or Max (from create) the foreign amount falls outside is now disabled and can't be picked, with "Not available for this amount (Maximum USD 1,000.00)" on it. Checked against the amount after the whole-note choice, as the back-end does on submit; a method already picked is unpicked if a new amount no longer fits. Methods without Min / Max stay selectable.

= 1.8.6 =
* Order page, Updates: step descriptions now render the back-end's basic HTML (<b>, <br>, links…) through the same safe filter as the notices, so "Payout Processed" shows the arrival time in bold instead of a literal "<b>" tag.

= 1.8.5 =
* Order page, Receiver Details: Bank account now spans the full width under Receiver's name and Note, so the bank name and masked account number stay on one line.

= 1.8.4 =
* No fee now reads "0.00" everywhere, without a currency: Review & Submit showed "0", the order page showed "CAD 0.00". A real fee still shows its currency, e.g. "CAD 40.00".

= 1.8.3 =
* "You get" now shows the amount after the fee, since the fee comes off the payout (e.g. CAD 1,309.50 - CAD 40.00 = CAD 1,269.50):
  * Order page, Details tab: uses ReceiveAmount from the API (ToAmount when an older API leaves it out).
  * Booking page (Receive / You will get) and Review & Submit (You get): deduct the chosen paying method's fee. What is sent on submit is unchanged.

= 1.8.2 =
* Order page, Details tab: the Fee is now always shown in CAD (the local currency), on either side of the exchange. It showed the receiving currency before, e.g. "USD 0.00" on a CAD to USD order.

= 1.8.1 =
* Order page, Details tab: Request date is back in the left column (under Paying method); Purpose, when given, moves to the right column under Receiving method, so both columns stay even.

= 1.8.0 =
* Booking page: above the CAD limit, Purpose of transaction and Source of funds now come right after the location, above the note and before "How would you like to pay us?". The payment options show once they are filled in.
* Order page, Details tab: Conversion Details now shows the Fee (as stored on the order), beside the exchange rate.

= 1.7.0 =
* "Place an Order" (lock the rate for 30 minutes) now opens on this page, not on the website: the calculator's Pickup button sends the amount here with method=pickup, and Lock Rate & Proceed books from here. Cancel goes back to the calculator.
* Cash Pickup is picked as the Receiving method for the customer when they came from Pickup (after the whole-note amount is chosen). Any other way in still starts with an empty Receiving method.
* Older links with lock=1 still lock the rate straight away.

= 1.6.0 =
* Booking pages: new photo beside the booking form (RemitLand retail branch counter).
* Images now load with the plugin version in the URL, so each release replaces images browsers and CDNs have cached.

= 1.5.2 =
* Review page (Local Bank Payment): removed the "Filled in from the Institution Number" hover hint on the read-only Bank Name.

= 1.5.1 =
* Review page (Local Bank Payment): a Bank Name filled in from the Institution Number now shows in full colour instead of faded, so it no longer looks empty. It is still read-only.

= 1.5.0 =
* Review page (Local Bank Payment): Bank Name is filled in from the 3-digit Institution Number and is read-only once matched. It covers every institution number in the Payments Canada directory (dated 2026-12-18).
* Review page: when the Institution Number is not known, is a credit-union group number (for example 815 Desjardins), or the lookup fails, Bank Name stays open for the guest to type. A name filled in earlier is cleared when the Institution Number changes.
* Demo mode: sample institution numbers include a credit-union group (815) to show the open Bank Name field.
* Details page: when the customer receives CAD, a payment option with a fee shows it (for example "Fee: CAD 5.00"). The fee comes from the booking (FEE on local, non-cash options); a 0 fee is not shown.
* Details summary and Review page: the Fee line shows the chosen option's fee instead of a fixed 0.

= 1.3.0 =
* Details page: the "Create Booking" button now reads "Place an order".
* Review page: removed the Interac logo from the blue "This money must come from your account" notice.
* Order page: removed the "Check your inbox" popup shown after submitting an order.
* Review page (Local Bank Payment): bank fields reordered to Institution Number | Bank Transit Number, then Bank Account Number | Bank Name.

= 1.1.2 =
* Review page: the Interac email field now starts empty and is no longer filled from the contact email or by browser autofill; the guest types it.
* Order page: the "This reference is needed to be included as part of the payment." note under the reference is now bold.

= 1.1.1 =
* Order page: removed the round back-arrow button next to the "Book foreign bank notes" heading.

= 1.1.0 =
* Order page: the popup shown after submitting an order is now "Check your inbox" (order details and payment instructions were emailed) with a single "Okay, got it" button, replacing "Copy the order link".

= 1.0.1 =
* Order page: the completed pickup step ("Cash Paid") no longer shows the "Hours & Map" link; the cash is already picked up.

= 1.0.0 =
* Order page: the confirmation number box no longer jumps when switching between the Updates and Details tabs.

= 0.8.2 =
* Order page: "Payment Receipt" sits on the left, under the last timeline step (e.g. "Cash Paid"), as in the app.

= 0.8.1 =
* Version number only: no changes since 0.8.0.

= 0.8.0 =
* Booking page: "Adjust the amount again" under the Pay amount, the same whole-note popup as Review & Submit.
* Browser autofill / picked suggestions now run the same checks as typing: the email account lookup and the field validation (phone, email, names) fire for fields the browser filled, without the guest having to click into and out of them.
* Interac logo: no longer rounded by our CSS, so its white keyline is never trimmed at the corners (notice, Review tile, Interac email field). The trademark shows exactly as supplied.
* Order page: the title is always "Thanks for submitting your order!" while the order is open (paid, funded, ready, completed); "We're checking your payment", "Your cash is ready for pickup" and "Your order is complete" (not in the design) are gone.
* Order page: "You marked this transaction as paid on …" goes away once funding is done, as in the design.
* Order page, Details tab: Receiver Details and the location card always show for every paying method (E-Transfer included) and status (cancelled, expired); a value the API leaves out shows "—" instead of the card disappearing.

= 0.7.4 =
* Version number only: no changes since 0.7.3.

= 0.7.3 =
* Receipt upload: the file pills are a little greyer (#EEEEEE instead of #F5F5F5) so they show better on the page.

= 0.7.2 =
* Support chat: the launcher circle keeps its avatar photo while the chat is open (the chat script otherwise turns it into a dark circle with an arrow); clicking it still minimizes the chat.
* Receipt upload: the box is transparent again (no light fill); the file chips are #F5F5F5.

= 0.7.1 =
* Dropdowns (Receiving method, Location, lists): opening the menu highlights the chosen option, or else the first one that can be chosen, as the app's select; the mouse and the arrow keys move the highlight, Enter picks it.
* "Coming soon" options are more faded: greyed and at half opacity, as in the app.

= 0.7.0 =
* Receipt upload: the box takes the app's page colour (#FAFAFA), so the file chips stand out as in the app; chip text sizes as the app's UploadFiles.
* Interac logo: drawn as the app draws it (a fixed box, the whole logo fitted inside), so it is never cut off: payment cards, Review's paying method, the Interac email field and the "This money must come from your account" notice (the app's 96×80 logo box).
* Fields: a browser autofill suggestion no longer shows on top of the placeholder; the placeholder hides while the suggestion is previewed, as in the app.
* Receiving method menu: "Coming soon" options are greyed out (icon, title, text and pill), as the design and the app.
* Order page: the confirmation number shows above the timeline for every order; the timeline shows every step the API sends, with the app's rules for dates, descriptions and the Hours & Map link.
* Order page, Details tab: rebuilt after the app's BankNotesDetailsPanel. Conversion Details, Receiver Details (name, bank account when cash goes to a bank account, note), the location card titled by kind and "Bring a government Issued ID" always show, for every paying method (E-Transfer included) and status.

= 0.6.9 =
* Order page: "Report A Problem" is back, opening the ClientServe support chat as in the app: the chat opens with "I'd like to report a problem with my transaction request (ID: …)" prefilled (never sent) and the report-a-problem page path. Shown with the tracking timeline only: next to "Cancel Payment" when paying cash, opposite "Submit File" with the receipt upload, otherwise under the timeline; never on the unpaid instructions or the Details tab.
* The page loads the ClientServe chat with the app's own loader (assets/clientserve.js). The chat only appears on domains allowed in ClientServe (Settings → Chatbot): add this site's domain there, or the link does nothing.

= 0.6.8 =
* Order page: the success toast's title is "Successfully" again; after a receipt upload its text is "File uploaded!".

= 0.6.7 =
* Order page: the success toast's title is "Success" (was "Successfully"), for both "File uploaded successfully." and "Order link copied!".

= 0.6.6 =
* Order page: a successful receipt upload shows the green success toast ("Successfully" / "File uploaded successfully.", top right, gone after 5 seconds) instead of the blue card under the upload box.

= 0.6.5 =
* Review & Submit: the cards are 40px narrower (632px, was 672px).
* Review: the Interac logo in "This money must come from your account" lines up on the left with the E-Transfer logo above it (same for the notice on the order page).
* Review: the Interac Request Email field shows the Interac logo instead of the envelope.
* Review: the selected location's address and "Hours & Map" are 12px (was 14px), so they fit on one line.

= 0.6.4 =
* "Adjust the amount" popup stays open after a page reload until an amount is applied (it used to close, leaving the booking without a choice made).

= 0.6.3 =
* "Adjust the amount" popup: smaller radio buttons (22px, was 34px; 20px on phones), as in the design.

= 0.6.2 =
* Booking page: the Pay amount shows its currency flag, like Receive.
* Order page: every payment instruction (beneficiary name and address, bank and trust address, reference) has a copy button, as in the app; "Attention" notes do not.
* Notices follow the app's card: the "!" icon before the title ("This money must come from your account", "Info" notices) and the Interac logo as a large block on the left.
* Receipt upload (popup and page): new files show name, size and ×, and a round "+" adds more, as the app's bank-notes upload.
* Review: the E-Transfer paying method shows the Interac logo as its own rounded tile, with the design's title size.
* Order Details: Location details in two columns (address • Hours & Map | contact number); "Bring a valid ID Card" with the "!" icon, larger type and the design's text.

= 0.6.1 =
* Order page: the "Order link copied!" toast is narrower (340px, was 388px) so it no longer covers the "Copy Order Link" button on common laptop widths.

= 0.6.0 =
* Order page: the round back arrow next to "Book foreign bank notes" is outlined too, with no white fill.

= 0.5.5 =
* Order page: copying the order link (the top "Copy Order Link" button or the popup) shows the app's green success toast at the top right ("Successfully" / "Order link copied!", ✕ to close, gone after 5 seconds). If the browser blocks copying, the link is shown on the page to copy by hand, as before.
* Outlined buttons have no white fill, as in the design: the page background shows through (Details "Cancel", Review "Back", Order page "Cancel Payment" and "I'll Pay Later", and the rest). In popups and on white cards they look the same as before.

= 0.5.4 =
* Review & Submit, bank account: the blue notice matches the design (title "We make the payment only to a bank account under your name", then "Make sure the local bank account details belong to you…").
* Review & Submit: the account fields moved to the top of "Receiver details" (new design): the Interac email (paying or receiving by e-Transfer) and the bank account (First/Last Name, Currency, Country, Bank Name, Account, Institution and Transit Numbers). Same values and checks. The method box and its blue notice stay in the Paying / Receiving method card.
* Order page: right after "Submit Booking", a "Copy the order link" popup. "Copy Order Link" copies the link and closes it; "No need, Thanks", Escape or a click outside close it. It does not show again on a reload or when the order is opened from the email.
* Review & Submit, Selected location: more space (28px, was 16px) between the address and the Change button. "Hours & Map" stays whole and moves to the next line when it no longer fits.
* Booking pages: the form column is a little narrower (up to 600px, was 620px) and the gap to the image wider, closer to the design. Labels such as "Phone Number *" still fit.
* Adjust the amount, when it opens right after the rate is locked: a choice is now required. The ✕ is gone and Escape or a click outside no longer closes it. Cancel asks "Cancel Booking?": "Leave and Cancel" goes back to the page the customer came from (the calculator), "Close" returns to the popup. Reopened from Review & Submit ("Adjust the amount again") it works as before: ✕, Escape, a click outside and Cancel close it and keep the amount already picked.

= 0.5.2 =
* Receipt upload: after Submit File (or "Upload receipt & Proceed"), files no longer show twice for a moment (1 became 2, 2 became 4).
* Order page timeline: "Hours & Map" sits right after the step title (e.g. "Cash Paid • at Toronto DT Branch Hours & Map"), before the date, instead of on its own line.
* Demo mode: a completed order can be previewed.

= 0.5.1 =
* Adjust the amount: new design ("You pay" / "You get" per option, "Closest" badge, Cancel and "Apply the changes"). The amount closest to the exact one is now preselected and listed first (was: round up).
* Order page, cancelled or expired: the timeline stays (Order Submitted, then Order Canceled in red with its date); steps that will never happen are hidden. Headline "Your cash order is canceled!". The cancel / "Payment time expired" notice matches the app (icon, expiry date on the right). The extra blue "This booking has been cancelled." message is gone.
* Receipt upload matches the app: one dashed box with file pills, "Upload new files", and the "PDF, DOCX, JPG, PNG, Less than 10 MB" hint below. Same in the "Do you have a receipt to upload?" popup, which now has space above its buttons.
* Marked as paid: "Thanks for submitting your order!" stays as the headline; "You marked this transaction as paid on …" and "I Have Not Paid" share one row above the upload; "Optional" in gold.
* Cancel Payment popup: the reason list opens over the popup instead of being cut off inside it.

= 0.5.0 =
* Release build of everything up to 0.4.13. No functional changes since 0.4.13.

= 0.4.13 =
* Booking pages: the form column is wider (up to 620px) and the image narrower, so field labels and their required * are no longer cut off (e.g. "Phone Number *").

= 0.4.12 =
* Phone field: the typing cursor in the code pill comes after the flag and "+1", as in the app, not on top of the flag.

= 0.4.11 =
* Flags: a hairline ring around every flag, as in the app, so white or light flags stand apart from their cell.
* Phone field: Ascension (+247) and Tristan da Cunha (+290) show the Saint Helena flag instead of a broken image.

= 0.4.10 =
* Order page: "awaiting payment" now means PendingClient only, exactly as in the app.

= 0.4.9 =
* Order page: the Confirmation File download is removed, matching the app (bank notes offer only Instructions and the Payment Receipt).

= 0.4.8 =
* Order page: guests can Cancel Payment (with a reason), mark "I have Paid" / "I Have Not Paid", upload payment receipts (wire / bill payment, up to 5 files of 10 MB), and download the Instructions and Payment Receipt PDFs. Needs the matching back-end banknote/public routes.
* Order page: "Report A Problem" removed for guests.
* Phone field: the country search is typed inside the +code pill, as in the app.

= 0.4.7 =
* Order page (?ref=): a skeleton of the page while the booking loads, instead of a spinner.
* Buttons (Back, Cancel, Create Booking, Submit Booking, …) are semibold.
* Review: the link reads "Cancel Process".

= 0.4.6 =
* Whole-note popup shows the moment the booking page appears (it was mounted in the outgoing loading screen and only showed after the first keystroke). Popups now live in one lasting container.
* The photo beside the form is a skeleton while the rate is locked, and until it has loaded.

= 0.4.5 =
* Loading: a skeleton of the booking page while the rate is locked, instead of a spinner.
* Phone number: the app's DynamicPhoneNumber (react-select country pill, search in the pill, isValid check and messages).
* Whole-note amounts: the adjustment popup opens once right after the rate is locked (round up preselected), and from Review's "Adjust the amount again".
* Exchange rate: the pair's ExchangeRateCalculated as the API sends it, "FROM 1 = TO rate", as in the app.
* Leaving mid-booking (logo, Log in, links, browser Back) asks "Cancel Booking?" first, with the app's dialog and copy.

= 0.4.4 =
* Review & Submit: tighter spacing between the Receiver details rows.

= 0.4.3 =
* Payment option cards match the app (SelectableMethodCard, gold): white cards, #FFB82E border and tint when selected, gold icon and radio.

= 0.4.2 =
* Browser autofill no longer paints the fields blue.

= 0.4.1 =
* Inputs match the app: 48px pill, label on the top border once filled, placeholder with a red star, warning icon on errors.
* Review & Submit matches the app: gold paying-method box with #FFEED0 Change, grey location card, Cash / method badges, app colours and type.
* Country-code menu scrolls in one place only; app (Phosphor) method icons.

= 0.4.0 =
* Phone number with a country picker (all countries, Canada first), sent as +<code><number>.
* "Hours & Map" opens the location popup (open hours, map, branch phone) on the booking page, Review and the order page.
* Order Updates: status timeline from the back-end (publicTracking) with the confirmation number when paying in cash or once paid.
* Method descriptions render the HTML the API sends; Create Booking / Submit Booking stay disabled until the form is complete; Copy Order Link works where the Clipboard API is blocked.

= 0.3.0 =
* Selling foreign notes for CAD: pay in cash at a branch, receive by Local Bank Transfer (guest enters the bank details) or cash.
* E-Transfer: the guest enters the Interac request email on Review (defaults to their email).
* Order page: Interac and "Keep in mind" notices, new Details tab (confirmation number, conversion, receiver and location grids, ID reminder).

= 0.2.0 =
* Screens built to the Figma flow: Book Transaction, booking page (receiving method, contact, location, how to pay), whole-notes adjustment, Review & Submit, Submit confirmation, order page (Updates / Details).
* Methods, locations and extra fields come from the API; Demo mode mirrors the API shapes.

= 0.1.0 =
* Skeleton: settings, page, API routes, Demo mode, placeholder screens for the whole flow.
