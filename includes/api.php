<?php
/**
 * Server-to-server calls to the RemitLand back-end (NestJS): {api base}/banknote/public/<action>.
 *
 * The back-end answers with the plain object (no { success, data } wrapper) and, on failure, Nest's default
 * error body { statusCode, message, error } where message may be a string or a list of validation messages.
 */

defined( 'ABSPATH' ) || exit;

/**
 * POST one guest banknote action. Returns the decoded body, or WP_Error with code 'unavailable' (network / 5xx)
 * or 'rejected' (4xx, with the API's message for the visitor) and the HTTP status in its data.
 */
function rlbn_api_post( $action, array $body = array() ) {
	$base = rlbn_api_base();
	if ( '' === $base ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	$res = wp_remote_post(
		$base . '/banknote/public/' . $action,
		array(
			'timeout' => 15,
			'headers' => array(
				'Content-Type' => 'application/json',
				'Accept'       => 'application/json',
			),
			// an empty object, not [], for actions that take no body
			'body'    => empty( $body ) ? '{}' : wp_json_encode( $body ),
		)
	);
	if ( is_wp_error( $res ) ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	$code = (int) wp_remote_retrieve_response_code( $res );
	$data = json_decode( wp_remote_retrieve_body( $res ), true );

	if ( $code >= 500 || null === $data ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	if ( $code >= 400 ) {
		return new WP_Error( 'rejected', rlbn_api_message( $data ), array( 'status' => $code ) );
	}
	return $data;
}

/**
 * GET a public back-end route outside banknote/public (e.g. banknote/publicTracking). Same error mapping as
 * rlbn_api_post.
 */
function rlbn_api_get( $path, array $query = array() ) {
	$base = rlbn_api_base();
	if ( '' === $base ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	$res = wp_remote_get(
		add_query_arg( array_map( 'rawurlencode', $query ), $base . '/' . ltrim( $path, '/' ) ),
		array(
			'timeout' => 15,
			'headers' => array( 'Accept' => 'application/json' ),
		)
	);
	if ( is_wp_error( $res ) ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	$code = (int) wp_remote_retrieve_response_code( $res );
	$data = json_decode( wp_remote_retrieve_body( $res ), true );
	if ( $code >= 500 || null === $data ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	if ( $code >= 400 ) {
		return new WP_Error( 'rejected', rlbn_api_message( $data ), array( 'status' => $code ) );
	}
	return $data;
}

/** Nest error message as one short plain line for the visitor. */
function rlbn_api_message( $data ) {
	$msg = is_array( $data ) && isset( $data['message'] ) ? $data['message'] : '';
	if ( is_array( $msg ) ) {
		$msg = implode( ' ', array_filter( array_map( 'strval', $msg ) ) );
	}
	$msg = trim( wp_strip_all_tags( (string) $msg ) );
	return '' === $msg ? 'The booking could not be completed.' : mb_substr( $msg, 0, 240 );
}

/** Guest exchange pairs, cached for a minute (the page and the pair checks before booking both read them). */
function rlbn_pairs( $fresh = false ) {
	$cached = $fresh ? false : get_transient( 'rlbn_pairs' );
	if ( is_array( $cached ) ) {
		return $cached;
	}
	$pairs = rlbn_api_post( 'getExchangePairs' );
	if ( is_wp_error( $pairs ) ) {
		return $pairs;
	}
	if ( ! is_array( $pairs ) ) {
		return new WP_Error( 'unavailable', 'Unexpected answer from the API.', array( 'status' => 503 ) );
	}
	set_transient( 'rlbn_pairs', $pairs, MINUTE_IN_SECONDS );
	return $pairs;
}

/**
 * CAD value of a booking before it is created, with the same rule as the back-end's guest quote:
 * Conversion "CAD/USD" → CAD is the reference; from CAD uses the Sell leg (CAD = foreign / rate),
 * to CAD uses the Buy leg (CAD = foreign × rate). Returns null when the pair or rate is unknown.
 */
function rlbn_reference_amount( $from, $to, $foreign ) {
	$pairs = rlbn_pairs();
	if ( is_wp_error( $pairs ) ) {
		return null;
	}
	foreach ( $pairs as $p ) {
		$parts = explode( '/', strtoupper( (string) ( $p['Conversion'] ?? '' ) ) );
		if ( 2 !== count( $parts ) || ! in_array( $from, $parts, true ) || ! in_array( $to, $parts, true ) ) {
			continue;
		}
		$from_ref = $from === $parts[0];
		$leg      = $from_ref ? ( $p['Sell'] ?? null ) : ( $p['Buy'] ?? null );
		$rate     = is_array( $leg ) ? (float) ( $leg['ExchangeRateCalculated'] ?? 0 ) : 0;
		if ( $rate <= 0 ) {
			return null;
		}
		return $from_ref ? $foreign / $rate : $foreign * $rate;
	}
	return null;
}

/**
 * Pair Min / Max for a booking before it is created, with the same rule as the back-end's guest quote and the app:
 * the leg for the direction (Sell when giving the reference currency, Buy when giving foreign) carries BaseMinAmount /
 * BaseMaxAmount, checked against the foreign amount. Returns the message for the visitor, or '' when it fits (or the
 * pair / a limit is unknown: the API then decides).
 */
function rlbn_pair_limit_error( $from, $to, $foreign ) {
	$pairs = rlbn_pairs();
	if ( is_wp_error( $pairs ) || ! is_array( $pairs ) ) {
		return '';
	}
	foreach ( $pairs as $p ) {
		$parts = array_map( 'trim', explode( '/', strtoupper( (string) ( $p['Conversion'] ?? '' ) ) ) );
		if ( 2 !== count( $parts ) || ! in_array( $from, $parts, true ) || ! in_array( $to, $parts, true ) ) {
			continue;
		}
		$leg = $from === $parts[0] ? ( $p['Sell'] ?? null ) : ( $p['Buy'] ?? null );
		if ( ! is_array( $leg ) ) {
			return '';
		}
		$cur = $parts[1];
		$max = isset( $leg['BaseMaxAmount'] ) && is_numeric( $leg['BaseMaxAmount'] ) ? (float) $leg['BaseMaxAmount'] : null;
		$min = isset( $leg['BaseMinAmount'] ) && is_numeric( $leg['BaseMinAmount'] ) ? (float) $leg['BaseMinAmount'] : null;
		if ( null !== $max && $foreign > $max ) {
			return sprintf( 'To book amounts over %s %s, please contact us.', $cur, number_format( $max, 2 ) );
		}
		if ( null !== $min && $foreign < $min ) {
			return sprintf( 'Minimum amount is %s %s.', $cur, number_format( $min, 2 ) );
		}
		return '';
	}
	return '';
}

/**
 * GET one guest PDF (banknote/public/exportDetails | handoverReceipt | exportInstruction). Returns the PDF bytes,
 * or WP_Error mapped like rlbn_api_post.
 */
function rlbn_api_pdf( $action, $request_id ) {
	$base = rlbn_api_base();
	if ( '' === $base ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	$res = wp_remote_get(
		add_query_arg( array( 'requestId' => rawurlencode( $request_id ) ), $base . '/banknote/public/' . $action ),
		array(
			'timeout' => 30,
			'headers' => array( 'Accept' => 'application/pdf, application/json' ),
		)
	);
	if ( is_wp_error( $res ) ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	$code = (int) wp_remote_retrieve_response_code( $res );
	$body = (string) wp_remote_retrieve_body( $res );
	$type = (string) wp_remote_retrieve_header( $res, 'content-type' );
	if ( 200 === $code && false !== stripos( $type, 'application/pdf' ) && '%PDF' === substr( $body, 0, 4 ) ) {
		return $body;
	}
	if ( $code >= 400 && $code < 500 ) {
		return new WP_Error( 'rejected', rlbn_api_message( json_decode( $body, true ) ), array( 'status' => $code ) );
	}
	return new WP_Error( 'unavailable', 'The file is temporarily unavailable.', array( 'status' => 503 ) );
}

/**
 * POST guest receipt files to banknote/public/uploadReceipt (multipart: requestId + files). $files are
 * array( 'name', 'type', 'path' ) already checked by the route. Same error mapping as rlbn_api_post.
 */
function rlbn_api_upload( $request_id, array $files ) {
	$base = rlbn_api_base();
	if ( '' === $base ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	$boundary = 'rlbn' . wp_generate_password( 24, false );
	$eol      = "\r\n";
	$body     = '--' . $boundary . $eol
		. 'Content-Disposition: form-data; name="requestId"' . $eol . $eol
		. $request_id . $eol;
	foreach ( $files as $f ) {
		$bytes = file_get_contents( $f['path'] ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- an uploaded temp file
		if ( false === $bytes ) {
			return new WP_Error( 'rejected', 'A file could not be read. Please try again.', array( 'status' => 422 ) );
		}
		$body .= '--' . $boundary . $eol
			. 'Content-Disposition: form-data; name="files"; filename="' . str_replace( '"', '', $f['name'] ) . '"' . $eol
			. 'Content-Type: ' . $f['type'] . $eol . $eol
			. $bytes . $eol;
	}
	$body .= '--' . $boundary . '--' . $eol;

	$res = wp_remote_post(
		$base . '/banknote/public/uploadReceipt',
		array(
			'timeout' => 60,
			'headers' => array(
				'Content-Type' => 'multipart/form-data; boundary=' . $boundary,
				'Accept'       => 'application/json',
			),
			'body'    => $body,
		)
	);
	if ( is_wp_error( $res ) ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	$code = (int) wp_remote_retrieve_response_code( $res );
	$data = json_decode( wp_remote_retrieve_body( $res ), true );
	if ( $code >= 500 || null === $data ) {
		return new WP_Error( 'unavailable', 'Booking is temporarily unavailable.', array( 'status' => 503 ) );
	}
	if ( $code >= 400 ) {
		return new WP_Error( 'rejected', rlbn_api_message( $data ), array( 'status' => $code ) );
	}
	return $data;
}
