<?php
/**
 * The page's own routes: wp-json/remitland-banknotes/v1/<route>. The browser only ever calls these;
 * each one checks the input and forwards it to the back-end with rlbn_api_post().
 *
 *   GET  pairs         → banknote/public/getExchangePairs
 *   POST book          → banknote/public/create        (books for 30 minutes)
 *   POST email-exists  → banknote/public/emailExists
 *   POST bank-name     → banknote/public/lookupBankName     (Institution Number → Bank Name)
 *   POST submit        → banknote/public/submit
 *   POST details       → banknote/public/getDetails
 *   POST tracking      → banknote/publicTracking
 *   POST mark-paid     → banknote/public/markUserPaid       ("I have Paid")
 *   POST clear-paid    → banknote/public/clearUserPaid      ("I Have Not Paid")
 *   POST cancel        → banknote/public/cancel             ("Cancel Payment")
 *   POST receipts      → banknote/public/uploadReceipt      (multipart: requestId + files[])
 *   GET  file          → banknote/public/exportDetails | exportInstruction | handoverReceipt  (a PDF download)
 *
 * In Demo mode the page answers itself in the browser and never calls these routes.
 */

defined( 'ABSPATH' ) || exit;

add_action( 'rest_api_init', 'rlbn_routes' );
function rlbn_routes() {
	$ns     = 'remitland-banknotes/v1';
	$routes = array(
		'pairs'        => array( 'GET', 'rlbn_route_pairs' ),
		'book'         => array( 'POST', 'rlbn_route_book' ),
		'email-exists' => array( 'POST', 'rlbn_route_email' ),
		'bank-name'    => array( 'POST', 'rlbn_route_bank_name' ),
		'submit'     => array( 'POST', 'rlbn_route_submit' ),
		'details'      => array( 'POST', 'rlbn_route_details' ),
		'tracking'     => array( 'POST', 'rlbn_route_tracking' ),
		'mark-paid'    => array( 'POST', 'rlbn_route_mark_paid' ),
		'clear-paid'   => array( 'POST', 'rlbn_route_clear_paid' ),
		'cancel'       => array( 'POST', 'rlbn_route_cancel' ),
		'receipts'     => array( 'POST', 'rlbn_route_receipts' ),
		'file'         => array( 'GET', 'rlbn_route_file' ),
	);
	foreach ( $routes as $path => $r ) {
		register_rest_route(
			$ns,
			'/' . $path,
			array(
				'methods'             => $r[0],
				'callback'            => $r[1],
				'permission_callback' => '__return_true',
			)
		);
	}
}

function rlbn_error( $code, $message, $status ) {
	return new WP_REST_Response( array( 'ok' => false, 'code' => $code, 'message' => $message ), $status );
}

/** { ok: true, data } on success; the API's own message (4xx) or a generic one (5xx/network) on failure. */
function rlbn_answer( $data ) {
	if ( is_wp_error( $data ) ) {
		$d      = $data->get_error_data();
		$status = is_array( $d ) && isset( $d['status'] ) ? (int) $d['status'] : 503;
		return rlbn_error( $data->get_error_code(), $data->get_error_message(), $status );
	}
	return new WP_REST_Response( array( 'ok' => true, 'data' => $data ), 200 );
}

/** Per visitor (10 minutes) and site-wide (1 hour) limits. */
function rlbn_throttle( $bucket, $per_ip, $all ) {
	$ip     = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
	$ip_key = 'rlbn_t_' . $bucket . '_' . md5( $ip );
	$n      = (int) get_transient( $ip_key );
	$total  = (int) get_transient( 'rlbn_t_' . $bucket . '_all' );
	if ( $n >= $per_ip || $total >= $all ) {
		return false;
	}
	set_transient( $ip_key, $n + 1, 10 * MINUTE_IN_SECONDS );
	set_transient( 'rlbn_t_' . $bucket . '_all', $total + 1, HOUR_IN_SECONDS );
	return true;
}

/** Common gate for every route: switched on, not in Demo mode, not over the limit. */
function rlbn_gate( $bucket, $per_ip, $all ) {
	if ( ! rlbn_ready() || rlbn_opt( 'demo' ) ) {
		return rlbn_error( 'off', 'Online booking is not available right now.', 503 );
	}
	if ( ! rlbn_throttle( $bucket, $per_ip, $all ) ) {
		return rlbn_error( 'busy', 'Too many attempts. Please wait a few minutes and try again.', 429 );
	}
	return null;
}

function rlbn_currency( $v ) {
	$v = strtoupper( sanitize_text_field( (string) $v ) );
	return preg_match( '/^[A-Z]{3}$/', $v ) ? $v : '';
}

