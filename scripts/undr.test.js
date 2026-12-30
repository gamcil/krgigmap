const assert = require('node:assert/strict');
const test = require('node:test');
const { fetchUndrEvents } = require('./undr');
const { matchEventsToVenues } = require('./venuematcher');

const date = '2026-12-19';
const entry55 = 'ven_5d91cccd-80af-4cb4-953e-bdff93ccf5da';
const lab = 'ven_98158f4a-1e5f-4e91-9458-c0cd16e0b51d';
const announcement = 'https://www.instagram.com/p/announcement/';
const ticket = 'https://example.com/booking/17';

function mockFeeds(t, feeds = {}) {
    const listing = {
        id: 'event-1', venue_id: entry55, venue_location_id: 'sadang',
        datetime: '2026-12-19T15:30:00Z',
        title: '재즈 공연', sets: [{ time: '01:30' }, { time: '00:30' }],
        source_url: announcement, ticket_link: ticket, price: '30,000원',
        musicians: [{ name_ko: '이정은', name_en: 'Lee Jeong Eun' }]
    };
    const payloads = {
        'events.ko.json': [listing, listing],
        'events.en.json': [{ id: listing.id, title: 'Jazz concert' }],
        'venues.en.json': [{ id: entry55, ig_handle: 'entry55_official', name_irl: 'Entry55' }],
        'venue-masters.json': [{
            ig_handle: 'entry55_official',
            locations: [{ location_id: 'sadang', name: 'entry55 사당', address_text: 'Sadang', location_lon: 126.98, location_lat: 37.48 }]
        }],
        ...feeds
    };
    t.mock.method(globalThis, 'fetch', async url => Response.json(payloads[url.split('/').at(-1)]));
}

test('undr uses the same evening for after-midnight sets and joins venue and English metadata', async t => {
    mockFeeds(t);
    const events = await fetchUndrEvents(date, date);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], {
        source: 'undr', genre: 'jazz', undrId: 'event-1', undrVenueId: entry55, undrLocationId: 'sadang',
        title: '재즈 공연', title_en: 'Jazz concert', location: 'entry55 사당',
        venueAddress: 'Sadang', venueCoordinates: [126.98, 37.48],
        date, startTime: '2026-12-20T00:30:00+09:00', showingTimes: ['00:30', '01:30'],
        artists: ['이정은'], eventUrl: announcement, ticketUrls: [ticket], entry: '30,000원'
    });
});

test('invalid undr feeds fail the update', async t => {
    mockFeeds(t, { 'events.ko.json': { error: 'upstream error' } });
    await assert.rejects(fetchUndrEvents(date, date), /Invalid undr.live feed: events.ko.json/);
});

test('undr events missing venue or location IDs remain in the unmatched report', async t => {
    const rows = [
        { id: 'missing-venue', venue_id: null, venue_location_id: 'main', venue_handle: 'unknown-venue' },
        { id: 'missing-location', venue_id: entry55, venue_location_id: null }
    ].map(row => ({ ...row, title: 'Jazz', datetime: '2026-12-19T11:00:00Z', source_url: announcement }));
    mockFeeds(t, { 'events.ko.json': rows });
    const events = await fetchUndrEvents(date, date);
    const { unmatched } = await matchEventsToVenues(events);
    assert.equal(unmatched.length, 2);
    assert.deepEqual(unmatched.map(event => event.undrId), ['missing-venue', 'missing-location']);
    assert.ok(unmatched.every(event => event.unmatchedReason === 'undr.live venue or location ID is missing'));
    assert.equal(unmatched[0].location, 'unknown-venue');
});

test('an explicit undr handle resolves a venue without a feed venue ID', async t => {
    mockFeeds(t, {
        'events.ko.json': [{
            id: 'bottler-event', venue_id: null, venue_location_id: 'main', venue_handle: 'bottler.kr',
            title: 'Jazz', datetime: '2026-12-19T11:00:00Z', source_url: announcement
        }]
    });
    const events = await fetchUndrEvents(date, date);
    const { geojson, unmatched } = await matchEventsToVenues(events);
    assert.equal(unmatched.length, 0);
    assert.equal(geojson.features.find(pin => pin.properties.events.length).properties.name_ko, '보틀러');
    const missingBranch = await matchEventsToVenues([{ ...events[0], undrLocationId: null }]);
    assert.equal(missingBranch.unmatched.length, 1);
});

test('undr retries only the JSON request that fails temporarily', async t => {
    mockFeeds(t);
    const fetchFeeds = globalThis.fetch;
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        assert.ok(options.signal instanceof AbortSignal);
        const file = url.split('/').at(-1);
        const first = !calls.includes(file);
        calls.push(file);
        if (file === 'events.en.json' && first) return new Response(null, { status: 503 });
        return fetchFeeds(url);
    });
    const [event] = await fetchUndrEvents(date, date);
    assert.equal(event.title_en, 'Jazz concert');
    assert.deepEqual(calls, ['events.ko.json', 'events.en.json', 'venues.en.json', 'venue-masters.json', 'events.en.json']);
});

