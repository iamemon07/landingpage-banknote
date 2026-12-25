<?php
/**
 * Settings → RemitLand Bank Notes: on/off, Demo mode, API address, App address, and a connection check.
 * Amount limits come from the API (each pair's BaseMinAmount / BaseMaxAmount), not from a setting here.
 */

defined( 'ABSPATH' ) || exit;

const RLBN_OPTION = 'rlbn_settings';

function rlbn_defaults() {
	return array(
		'enabled'   => false,
		'demo'      => true,
		'api_base'  => '',
		'app_url'   => '',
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

/**
 * RemitLand web app address (Log in / Sign up / Open Account links), no trailing slash, e.g. https://app.example.com.
 * wp-config may override it (RLBN_APP_URL). '' when not set: no built-in address. RemitLand Site reads it too.
 */
function rlbn_app_url() {
	$url = defined( 'RLBN_APP_URL' ) ? RLBN_APP_URL : (string) rlbn_opt( 'app_url' );
	return untrailingslashit( trim( (string) $url ) );
}

/** A web app link ('/auth/sign-in', '/auth/sign-up'); without an app address, the site's Contact page. */
function rlbn_app_link( $path = '' ) {
	$app = rlbn_app_url();
	return '' !== $app ? $app . $path : home_url( '/contact/' );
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
	$saved = (array) get_option( RLBN_OPTION, array() );
	// A field set in wp-config.php is disabled (not posted): keep its saved value then.
	$url   = static function ( $key ) use ( $in, $saved ) {
		$v = array_key_exists( $key, $in ) ? $in[ $key ] : ( $saved[ $key ] ?? '' );
		return esc_url_raw( untrailingslashit( trim( (string) $v ) ) );
	};
	$out   = array(
		'enabled'   => ! empty( $in['enabled'] ),
		'demo'      => ! empty( $in['demo'] ),
		'api_base'  => $url( 'api_base' ),
		'app_url'   => $url( 'app_url' ),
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
					<th scope="row"><label for="rlbn_app">App address</label></th>
					<td>
						<input id="rlbn_app" class="regular-text code" type="url" name="<?php echo esc_attr( RLBN_OPTION ); ?>[app_url]" value="<?php echo esc_attr( $o['app_url'] ); ?>" placeholder="https://app.example.com" <?php disabled( defined( 'RLBN_APP_URL' ) ); ?>>
						<p class="description">RemitLand web app, no trailing slash. Log in, Sign up and Open Account (here and on RemitLand Site) go to <code>&lt;address&gt;/auth/sign-in</code>, <code>/auth/sign-up</code> and <code>&lt;address&gt;</code>. Empty: they go to the Contact page.
						<?php if ( defined( 'RLBN_APP_URL' ) ) : ?><br><b>Set in wp-config.php (RLBN_APP_URL).</b><?php endif; ?></p>
					</td>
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
