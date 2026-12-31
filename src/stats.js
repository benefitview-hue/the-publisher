const MIN_VISITS = 200;
const rate = ( r ) => r.visits ? Math.min( r.clicks / r.visits, 1 ) : 0;

// Names a leader only when the gap to second place is unlikely to be luck (95%, two-proportion z-test).
export function verdict( rows ) {
	if ( rows.length < 2 ) {
		return 'Add a second page to compare.';
	}
	if ( rows.some( ( r ) => r.visits < MIN_VISITS ) ) {
		return `Too early to call. Each page needs at least ${ MIN_VISITS } visits.`;
	}
	const [ a, b ] = [ ...rows ].sort( ( x, y ) => rate( y ) - rate( x ) );
	const pooled = ( rate( a ) * a.visits + rate( b ) * b.visits ) / ( a.visits + b.visits );
	const error = Math.sqrt( pooled * ( 1 - pooled ) * ( 1 / a.visits + 1 / b.visits ) );
	return error && ( rate( a ) - rate( b ) ) / error >= 1.96 ? `${ a.slug } is winning.` : 'No clear winner yet.';
}

export function statsPage( pages, counts ) {
	const esc = ( s ) => String( s ).replace( /[&<>"]/g, ( c ) => `&#${ c.charCodeAt( 0 ) };` );
	const groups = Map.groupBy( pages.map( ( p ) => ( { ...p, visits: 0, clicks: 0, ...counts[ p.slug ] } ) ), ( p ) => p.campaign );
	const sections = [ ...groups ].map( ( [ campaign, rows ] ) => `<h2>${ esc( campaign ) }</h2>
<p>${ esc( verdict( rows ) ) }</p>
<table><thead><tr><th>Page</th><th>Hook</th><th>CTA</th><th>Visits</th><th>Clicks</th><th>Click rate</th></tr></thead><tbody>
${ rows.map( ( r ) => `<tr><td><a href="/${ r.slug }/">${ r.slug }</a></td><td>${ esc( r.hook ) }</td><td>${ esc( r.cta ) }</td><td>${ r.visits }</td><td>${ r.clicks }</td><td>${ ( rate( r ) * 100 ).toFixed( 1 ) }%</td></tr>` ).join( '\n' ) }
</tbody></table>` );
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Landing page results</title><link rel="stylesheet" href="/assets/style.css"></head><body><main class="stats"><h1>Landing page results</h1>
<p>Last 30 days. Repeat visits are counted again. Known bots are left out.</p>
${ sections.join( '\n' ) || '<p>No pages are live yet.</p>' }</main></body></html>`;
}
