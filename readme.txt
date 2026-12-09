=== RemitLand Bank Notes ===
Requires at least: 6.4
Requires PHP: 7.4
Stable tag: 0.4.4
License: Proprietary

Book foreign bank notes from the website without an account, connected to the RemitLand API's guest banknote endpoints.

== Description ==

* Serves /book-bank-notes/ (own page, no theme, noindex).
* Answers the rls_booking filter, so the RemitLand Site calculators show "Create booking" and hand over
  /book-bank-notes/?from=CAD&to=USD&amount=1000&rate=0.7092&lock=1
* The browser only calls this plugin's routes (wp-json/remitland-banknotes/v1/...). WordPress forwards them to
  <API address>/banknote/public/{getExchangePairs,create,emailExists,submit,getDetails}.
* Settings → RemitLand Bank Notes: on/off, Demo mode, API address (or RLBN_API_BASE in wp-config.php), CAD limit.
* Do not run together with "RemitLand Booking": both serve /book-bank-notes/. This plugin pauses itself if that one is active.

== Changelog ==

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
