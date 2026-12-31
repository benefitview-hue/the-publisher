// Builds pages/*.md into dist/. Only pages marked "status: live" are built, unless PREVIEW=1.
import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import { checkPage, checkCampaigns } from './src/check.js';

const ROOT = import.meta.dirname;
const OUT = path.join( ROOT, 'dist' );
const PREVIEW = process.env.PREVIEW === '1';
const PAGES = path.resolve( process.env.PAGES_DIR || path.join( ROOT, 'pages' ) );
const site = JSON.parse( fs.readFileSync( process.env.SITE_FILE || path.join( ROOT, 'site.json' ), 'utf8' ) );
const esc = ( s ) => String( s ).replace( /[&<>"]/g, ( c ) => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } )[ c ] );

function parse( file ) {
	const m = fs.readFileSync( path.join( PAGES, file ), 'utf8' ).replace( /\r\n/g, '\n' ).match( /^---\n([\s\S]*?)\n---\n([\s\S]*)$/ );
	if ( ! m ) {
		throw new Error( `${ file }: missing the --- settings block at the top` );
	}
	const meta = Object.fromEntries( m[ 1 ].split( '\n' ).filter( Boolean ).map( ( line ) => {
		const i = line.indexOf( ':' );
		return [ line.slice( 0, i ).trim(), line.slice( i + 1 ).trim() ];
	} ) );
	if ( ! [ 'draft', 'live', 'off' ].includes( meta.status ) ) {
		throw new Error( `${ file }: status must be draft, live or off` );
	}
	return { ...meta, slug: path.basename( file, '.md' ), body: m[ 2 ] };
}

const html = ( title, description, main ) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${ esc( title ) } | ${ esc( site.name ) }</title>
<meta name="description" content="${ esc( description ) }">
<meta name="robots" content="noindex">
<meta property="og:title" content="${ esc( title ) }">
<meta property="og:description" content="${ esc( description ) }">
<meta name="theme-color" content="#10213F">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/style.css">
</head>
<body>${ PREVIEW ? '\n<p class="preview">Preview. This page is not live.</p>' : '' }
${ main }
<footer><div class="wrap">
<p><strong>Independent. Not affiliated with TRS or any government agency.</strong></p>
<p>${ esc( site.name ) } gives general information about public pensions. It is not financial, legal or tax advice. Rules change, and your own record decides your benefit. Confirm with your retirement system before you act.</p>${ site.privacyUrl ? `\n<p><a href="${ esc( site.privacyUrl ) }">Privacy</a></p>` : '' }
</div></footer>
</body>
</html>
`;

function landing( page ) {
	const button = `<a class="button" href="/go/${ page.slug }" rel="nofollow">${ esc( page.cta ) }</a>`;
	const note = page.cta_url ? '' : `\n<p class="note">${ esc( site.callDisclosure || '[Call disclosure goes here]' ) }</p>`;
	const sources = ( page.sources || '' ).split( /\s+/ ).filter( Boolean ).map( ( s ) => `<a href="${ esc( s ) }">${ esc( new URL( s ).hostname ) }</a>` ).join( ', ' );
	return html( page.hook, page.description, `<main>
<section class="hero"><div class="wrap">
<img src="/assets/logo-light.svg" width="190" height="49" alt="${ esc( site.name ) }">
<h1>${ esc( page.hook ) }</h1>
<p class="subhead">${ esc( page.subhead ) }</p>
${ button }${ note }
</div></section>
<section class="body">
${ marked.parse( page.body ) }
<p class="sources">Sources: ${ sources }</p>
</section>
<section class="close"><div class="wrap">
<h2>${ esc( page.close || 'Ready when you are' ) }</h2>
${ button }
</div></section>
</main>` );
}

const all = fs.readdirSync( PAGES ).filter( ( f ) => f.endsWith( '.md' ) ).map( parse );
const pages = all.filter( ( p ) => p.status === 'live' || ( PREVIEW && p.status === 'draft' ) );
const problems = pages.flatMap( ( p ) => checkPage( p, site ).map( ( why ) => `${ p.slug }: ${ why }` ) ).concat( checkCampaigns( pages ) );
if ( problems.length ) {
	console.log( `${ PREVIEW ? 'To fix before these go live' : 'Not published' }:\n- ${ problems.join( '\n- ' ) }` );
	if ( ! PREVIEW ) {
		process.exit( 1 );
	}
}

fs.rmSync( OUT, { recursive: true, force: true } );
fs.cpSync( path.join( ROOT, 'src/assets' ), path.join( OUT, 'assets' ), { recursive: true } );
fs.copyFileSync( path.join( ROOT, 'src/_headers' ), path.join( OUT, '_headers' ) );
for ( const page of pages ) {
	fs.mkdirSync( path.join( OUT, page.slug ), { recursive: true } );
	fs.writeFileSync( path.join( OUT, page.slug, 'index.html' ), landing( page ) );
}
fs.writeFileSync( path.join( OUT, '404.html' ), html( 'Page not found', 'We could not find that page.', '<main><section class="body"><h1>We could not find that page</h1>\n<p>The link may be old or mistyped.</p></section></main>' ) );
fs.writeFileSync( path.join( OUT, 'robots.txt' ), 'User-agent: *\nDisallow: /go/\nDisallow: /stats\n' );
fs.mkdirSync( path.join( ROOT, '.build' ), { recursive: true } );
fs.writeFileSync( path.join( ROOT, '.build/pages.json' ), JSON.stringify( pages.map( ( p ) => ( { slug: p.slug, campaign: p.campaign, hook: p.hook, cta: p.cta, url: p.cta_url || site.bookingUrl } ) ) ) );
console.log( `Built ${ pages.length } of ${ all.length } landing pages into dist/` );
