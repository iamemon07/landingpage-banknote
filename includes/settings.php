<?php
/**
 * Settings → RemitLand Bank Notes: on/off, Demo mode, API address, CAD limit, and a connection check.
 */

defined( 'ABSPATH' ) || exit;

const RLBN_OPTION = 'rlbn_settings';

function rlbn_defaults() {
	return array(
		'enabled'   => false,
		'demo'      => true,
		'api_base'  => '',
		'limit_cad' => 3000,
	);
}

function rlbn_opt( $key ) {
	$all = wp_parse_args( (array) get_option( RLBN_OPTION, array() ), rlbn_defaults() );
	return isset( $all[ $key ] ) ? $all[ $key ] : null;
}

/** RemitLand API base including its prefix, no trailing slash, e.g. https://dev-api.example.com/api. wp-config may override it. */
function rlbn_api_base() {
	$base = defined( 'RLBN_API_BASE' ) ? RLBN_API_BASE : (string) rlbn_opt( 'api_base' );
	return untrailingslashit( trim( $base ) );
}

add_action( 'admin_init', 'rlbn_register_settings' );
function rlbn_register_settings() {
	register_setting(
		'rlbn',
		RLBN_OPTION,
		array(
			'type'              => 'array',
			'sanitize_callback' => 'rlbn_sanitize',
			'default'           => rlbn_defaults(),
		)
	);
}

function rlbn_sanitize( $in ) {
	$in    = (array) $in;
	$limit = isset( $in['limit_cad'] ) ? (int) $in['limit_cad'] : 3000;
	$out   = array(
		'enabled'   => ! empty( $in['enabled'] ),
		'demo'      => ! empty( $in['demo'] ),
		'api_base'  => esc_url_raw( trim( (string) ( $in['api_base'] ?? '' ) ) ),
		'limit_cad' => max( 1, min( $limit, 100000 ) ),
	);
	delete_transient( 'rlbn_pairs' );
	rlbn_purge();
	return $out;
}

add_action( 'admin_menu', 'rlbn_menu' );
function rlbn_menu() {
	add_options_page( 'RemitLand Bank Notes', 'RemitLand Bank Notes', 'manage_options', 'remitland-banknotes', 'rlbn_settings_page' );
}

function rlbn_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$o = wp_parse_args( (array) get_option( RLBN_OPTION, array() ), rlbn_defaults() );
	?>
	<div class="wrap">
		<h1>RemitLand Bank Notes</h1>
		<p>Book foreign bank notes online at <a href="<?php echo esc_url( rlbn_page_url() ); ?>" target="_blank" rel="noopener"><?php echo esc_html( rlbn_page_url() ); ?></a>.</p>
		<?php rlbn_status_box(); ?>
		<form method="post" action="options.php">
			<?php settings_fields( 'rlbn' ); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row">Online booking</th>
					<td><label><input type="checkbox" name="<?php echo esc_attr( RLBN_OPTION ); ?>[enabled]" value="1" <?php checked( $o['enabled'] ); ?>> On: calculators show "Create booking" and the page is served</label></td>
				</tr>
				<tr>
					<th scope="row">Demo mode</th>
					<td><label><input type="checkbox" name="<?php echo esc_attr( RLBN_OPTION ); ?>[demo]" value="1" <?php checked( $o['demo'] ); ?>> Every step runs in the browser with sample data. Nothing is sent to the API.</label></td>
				</tr>
				<tr>
					<th scope="row"><label for="rlbn_api">API address</label></th>
					<td>
						<input id="rlbn_api" class="regular-text code" type="url" name="<?php echo esc_attr( RLBN_OPTION ); ?>[api_base]" value="<?php echo esc_attr( $o['api_base'] ); ?>" placeholder="https://dev-api.example.com/api" <?php disabled( defined( 'RLBN_API_BASE' ) ); ?>>
						<p class="description">RemitLand back-end base including <code>/api</code>, no trailing slash. Calls go to <code>&lt;address&gt;/banknote/public/…</code> from this server, never from the visitor's browser.
						<?php if ( defined( 'RLBN_API_BASE' ) ) : ?><br><b>Set in wp-config.php (RLBN_API_BASE).</b><?php endif; ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="rlbn_limit">Largest booking (CAD)</label></th>
					<td><input id="rlbn_limit" type="number" min="1" step="1" name="<?php echo esc_attr( RLBN_OPTION ); ?>[limit_cad]" value="<?php echo esc_attr( (string) $o['limit_cad'] ); ?>"></td>
				</tr>
			</table>
			<?php submit_button(); ?>
		</form>
	</div>
	<?php
}

/** What the site is doing right now, plus a live check of the API when one is set. */
function rlbn_status_box() {
	if ( rlbn_conflict() ) {
		$ok   = false;
		$text = 'Paused: the "RemitLand Booking" plugin is active and uses the same page. Deactivate it to use this one.';
	} elseif ( ! rlbn_opt( 'enabled' ) ) {
		$ok   = true;
		$text = 'Off: no "Create booking" button and no booking page.';
	} elseif ( rlbn_opt( 'demo' ) ) {
		$ok   = true;
		$text = 'Demo mode: the whole flow works with sample data marked TEST. Nothing is sent to the API.';
	} elseif ( '' === rlbn_api_base() ) {
		$ok   = false;
		$text = 'Not shown: no API address. Fill it in below, or turn on Demo mode.';
	} else {
		$ok   = true;
		$text = 'Live: bookings go to ' . rlbn_api_base() . '.';
	}
	printf( '<div class="notice %s inline"><p>%s</p></div>', $ok ? 'notice-success' : 'notice-error', esc_html( $text ) );

	if ( '' === rlbn_api_base() ) {
		return;
	}
	$pairs = rlbn_pairs( true );
	if ( is_wp_error( $pairs ) ) {
		printf( '<p style="color:#b32d2e">✗ API check failed: %s</p>', esc_html( $pairs->get_error_message() ) );
	} else {
		$names = array_map(
			function ( $p ) {
				return isset( $p['Conversion'] ) ? (string) $p['Conversion'] : '?';
			},
			$pairs
		);
		printf( '<p style="color:#008a20">✓ API reachable: %d guest pairs (%s).</p>', count( $pairs ), esc_html( implode( ', ', $names ) ) );
	}
}
