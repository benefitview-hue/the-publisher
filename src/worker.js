import { DurableObject } from 'cloudflare:workers';
import pages from '../.build/pages.json';
import { statsPage } from './stats.js';

const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|curl|wget|python|monitor/i;

// Daily totals only. No cookies, IP addresses or visitor details are stored.
export class Counter extends DurableObject {
	constructor( ctx, env ) {
		super( ctx, env );
		ctx.storage.sql.exec( 'CREATE TABLE IF NOT EXISTS counts (day TEXT, slug TEXT, visits INTEGER DEFAULT 0, clicks INTEGER DEFAULT 0, PRIMARY KEY (day, slug))' );
	}

	add( slug, kind ) {
		const column = kind === 'click' ? 'clicks' : 'visits';
		this.ctx.storage.sql.exec( `INSERT INTO counts (day, slug, ${ column }) VALUES (date('now'), ?, 1) ON CONFLICT (day, slug) DO UPDATE SET ${ column } = ${ column } + 1`, slug );
	}

	totals() {
		const rows = this.ctx.storage.sql.exec( "SELECT slug, SUM(visits) AS visits, SUM(clicks) AS clicks FROM counts WHERE day > date('now', '-30 days') GROUP BY slug" ).toArray();
		return Object.fromEntries( rows.map( ( { slug, visits, clicks } ) => [ slug, { visits, clicks } ] ) );
	}
}

async function allowed( request, password ) {
	const given = atob( ( request.headers.get( 'Authorization' ) || '' ).match( /^Basic ([A-Za-z0-9+/=]+)$/ )?.[ 1 ] || '' );
	const hash = ( s ) => crypto.subtle.digest( 'SHA-256', new TextEncoder().encode( s ) );
	const [ a, b ] = await Promise.all( [ hash( given.slice( given.indexOf( ':' ) + 1 ) ), hash( password ) ] );
	return crypto.subtle.timingSafeEqual( a, b );
}

export default {
	async fetch( request, env, ctx ) {
		const url = new URL( request.url );
		const [ , first, second ] = url.pathname.split( '/' );
		const counter = env.COUNTER.get( env.COUNTER.idFromName( 'all' ) );
		const isPerson = request.method === 'GET' && ! BOTS.test( request.headers.get( 'User-Agent' ) || 'bot' ) && ! /prefetch|prerender/.test( request.headers.get( 'Sec-Purpose' ) || '' );
		// A failed count must never break the page.
		const count = ( slug, kind ) => isPerson && ctx.waitUntil( counter.add( slug, kind ).catch( ( e ) => console.error( 'count failed', e ) ) );

		if ( first === 'stats' && ! second ) {
			// Without a password set, the results page does not exist.
			if ( ! env.STATS_PASSWORD ) {
				return new Response( 'Not found', { status: 404 } );
			}
			if ( ! await allowed( request, env.STATS_PASSWORD ).catch( () => false ) ) {
				return new Response( 'Password needed', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Landing page results"' } } );
			}
			return new Response( statsPage( pages, await counter.totals() ), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } } );
		}

		if ( first === 'go' ) {
			const page = pages.find( ( p ) => p.slug === second );
			if ( page?.url ) {
				count( page.slug, 'click' );
				const to = new URL( page.url );
				to.searchParams.set( 'utm_source', 'landing-page' );
				to.searchParams.set( 'utm_campaign', page.campaign );
				to.searchParams.set( 'utm_content', page.slug );
				return new Response( null, { status: 302, headers: { Location: to.href, 'Cache-Control': 'no-store' } } );
			}
		}

		const response = await env.ASSETS.fetch( request );
		if ( [ 200, 304 ].includes( response.status ) && url.pathname === `/${ first }/` && pages.some( ( p ) => p.slug === first ) ) {
			count( first, 'visit' );
		}
		return response;
	},
};