test('undr keeps an untimed show on its advertised day without displaying midnight', async t => {
    mockFeeds(t, {
        'events.ko.json': [{
            id: 'date-only', title: 'Untimed show', venue_id: entry55, venue_location_id: 'sadang',
            datetime: '2026-12-18T15:00:00Z', source_url: announcement, sets: [{ time: null }]
        }]
    });
    const [event] = await fetchUndrEvents(date, date);
    assert.equal(event.date, date);
    assert.equal(event.startTime, undefined);
    assert.equal(event.showingTimes, undefined);
});

test('undr branch IDs select separate Entry55 pins and an unspecified branch stays unmatched', async () => {
    const { geojson, unmatched } = await matchEventsToVenues(['sadang', 'seongsu', 'main'].map(branch => ({
        date, source: 'undr', undrVenueId: entry55, undrLocationId: branch,
        title: 'Entry55 jazz', location: 'entry55 [사당]', venueAddress: 'Branch address'
    })));
    const pins = geojson.features.filter(({ properties }) => properties.events.length);
    assert.equal(pins.length, 2);
    for (const { properties } of pins) {
        const [listing] = properties.events;
        assert.ok(properties.name_ko.includes(listing.undrLocationId === 'sadang' ? '사당' : '성수'));
        assert.equal(listing.venueAddress, undefined);
    }
    assert.equal(unmatched.length, 1);
    assert.equal(unmatched[0].undrLocationId, 'main');
    assert.equal(unmatched[0].venueAddress, 'Branch address');
});

test('undr merges matches by title or ticket while shared announcements and distinct sets stay separate', async () => {
    const undr = {
        date, source: 'undr', undrVenueId: lab, undrLocationId: 'main', eventUrl: announcement,
        title: '리투 크리스마스 공연', title_en: 'Ritu: Christmas Concert in Brazil', showingTimes: ['17:00'], artists: ['리투']
    };
    const kopis = {
        date, source: 'kopis', kopisFacilityId: 'FC003099', kopisStageId: 'FC003099-01',
        title: 'Ritu: Christmas Concert in Brazil', kopisId: 'first-show', eventUrl: 'https://example.com/kopis',
        showingTimes: ['17:00']
    };
    const { geojson, duplicateCount } = await matchEventsToVenues([
        kopis,
        { ...kopis, kopisId: 'PF-other', title: 'Late Set', showingTimes: ['19:00'], ticketUrls: [ticket] },
        { ...kopis, kopisId: 'PF-unrelated', title: 'Unrelated show', showingTimes: ['18:00'], eventUrl: announcement },
        { ...undr, undrId: 'same-title' },
        { ...undr, undrId: 'same-ticket', showingTimes: ['19:00'], ticketUrls: [ticket + '?utm_source=undr'] },
        { ...undr, undrId: 'another-set', title: 'different act', title_en: undefined, showingTimes: ['18:00'] }
    ]);
    assert.equal(duplicateCount, 2);
    const [verified, matched, unrelated, anotherSet] = geojson.features.flatMap(pin => pin.properties.events);
    assert.equal(verified.genre, 'jazz');
    assert.deepEqual(verified.artists, ['리투']);
    assert.deepEqual(verified.additionalSources, [{ source: 'undr', url: announcement }]);
    assert.equal(matched.undrId, 'same-ticket');
    assert.equal(unrelated.undrId, undefined);
    assert.equal(anotherSet.undrId, 'another-set');
});

test('undr and KOPIS match similar titles when the date, set time and credited act agree', async () => {
    const event = {
        source: 'kopis', kopisFacilityId: 'FC002088', kopisStageId: 'FC002088-01',
        title: '문래재즈IN 성탄특집 신소이 크리스마스 콘서트',
        artists: ['신소이', '한현우'], ticketUrls: [ticket]
    };
    const set = {
        source: 'undr', undrVenueId: 'ven_2eaeb123-58e7-4f8a-8d9f-a5c99bbe5ce0', undrLocationId: 'main',
        title: '신소이 크리스마스 콘썰트', eventUrl: announcement
    };
    const dates = [['2026-12-24', '19:30'], ['2026-12-25', '17:00']];
    const { geojson, duplicateCount } = await matchEventsToVenues([
        ...dates.flatMap(([date, time]) => [
            { ...event, date, showingTimes: [time] },
            { ...set, date, undrId: date, showingTimes: [time] }
        ]),
        { ...set, date: dates[1][0], undrId: 'late-set', showingTimes: ['21:00'] },
        { ...event, date: dates[1][0], title: '문래재즈IN: 크리스마스 콘서트', showingTimes: ['15:00'] },
        { ...set, date: dates[1][0], title: '크리스마스 콘서트', undrId: 'generic-title', showingTimes: ['15:00'] },
        { ...event, date: dates[1][0], title: '신소이 크리스마스 콘서트 1부', showingTimes: ['14:00'] },
        { ...set, date: dates[1][0], title: '신소이 크리스마스 콘서트 2부', artists: ['신소이'], undrId: 'numbered-set', showingTimes: ['14:00'] },
        { ...event, date: dates[1][0], showingTimes: ['16:00'] },
        { ...set, date: dates[1][0], artists: ['다른 가수'], undrId: 'different-artist', showingTimes: ['16:00'] }
    ]);
    assert.equal(duplicateCount, 2);
    const listings = geojson.features.flatMap(pin => pin.properties.events);
    const merged = listings.filter(row => row.source === 'kopis' && row.genre === 'jazz');
    assert.deepEqual(merged.map(row => [row.date, row.showingTimes[0]]), dates);
    assert.deepEqual(merged[1].additionalSources, [{ source: 'undr', url: announcement }]);
    assert.deepEqual(listings.filter(row => row.source === 'undr').map(row => row.undrId),
        ['late-set', 'generic-title', 'numbered-set', 'different-artist']);
});