function rlbn_route_pairs() {
	$stop = rlbn_gate( 'pairs', 60, 5000 );
	if ( $stop ) {
		return $stop;
	}
	return rlbn_answer( rlbn_pairs() );
}

/** Book: re-quotes with guest margins and holds the rate for 30 minutes. */
function rlbn_route_book( WP_REST_Request $r ) {
	$stop = rlbn_gate( 'book', 10, 300 );
	if ( $stop ) {
		return $stop;
	}
	$from    = rlbn_currency( $r->get_param( 'from' ) );
	$to      = rlbn_currency( $r->get_param( 'to' ) );
	$foreign = round( (float) $r->get_param( 'foreignAmount' ), 2 );
	if ( '' === $from || '' === $to || $from === $to ) {
		return rlbn_error( 'route', 'Please choose a currency pair.', 422 );
	}
	if ( $foreign <= 0 ) {
		return rlbn_error( 'amount', 'Please enter an amount.', 422 );
	}
	// The pair must be offered with a live rate. Amount limits come only from the API (no CAD cap setting since 1.9.4).
	if ( null === rlbn_reference_amount( $from, $to, $foreign ) ) {
		return rlbn_error( 'route', 'This currency is not available for online booking right now.', 422 );
	}
	// Pair Min / Max on the foreign amount (BaseMinAmount / BaseMaxAmount of the direction's leg), as the app and the API
	$pair_limit = rlbn_pair_limit_error( $from, $to, $foreign );
	if ( $pair_limit ) {
		return rlbn_error( 'amount', $pair_limit, 422 );
	}
	return rlbn_answer(
		rlbn_api_post(
			'create',
			array(
				'ForeignAmount' => $foreign,
				'FromCurrency'  => $from,
				'ToCurrency'    => $to,
			)
		)
	);
}

function rlbn_route_email( WP_REST_Request $r ) {
	$stop = rlbn_gate( 'email', 20, 1000 );
	if ( $stop ) {
		return $stop;
	}
	$email = sanitize_email( (string) $r->get_param( 'email' ) );
	if ( ! is_email( $email ) ) {
		return rlbn_error( 'details', 'Enter a valid email.', 422 );
	}
	return rlbn_answer( rlbn_api_post( 'emailExists', array( 'email' => $email ) ) );
}

/** Bank name for a Canadian institution number (auto-fills "Bank Name"). The transit number is optional. */
function rlbn_route_bank_name( WP_REST_Request $r ) {
	$stop = rlbn_gate( 'bankname', 30, 3000 );
	if ( $stop ) {
		return $stop;
	}
	$institution = preg_replace( '/\D/', '', (string) $r->get_param( 'institutionNumber' ) );
	$transit     = preg_replace( '/\D/', '', (string) $r->get_param( 'transitNumber' ) );
	if ( ! preg_match( '/^\d{3}$/', $institution ) ) {
		return rlbn_error( 'details', 'Institution Number must be 3 digits', 422 );
	}
	$body = array( 'InstitutionNumber' => $institution );
	if ( preg_match( '/^\d{5}$/', $transit ) ) {
		$body['TransitNumber'] = $transit;
	}
	return rlbn_answer( rlbn_api_post( 'lookupBankName', $body ) );
}

