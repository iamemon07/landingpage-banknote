<?php
/**
 * /book-bank-notes/: a standalone page served by this plugin (no WordPress page, no theme header or footer).
 * It prints window.RLBN (settings for the React app) and loads assets/app.js + assets/app.css.
 *
 * Development: define( 'RLBN_DEV_SERVER', 'http://localhost:5173' ) in wp-config.php and run `npm run dev` in app/:
 * the page then loads the app from Vite with hot reload instead of the built files.
 */

defined( 'ABSPATH' ) || exit;

/** Is this request for the booking page? (works with WordPress in a sub-folder too, e.g. /rl/) */
function rlbn_is_page() {
	$path = isset( $_SERVER['REQUEST_URI'] ) ? (string) wp_parse_url( wp_unslash( $_SERVER['REQUEST_URI'] ), PHP_URL_PATH ) : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$base = trim( (string) wp_parse_url( home_url( '/' ), PHP_URL_PATH ), '/' );
	$path = trim( rawurldecode( $path ), '/' );
	if ( '' !== $base && 0 === strpos( $path, $base . '/' ) ) {
		$path = substr( $path, strlen( $base ) + 1 );
	}
	return RLBN_SLUG === $path;
}

/** Settings the React app reads from window.RLBN (see app/src/config.ts). */
function rlbn_app_config() {
	return array(
		'api'      => rest_url( 'remitland-banknotes/v1/' ),
		'assets'   => RLBN_URL . 'assets',
		'version'  => RLBN_VERSION,
		'home'     => home_url( '/' ),
		'demo'     => (bool) rlbn_opt( 'demo' ),
		'limitCad' => (int) rlbn_opt( 'limit_cad' ),
		'signin'   => 'https://app.remitland.com/auth/sign-in',
		'signup'   => 'https://app.remitland.com/auth/sign-up',
		'terms'    => home_url( '/privacy-policy/#terms-conditions' ),
		'branch'   => home_url( '/toronto-retail/' ),
	);
}

// Before RemitLand Site (priority 1) and before WordPress picks a template.
add_action( 'template_redirect', 'rlbn_serve_page', 0 );
function rlbn_serve_page() {
	if ( ! rlbn_is_page() || ! rlbn_ready() ) {
		return;
	}
	status_header( 200 );
	nocache_headers();
	do_action( 'litespeed_control_set_nocache', 'RemitLand Bank Notes page' );
	header( 'X-Robots-Tag: noindex, nofollow' );
	header( 'Content-Type: text/html; charset=utf-8' );

	$dev  = defined( 'RLBN_DEV_SERVER' ) ? untrailingslashit( RLBN_DEV_SERVER ) : '';
	$ver  = rawurlencode( RLBN_VERSION . '-' . (string) @filemtime( RLBN_DIR . 'assets/app.js' ) ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
	$icon = get_site_icon_url( 32 );
	?><!DOCTYPE html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Book Foreign Bank Notes | RemitLand</title>
<meta name="description" content="Book foreign bank notes online and collect them at the RemitLand Toronto retail branch.">
<?php if ( $icon ) : ?>
<link rel="icon" href="<?php echo esc_url( $icon ); ?>">
<?php endif; ?>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap">
<script>window.RLBN=<?php echo wp_json_encode( rlbn_app_config() ); ?>;</script>
<?php if ( $dev ) : ?>
<script type="module">
import RefreshRuntime from "<?php echo esc_url( $dev . '/@react-refresh' ); ?>"
RefreshRuntime.injectIntoGlobalHook(window)
window.$RefreshReg$ = () => {}
window.$RefreshSig$ = () => (type) => type
window.__vite_plugin_react_preamble_installed__ = true
</script>
<script type="module" src="<?php echo esc_url( $dev . '/@vite/client' ); ?>"></script>
<?php else : ?>
<link rel="stylesheet" href="<?php echo esc_url( RLBN_URL . 'assets/app.css?ver=' . $ver ); ?>">
<?php endif; ?>
<?php /* ClientServe support chat, the app's loader: "Report A Problem" on the order page opens it. */ ?>
<script src="<?php echo esc_url( $dev ? $dev . '/clientserve.js' : RLBN_URL . 'assets/clientserve.js?ver=' . $ver ); ?>"></script>
<?php do_action( 'rlbn_head' ); ?>
</head>
<body>
<div id="rlbn-root"></div>
<?php if ( $dev ) : ?>
<script type="module" src="<?php echo esc_url( $dev . '/src/main.tsx' ); ?>"></script>
<?php else : ?>
<script type="module" src="<?php echo esc_url( RLBN_URL . 'assets/app.js?ver=' . $ver ); ?>"></script>
<?php endif; ?>
</body>
</html>
	<?php
	exit;
}

/** Not a page for search: keep any old WordPress page at this address out of the sitemap. */
add_filter( 'wp_sitemaps_posts_query_args', 'rlbn_sitemap', 10, 2 );
function rlbn_sitemap( $args, $post_type ) {
	if ( 'page' === $post_type ) {
		$page = get_page_by_path( RLBN_SLUG );
		if ( $page ) {
			$args['post__not_in'] = array_merge( isset( $args['post__not_in'] ) ? (array) $args['post__not_in'] : array(), array( (int) $page->ID ) );
		}
	}
	return $args;
}
