// The rules a page must pass before it can go live.
const REQUIRED = [ 'campaign', 'audience', 'hook', 'subhead', 'cta', 'description', 'sources' ];

const BANNED = [
	[ /\bguarantee/i, 'promises a result' ],
	[ /\brisk[- ]free\b/i, 'promises a result' ],
	[ /\bnever run out\b/i, 'promises a result' ],
	[ /\b(double|maximi[sz]e|boost) your (pension|benefit|income|retirement)/i, 'promises a result' ],
	[ /\b(act now|last chance|hurry|limited time|before it'?s too late)\b/i, 'uses false urgency' ],
	[ /\bonly \d+ (spots?|seats?|places?|left)\b/i, 'uses false scarcity' ],
	[ /\bofficial (trs|government|state|notice)/i, 'looks like an official notice' ],
	[ /\b(trs|government|state)[- ](approved|endorsed|certified)\b/i, 'claims an endorsement' ],
];

const isHttps = ( s ) => /^https:\/\/[^\s/]+\.[^\s]+$/.test( s || '' );

export function checkPage( page, site ) {
	const problems = REQUIRED.filter( ( key ) => ! page[ key ] ).map( ( key ) => `"${ key }" is missing` );
	const text = [ page.hook, page.subhead, page.cta, page.description, page.body ].join( '\n' );

	if ( ! /^[a-z0-9]+(-[a-z0-9]+)*$/.test( page.slug ) || [ 'go', 'stats', 'assets' ].includes( page.slug ) ) {
		problems.push( 'the file name must be lowercase words joined by hyphens, and not go, stats or assets' );
	}
	if ( page.hook?.length > 90 ) {
		problems.push( `the hook is ${ page.hook.length } characters; keep it to 90` );
	}
	if ( page.cta?.length > 32 ) {
		problems.push( `the CTA is ${ page.cta.length } characters; keep it to 32` );
	}
	for ( const [ pattern, why ] of BANNED ) {
		const found = text.match( pattern );
		if ( found ) {
			problems.push( `"${ found[ 0 ] }" ${ why }` );
		}
	}
	if ( /\[(TO DO|DRAFT)/.test( text ) ) {
		problems.push( 'it still has TO DO or DRAFT notes' );
	}
	if ( page.sources && ! page.sources.split( /\s+/ ).every( isHttps ) ) {
		problems.push( 'every source must be an https:// link' );
	}
	if ( ! isHttps( page.cta_url || site.bookingUrl ) ) {
		problems.push( 'the CTA has nowhere to go: set "bookingUrl" in site.json, or "cta_url" on the page' );
	}
	if ( ! page.cta_url && ! site.callDisclosure ) {
		problems.push( 'set "callDisclosure" in site.json: who is on the call, and what they may offer to sell' );
	}
	if ( ! /^\d{4}-\d{2}-\d{2}$/.test( page.approved || '' ) ) {
		problems.push( 'it has no "approved" date' );
	}
	return problems;
}

// Pages in one campaign are compared with each other, so each needs its own hook and CTA.
export function checkCampaigns( pages ) {
	const problems = [];
	for ( const key of [ 'hook', 'cta' ] ) {
		const seen = new Map();
		for ( const page of pages ) {
			const id = `${ page.campaign }|${ page[ key ]?.toLowerCase() }`;
			if ( seen.has( id ) ) {
				problems.push( `${ page.slug } and ${ seen.get( id ) } have the same ${ key }` );
			}
			seen.set( id, page.slug );
		}
	}
	return problems;
}