/** Submit: the guest's details and the chosen instructions. Only known fields are forwarded. */
function rlbn_route_submit( WP_REST_Request $r ) {
	// bots: the hidden field filled, or the form sent in under 4 seconds
	if ( '' !== trim( (string) $r->get_param( 'website' ) ) || (int) $r->get_param( 'elapsed' ) < 4000 ) {
		return rlbn_error( 'rejected', 'The booking could not be completed.', 422 );
	}
	$stop = rlbn_gate( 'submit', 5, 100 );
	if ( $stop ) {
		return $stop;
	}
	$first = mb_substr( sanitize_text_field( (string) $r->get_param( 'firstName' ) ), 0, 99 );
	$last  = mb_substr( sanitize_text_field( (string) $r->get_param( 'lastName' ) ), 0, 99 );
	$email = sanitize_email( (string) $r->get_param( 'email' ) );
	$phone = preg_replace( '/[^0-9+]/', '', (string) $r->get_param( 'phoneNumber' ) );
	if ( '' === $first || '' === $last || ! is_email( $email ) || strlen( $email ) > 50 || ! preg_match( '/^\+\d{6,15}$/', $phone ) ) {
		return rlbn_error( 'details', 'Please check your name, phone number and email.', 422 );
	}
	$ids = array();
	foreach ( array( 'BankNoteRequestId', 'LocalInstructionId', 'ForeignInstructionId' ) as $k ) {
		$ids[ $k ] = (int) $r->get_param( $k );
		if ( $ids[ $k ] <= 0 ) {
			return rlbn_error( 'details', 'Your booking is incomplete. Please start again.', 422 );
		}
	}
	$body = $ids + array(
		'firstName'   => $first,
		'lastName'    => $last,
		'email'       => $email,
		'phoneNumber' => $phone,
	);

	$align = sanitize_text_field( (string) $r->get_param( 'AlignmentKey' ) );
	if ( '' !== $align ) {
		$body['AlignmentKey'] = mb_substr( $align, 0, 100 );
	}
	foreach ( array( 'PurposeOfTransaction', 'SourceOfFund', 'RefrenceNote' ) as $k ) {
		$v = sanitize_text_field( (string) $r->get_param( $k ) );
		if ( '' !== $v ) {
			$body[ $k ] = mb_substr( $v, 0, 500 );
		}
	}
	$fields = $r->get_param( 'FieldValues' );
	if ( is_array( $fields ) ) {
		$clean = array();
		foreach ( array_slice( $fields, 0, 20 ) as $f ) {
			if ( is_array( $f ) && isset( $f['name'], $f['value'] ) ) {
				$clean[] = array(
					'name'  => mb_substr( sanitize_text_field( (string) $f['name'] ), 0, 100 ),
					'value' => mb_substr( sanitize_text_field( (string) $f['value'] ), 0, 500 ),
				);
			}
		}
		if ( $clean ) {
			$body['FieldValues'] = $clean;
		}
	}
	return rlbn_answer( rlbn_api_post( 'submit', $body ) );
}

/** One booking's details (payment instructions, status, pickup). */
function rlbn_route_details( WP_REST_Request $r ) {
	$id = sanitize_text_field( (string) $r->get_param( 'requestId' ) );
	if ( ! preg_match( '/^[A-Za-z0-9_-]{4,64}$/', $id ) ) {
		return rlbn_error( 'notfound', 'We could not find this booking.', 404 );
	}
	$stop = rlbn_gate( 'details', 60, 3000 );
	if ( $stop ) {
		return $stop;
	}
	return rlbn_answer( rlbn_api_post( 'getDetails', array( 'RequestId' => $id ) ) );
}

/** The order's status timeline (back-end GET banknote/publicTracking, no login), for the Updates tab. */
function rlbn_route_tracking( WP_REST_Request $r ) {
	$id = sanitize_text_field( (string) $r->get_param( 'requestId' ) );
	if ( ! preg_match( '/^[A-Za-z0-9_-]{4,64}$/', $id ) ) {
		return rlbn_error( 'notfound', 'We could not find this booking.', 404 );
	}
	$stop = rlbn_gate( 'tracking', 60, 3000 );
	if ( $stop ) {
		return $stop;
	}
	return rlbn_answer( rlbn_api_get( 'banknote/publicTracking', array( 'requestId' => $id ) ) );
}

/** The booking code from the request, or '' when it isn't one. */
function rlbn_request_id( WP_REST_Request $r ) {
	$id = sanitize_text_field( (string) $r->get_param( 'requestId' ) );
	return preg_match( '/^[A-Za-z0-9_-]{4,64}$/', $id ) ? $id : '';
}

/** "I have Paid": the time is WordPress's own (UTC), not the browser's. */
function rlbn_route_mark_paid( WP_REST_Request $r ) {
	$id = rlbn_request_id( $r );
	if ( '' === $id ) {
		return rlbn_error( 'notfound', 'We could not find this booking.', 404 );
	}
	$stop = rlbn_gate( 'paid', 10, 500 );
	if ( $stop ) {
		return $stop;
	}
	return rlbn_answer(
		rlbn_api_post(
			'markUserPaid',
			array(
				'requestId'      => $id,
				'userMarkedPaid' => gmdate( 'Y-m-d\TH:i:s\Z' ),
			)
		)
	);
}

/** "I Have Not Paid". */
function rlbn_route_clear_paid( WP_REST_Request $r ) {
	$id = rlbn_request_id( $r );
	if ( '' === $id ) {
		return rlbn_error( 'notfound', 'We could not find this booking.', 404 );
	}
	$stop = rlbn_gate( 'paid', 10, 500 );
	if ( $stop ) {
		return $stop;
	}
	return rlbn_answer( rlbn_api_post( 'clearUserPaid', array( 'requestId' => $id ) ) );
}