test('undr uses a unique branch booking page and keeps other branchless shows visible without pins', async t => {
    const listing = {
        venue_id: entry55, venue_location_id: 'main', datetime: '2026-12-19T10:00:00Z',
        title: 'Jazz concert', source_url: announcement
    };
    mockFeeds(t, {
        'events.ko.json': [
            { ...listing, id: 'branch-booking', ticket_link: 'https://m.booking.naver.com/booking/12/bizes/1216344/items/42' },
            { ...listing, id: 'branch-unknown' }
        ],
        'venues.en.json': [{ id: entry55, ig_handle: 'entry55_official', name_irl: 'Entry55', location_lon: 127.0568, location_lat: 37.5449 }],
        'venue-masters.json': [{
            ig_handle: 'entry55_official',
            locations: [
                { location_id: 'seongsu', name: 'entry55 성수', booking_link: 'https://booking.naver.com/booking/12/bizes/1216344' },
                { location_id: 'sadang', name: 'entry55 사당', booking_link: 'https://booking.naver.com/booking/12/bizes/764264' }
            ]
        }]
    });
    const events = await fetchUndrEvents(date, date);
    const { geojson, areaEvents, unmatched } = await matchEventsToVenues(events);
    assert.deepEqual(unmatched, []);
    const pins = geojson.features.filter(pin => pin.properties.events.length);
    assert.equal(pins.length, 1);
    assert.match(pins[0].properties.name_ko, /성수/);
    assert.equal(pins[0].properties.events[0].undrId, 'branch-booking');
    assert.equal(areaEvents[0].undrId, 'branch-unknown');
    assert.equal(areaEvents[0].branchUnspecified, true);
    assert.equal(areaEvents[0].venueCoordinates, undefined);
});

test('an undr schedule listing without a time merges into the matching timed performance', async t => {
    const listing = {
        venue_id: entry55, venue_location_id: 'sadang', title: '류다빈 트리오',
        musicians: [{ name_ko: '전창민' }, { name_ko: '이은마루' }]
    };
    mockFeeds(t, {
        'events.ko.json': [
            { ...listing, id: 'schedule', datetime: date + 'T00:00:00+09:00', source_url: announcement, price: '20,000원' },
            { ...listing, id: 'timed', datetime: date + 'T20:00:00+09:00', source_url: announcement + 'detail' },
            { ...listing, id: 'other-branch', venue_location_id: 'seongsu', datetime: date + 'T00:00:00+09:00', source_url: announcement }
        ]
    });
    const { geojson, duplicateCount } = await matchEventsToVenues(await fetchUndrEvents(date, date));
    const listings = geojson.features.flatMap(pin => pin.properties.events);
    assert.equal(duplicateCount, 1);
    const event = listings.find(row => row.undrLocationId === 'sadang');
    assert.equal(event.undrId, 'timed');
    assert.deepEqual(event.showingTimes, ['20:00']);
    assert.deepEqual(event.artists, ['전창민', '이은마루']);
    assert.equal(event.entry, '20,000원');
    assert.ok(listings.some(row => row.undrId === 'other-branch'));
});

test('undr keeps separate sets and leaves untimed rows alone when either set could match', async t => {
    const listing = {
        venue_id: entry55, venue_location_id: 'sadang', title: '재즈 트리오', source_url: announcement
    };
    mockFeeds(t, {
        'events.ko.json': [
            { ...listing, id: 'early', datetime: date + 'T19:00:00+09:00' },
            { ...listing, id: 'late', datetime: date + 'T21:00:00+09:00' },
            { ...listing, id: 'untimed', datetime: date + 'T00:00:00+09:00' },
            { ...listing, id: 'full-schedule', title: '다른 트리오', datetime: date + 'T19:00:00+09:00', sets: [{ time: '21:00' }] },
            { ...listing, id: 'partial-schedule', title: '다른 트리오', datetime: date + 'T21:00:00+09:00' }
        ]
    });
    const { geojson, duplicateCount } = await matchEventsToVenues(await fetchUndrEvents(date, date));
    const listings = geojson.features.flatMap(pin => pin.properties.events);
    assert.equal(duplicateCount, 1);
    assert.deepEqual(listings.map(event => [event.undrId, event.showingTimes]), [
        ['early', ['19:00']], ['late', ['21:00']], ['untimed', undefined], ['full-schedule', ['19:00', '21:00']]
    ]);
});
