<?php
/**
 * Plugin Name:       RemitLand Bank Notes
 * Description:       Book foreign bank notes from the website without an account. Serves /book-bank-notes/ and connects it to the RemitLand API (guest banknote endpoints /banknote/public/*).
 * Version:           0.4.12
 * Requires at least: 6.4
 * Requires PHP:      7.4
 * Author:            RemitLand
 * License:           Proprietary
 * Text Domain:       remitland-banknotes
 */

defined( 'ABSPATH' ) || exit;

define( 'RLBN_VERSION', '0.4.12' );
define( 'RLBN_FILE', __FILE__ );
define( 'RLBN_DIR', plugin_dir_path( __FILE__ ) );
define( 'RLBN_URL', plugin_dir_url( __FILE__ ) );

/** Same address the RemitLand Site calculator already links to. */
define( 'RLBN_SLUG', 'book-bank-notes' );

require_once RLBN_DIR . 'includes/settings.php';
require_once RLBN_DIR . 'includes/api.php';
require_once RLBN_DIR . 'includes/rest.php';
require_once RLBN_DIR . 'includes/page.php';

/**
 * Kasra's "RemitLand Booking" plugin serves the same address and answers the same filter.
 * Only one of the two may run: when it is active, this plugin stays out of the way and says so in admin.
 */
function rlbn_conflict() {
	return defined( 'RLB_VERSION' );
}

/** Switched on, not in conflict, and either Demo mode or an API address. */
function rlbn_ready() {
	if ( rlbn_conflict() || ! rlbn_opt( 'enabled' ) ) {
		return false;
	}
	return rlbn_opt( 'demo' ) || '' !== rlbn_api_base();
}

function rlbn_page_url() {
	return home_url( '/' . RLBN_SLUG . '/' );
}

/**
 * Handover to RemitLand Site: its Bank Notes calculators read this filter to show "Create booking",
 * then open {url}?from=CAD&to=USD&amount=1000&rate=0.7092&lock=1
 */
add_filter( 'rls_booking', 'rlbn_for_site', 20 );
function rlbn_for_site( $current ) {
	if ( ! rlbn_ready() ) {
		return $current;
	}
	return array(
		'enabled'  => true,
		'url'      => rlbn_page_url(),
		'limitCad' => (int) rlbn_opt( 'limit_cad' ),
		'test'     => (bool) rlbn_opt( 'demo' ),
	);
}

add_action( 'admin_notices', 'rlbn_conflict_notice' );
function rlbn_conflict_notice() {
	if ( ! rlbn_conflict() || ! current_user_can( 'activate_plugins' ) ) {
		return;
	}
	echo '<div class="notice notice-warning"><p><b>RemitLand Bank Notes</b> is paused: the "RemitLand Booking" plugin is also active and uses the same /' . esc_html( RLBN_SLUG ) . '/ page. Deactivate one of them.</p></div>';
}

/** Calculators show or hide "Create booking" from this plugin: refresh page caches when that can change. */
register_activation_hook( __FILE__, 'rlbn_purge' );
register_deactivation_hook( __FILE__, 'rlbn_purge' );
function rlbn_purge() {
	if ( function_exists( 'rls_purge_caches' ) ) {
		rls_purge_caches();
	} else {
		do_action( 'litespeed_purge_all' );
	}
}

add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'rlbn_action_links' );
function rlbn_action_links( $links ) {
	array_unshift( $links, '<a href="' . esc_url( admin_url( 'options-general.php?page=remitland-banknotes' ) ) . '">Settings</a>' );
	return $links;
}