/** "Cancel Payment" with the guest's reason (the app's list, or their own words up to 500 characters). */
function rlbn_route_cancel( WP_REST_Request $r ) {
	$id     = rlbn_request_id( $r );
	$reason = mb_substr( trim( sanitize_text_field( (string) $r->get_param( 'reason' ) ) ), 0, 500 );
	if ( '' === $id ) {
		return rlbn_error( 'notfound', 'We could not find this booking.', 404 );
	}
	if ( '' === $reason ) {
		return rlbn_error( 'details', 'Please choose a cancellation reason.', 422 );
	}
	$stop = rlbn_gate( 'cancel', 5, 200 );
	if ( $stop ) {
		return $stop;
	}
	return rlbn_answer(
		rlbn_api_post(
			'cancel',
			array(
				'requestId'   => $id,
				'description' => $reason,
			)
		)
	);
}

/**
 * Receipt upload: up to 5 files of 10 MB, PDF / DOCX / JPG / PNG (the app's list). The back-end checks the files'
 * content again before storing them.
 */
function rlbn_route_receipts( WP_REST_Request $r ) {
	$id = rlbn_request_id( $r );
	if ( '' === $id ) {
		return rlbn_error( 'notfound', 'We could not find this booking.', 404 );
	}
	$stop = rlbn_gate( 'receipts', 10, 300 );
	if ( $stop ) {
		return $stop;
	}
	$params = $r->get_file_params();
	$raw    = isset( $params['files'] ) && is_array( $params['files'] ) ? $params['files'] : array();
	$list   = array();
	if ( isset( $raw['name'] ) && is_array( $raw['name'] ) ) {
		foreach ( array_keys( $raw['name'] ) as $i ) {
			$list[] = array(
				'name'     => $raw['name'][ $i ],
				'tmp_name' => $raw['tmp_name'][ $i ],
				'error'    => $raw['error'][ $i ],
				'size'     => $raw['size'][ $i ],
			);
		}
	} elseif ( isset( $raw['name'] ) ) {
		$list[] = $raw;
	}
	if ( ! $list ) {
		return rlbn_error( 'details', 'Please choose a file to upload.', 422 );
	}
	if ( count( $list ) > 5 ) {
		return rlbn_error( 'details', 'You can upload up to 5 files at a time.', 422 );
	}
	$types = array(
		'pdf'  => 'application/pdf',
		'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		'jpg'  => 'image/jpeg',
		'jpeg' => 'image/jpeg',
		'png'  => 'image/png',
	);
	$files = array();
	foreach ( $list as $f ) {
		$name = sanitize_file_name( (string) $f['name'] );
		$ext  = strtolower( pathinfo( $name, PATHINFO_EXTENSION ) );
		if ( UPLOAD_ERR_OK !== (int) $f['error'] || ! is_uploaded_file( $f['tmp_name'] ) ) {
			return rlbn_error( 'details', 'A file could not be uploaded. Please try again.', 422 );
		}
		if ( ! isset( $types[ $ext ] ) ) {
			return rlbn_error( 'details', 'Please upload a PDF, DOCX, JPG or PNG file.', 422 );
		}
		if ( (int) $f['size'] > 10 * MB_IN_BYTES ) {
			return rlbn_error( 'details', 'Each file can be up to 10 MB.', 422 );
		}
		$files[] = array(
			'name' => $name,
			'type' => $types[ $ext ],
			'path' => $f['tmp_name'],
		);
	}
	return rlbn_answer( rlbn_api_upload( $id, $files ) );
}

/**
 * A PDF download, the same two the app offers for bank notes: kind = instructions (payment instructions) or
 * receipt (the signed hand-over receipt). Sent as the file itself; errors come back as the usual JSON.
 */
function rlbn_route_file( WP_REST_Request $r ) {
	$id    = rlbn_request_id( $r );
	$kinds = array(
		'instructions' => array( 'exportInstruction', 'Instructions' ),
		'receipt'      => array( 'handoverReceipt', 'Receipt' ),
	);
	$kind  = (string) $r->get_param( 'kind' );
	if ( '' === $id || ! isset( $kinds[ $kind ] ) ) {
		return rlbn_error( 'notfound', 'We could not find this file.', 404 );
	}
	$stop = rlbn_gate( 'file', 20, 1000 );
	if ( $stop ) {
		return $stop;
	}
	$pdf = rlbn_api_pdf( $kinds[ $kind ][0], $id );
	if ( is_wp_error( $pdf ) ) {
		return rlbn_answer( $pdf );
	}
	nocache_headers();
	header( 'Content-Type: application/pdf' );
	header( 'Content-Disposition: attachment; filename="RemitLand-' . $kinds[ $kind ][1] . '-' . $id . '.pdf"' );
	header( 'Content-Length: ' . strlen( $pdf ) );
	header( 'X-Content-Type-Options: nosniff' );
	echo $pdf; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- PDF bytes from the RemitLand API
	exit;
}
