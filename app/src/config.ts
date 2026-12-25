// Settings printed by the plugin (includes/page.php → window.RLBN). index.html sets only { demo: true } for local preview.
export type RLBNConfig = {
  api: string // WordPress REST base for this plugin, ends with "/"
  assets: string // plugin assets folder URL, no trailing slash
  version: string // plugin version, added to asset URLs so a release replaces cached images
  home: string
  demo: boolean // every step answered in the browser with sample data
  signin: string
  signup: string
  terms: string
  branch: string // Toronto Retail page
}

const fallback: RLBNConfig = {
  api: "/wp-json/remitland-banknotes/v1/",
  assets: "",
  version: "",
  home: "/",
  demo: true,
  // the real links come from the App address setting (includes/page.php); no built-in app address here
  signin: "/contact/",
  signup: "/contact/",
  terms: "/privacy-policy/#terms-conditions",
  branch: "/toronto-retail/",
}

export const RLBN: RLBNConfig = {
  ...fallback,
  ...((window as unknown as { RLBN?: Partial<RLBNConfig> }).RLBN ?? {}),
}

export const asset = (path: string) =>
  `${RLBN.assets}/${path.replace(/^\//, "")}${RLBN.version ? `?ver=${encodeURIComponent(RLBN.version)}` : ""}`
