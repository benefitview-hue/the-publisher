import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPage, checkCampaigns } from '../src/check.js';
import { verdict } from '../src/stats.js';

const site = { bookingUrl: 'https://example.com/book', callDisclosure: 'You will talk to a licensed agent.' };
const good = { slug: 'a-page', campaign: 'c', audience: 'a', hook: 'A hook', subhead: 's', cta: 'Book', description: 'd', sources: 'https://example.com/a https://example.com/b', approved: '2026-12-31', body: 'Text' };
const fails = ( change, pattern, s = site ) => assert.match( checkPage( { ...good, ...change }, s ).join( '; ' ), pattern );

test( 'a finished page passes', () => assert.deepEqual( checkPage( good, site ), [] ) );
test( 'a page needs an approval date', () => fails( { approved: '' }, /approved/ ) );
test( 'a page needs somewhere to send people', () => fails( {}, /nowhere to go/, { ...site, bookingUrl: '' } ) );
test( 'unsafe CTA links are refused', () => fails( { cta_url: 'javascript:alert(1)' }, /nowhere to go/ ) );
test( 'a booked call needs a disclosure', () => fails( {}, /callDisclosure/, { ...site, callDisclosure: '' } ) );
test( 'sources are required and must be links', () => {
	fails( { sources: '' }, /"sources" is missing/ );
	fails( { sources: 'my notes' }, /https/ );
} );
test( 'risky claims are refused', () => {
	for ( const hook of [ 'Guaranteed income', 'Act now', 'Only 3 spots left', 'Official TRS notice', 'TRS-approved plan', 'Double your pension' ] ) {
		assert.equal( checkPage( { ...good, hook }, site ).length, 1, hook );
	}
} );
test( 'reserved and odd file names are refused', () => {
	fails( { slug: 'stats' }, /file name/ );
	fails( { slug: 'My Page' }, /file name/ );
} );
test( 'pages in a campaign need different hooks and CTAs', () => {
	assert.equal( checkCampaigns( [ good, { ...good, slug: 'b' } ] ).length, 2 );
	assert.equal( checkCampaigns( [ good, { ...good, slug: 'b', campaign: 'other' } ] ).length, 0 );
} );
test( 'a winner is named only with enough visits and a clear gap', () => {
	const row = ( slug, visits, clicks ) => ( { slug, visits, clicks } );
	assert.match( verdict( [ row( 'a', 50, 20 ), row( 'b', 50, 1 ) ] ), /Too early/ );
	assert.match( verdict( [ row( 'a', 500, 26 ), row( 'b', 500, 25 ) ] ), /No clear winner/ );
	assert.match( verdict( [ row( 'a', 500, 20 ), row( 'b', 500, 60 ) ] ), /b is winning/ );
	assert.match( verdict( [ row( 'a', 500, 0 ), row( 'b', 500, 0 ) ] ), /No clear winner/ );
} );
