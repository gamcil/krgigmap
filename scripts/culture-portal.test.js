const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { buildCultureMap, buildCulturePreview, buildCultureVenueReview, fetchCultureSnapshot } = require('./culture-portal');

const start = '2026-12-15';
const end = '2027-01-14';
const listing = {
    title: '전시 &lt;색 &amp; 빛&gt;', startDate: '20260601', endDate: '20261231',
    place: '박물관', gpsX: '127.01', gpsY: '37.51'
};

test('venue review shows both API records for rejected listings only', () => {
    const snapshot = {
        start, end, genre: 'festival',
        items: [
            { ...listing, seq: '1', place: '목록 공연장' },
            { ...listing, seq: '2', place: '박물관' },
            { ...listing, seq: '3', place: '원도심 일원, 의림지 일원' }
        ],
        details: [
            { ...listing, seq: '1', place: '상세 공연장', placeAddr: '서울특별시 중구 마른내로 38',
                placeSeq: '123', gpsX: '127.02', gpsY: '37.52', contents1: 'omitted' }
        ]
    };
    const preview = buildCulturePreview(snapshot, [{ name_ko: '박물관', lat: 37.51, lng: 127.01 }]);
    assert.deepEqual(buildCultureVenueReview(snapshot, preview), {
        start, end, genre: 'festival', listings: [{
            cultureId: '1', title: '전시 <색 & 빛>', startDate: '2026-06-01', endDate: '2026-12-31',
            reason: 'Listing and detail coordinates disagree',
            listing: { name: '목록 공연장', address: null, culturePlaceId: null, latitude: '37.51', longitude: '127.01' },
            detail: { name: '상세 공연장', address: '서울특별시 중구 마른내로 38', culturePlaceId: '123',
                latitude: '37.52', longitude: '127.02' }
        }]
    });
});

test('a festival with no coordinates needs a venue name and exact street address to get a pin', () => {
    const venue = { name_ko: '서울영화센터', alias: ['4층 시네마라운지'], lat: 37.5641616, lng: 126.9921085,
        address_ko: '서울특별시 중구 마른내로 38' };
    const base = { title: '상영회', startDate: '20261215', endDate: '20261216' };
    const events = [
        { ...base, seq: '1', place: '4층 시네마라운지', placeAddr: '서울시 중구 마른내로 38 (초동)' },
        { ...base, seq: '2', place: '4층 시네마라운지', placeAddr: '서울시 중구 마른내로 38-1' },
        { ...base, seq: '3', place: '서울영화센터 일원', placeAddr: venue.address_ko, title: '축제' }
    ];
    const map = buildCultureMap(buildCulturePreview({ start, end, genre: 'festival', items: events, details: events }, [venue]));
    assert.deepEqual(map.features.map(feature => feature.properties.events[0].cultureId), ['1']);
    assert.deepEqual(map.areaEvents.map(event => [event.cultureId, event.locationUnpinned]), [['2', true], ['3', undefined]]);
});

test('exhibitions keep their full run and rental notices stay out of the preview', () => {
    const listed = (seq, values) => ({...listing, seq, ...values});
    const snapshot = { start, end, items: [
        listed('1'), listed('2', {title: '2026년 정기 대관 모집'}),
        listed('3', {place: '종로문화재단'}), listed('4', {place: '신규 갤러리'}),
        listed('5', {place: '다른 전시장'}), listed('6', {place: '상세 없는 갤러리'}),
        listed('7', {endDate: '20261214'})
    ], details: [
        listed('4', {place: '신규 갤러리', placeSeq: '55', placeAddr: '서울 전시장 주소',
            url: 'https://example.org/exhibitions?id=4&amp;type=1'}),
        listed('5', {place: '다른 전시장', placeSeq: '56', placeAddr: '서울 전시장 주소', gpsY: '37.61'})
    ] };
    const preview = buildCulturePreview(snapshot, [{name_ko: '박물관', lng: 127.01, lat: 37.51}]);
    assert.deepEqual(preview.counts, {
        listed: 7, withDetails: 2, exhibitions: 5, excluded: 2, matched: 1, proposed: 1, review: 3
    });
    const [matched, organizer, proposed, conflicting, missingDetails] = preview.exhibitions;
    assert.equal(matched.title, '전시 <색 & 빛>');
    assert.equal(matched.startDate, '2026-06-01');
    assert.equal(matched.endDate, '2026-12-31');
    assert.equal(matched.venue.matched.name, '박물관');
    assert.equal(organizer.venue.reason, 'Venue name may identify the organizer');
    assert.equal(proposed.eventUrl, 'https://example.org/exhibitions?id=4&type=1');
    assert.equal(proposed.venue.candidate.culturePlaceId, '55');
    assert.match(conflicting.venue.reason, /coordinates disagree/);
    assert.match(missingDetails.venue.reason, /needs a detail record/);
    const map = buildCultureMap(preview);
    assert.equal(map.features.length, 2);
    assert.deepEqual(map.features.map(pin => pin.properties.events.map(event => event.cultureId)), [['1'], ['4']]);
    assert.equal(map.features[0].properties.events[0].startDate, '2026-06-01');
});

test('rooms with the same Culture Portal venue ID, address and coordinates share a pin', () => {
    const museum = { ...listing, seq: '1', place: '국립중앙박물관', placeSeq: '984',
        placeAddr: '서울특별시 용산구 서빙고로 137 국립중앙박물관' };
    const room = { ...museum, seq: '2', place: '국립중앙박물관 대강당' };
    const secondRoom = { ...museum, seq: '3', place: '국립중앙박물관 상설전시관' };
    const rows = [room, museum, secondRoom];
    const preview = buildCulturePreview({ start, end, items: rows, details: rows }, []);
    const map = buildCultureMap(preview);
    assert.equal(preview.counts.review, 0);
    assert.equal(map.features.length, 1);
    assert.equal(map.features[0].properties.name_ko, museum.place);
    assert.deepEqual(map.features[0].properties.events.map(({ cultureId, stage }) => [cultureId, stage]),
        [['2', room.place], ['1', undefined], ['3', secondRoom.place]]);
});

test('conflicting addresses or coordinates for one Culture Portal venue ID require review', () => {
    const first = { ...listing, seq: '1', placeSeq: '99', placeAddr: '서울 용산구 서빙고로 137' };
    const conflicts = [{ gpsY: '37.61' }, { placeAddr: '서울 용산구 서빙고로 137-1' }];
    for (const conflict of conflicts) {
        const rows = [first, { ...first, seq: '2', ...conflict }];
        const preview = buildCulturePreview({ start, end, items: rows, details: rows }, []);
        assert.equal(preview.counts.review, 2);
        assert.equal(preview.counts.proposed, 0);
        assert.equal(buildCultureMap(preview).features.length, 0);
    }
});

test('festival query publishes known sites, multi-site events and unpinned locations', async t => {
    const rows = {
        '1': '<place>청계광장 일대</place><placeAddr>서울 청계천로 1</placeAddr><gpsX>126.978</gpsX><gpsY>37.569</gpsY><eventTime>18:00–22:00</eventTime>',
        '2': '<place>원도심 일원, 의림지 일원</place><placeAddr>제천시 동명로 77</placeAddr><gpsX>128.205</gpsX><gpsY>37.132</gpsY>',
        '3': '<place>낙산해변 알바트로스 광장 일원</place><placeAddr>양양군 해맞이길 55</placeAddr>'
    };
    const item = id => `<item><seq>${id}</seq><title>겨울 축제</title><startDate>20261216</startDate><endDate>20261230</endDate>${rows[id]}</item>`;
    t.mock.method(globalThis, 'fetch', async url => {
        const id = url.searchParams.get('seq');
        if (!id) {
            assert.equal(url.searchParams.get('realmCode'), 'F000');
            assert.equal(url.searchParams.get('serviceTp'), 'B');
        }
        const items = id ? item(id) : Object.keys(rows).map(item).join('');
        return new Response(`<response><header><resultCode>00</resultCode></header><body><totalCount>3</totalCount><items>${items}</items></body></response>`);
    });
    const snapshot = await fetchCultureSnapshot(start, end, 'test-key', { genre: 'festival' });
    const map = buildCultureMap(buildCulturePreview(snapshot, []));
    assert.deepEqual(map.features.map(pin => pin.properties.events.map(event => event.cultureId)), [['1']]);
    assert.equal(map.features[0].properties.events[0].schedule, '18:00–22:00');
    assert.deepEqual(map.areaEvents.map(event => [event.cultureId, event.locationUnpinned]), [['2', undefined], ['3', undefined]]);
    assert.ok(map.areaEvents.every(event => event.genre === 'festival' && event.endDate === '2026-12-30'));
});

test('festival area locations use a regional center and duplicate notices stay out', () => {
    const registry = [{ name_ko: '제천예술의전당', address_ko: '충청북도 제천시 동명로 77', lng: 128.208, lat: 37.135 }];
    const market = { ...listing, seq: '1', title: '겨울 마켓', area: '충북', place: '원도심 일원, 의림지 일원',
        placeAddr: '충청북도 제천시 동명로 77', gpsX: '', gpsY: '' };
    const items = [market, { ...market, seq: '2' }, { ...market, seq: '3', title: '[참가자 모집] 연주 콩쿠르' }];
    const preview = buildCulturePreview({start, end, genre: 'festival', items, details: items}, registry);
    const { areaEvents } = buildCultureMap(preview);
    assert.equal(preview.counts.excluded, 2);
    assert.deepEqual(areaEvents.map(({ cultureId, regionLabel, areaCenter }) => [cultureId, regionLabel, areaCenter]),
        [['1', '충청북도 제천시', [128.208, 37.135]]]);
});

test('the wider listing query paginates and fetches details only for exhibitions in the publication window', async t => {
    const calls = [];
    let duplicatePage = true;
    t.mock.method(globalThis, 'fetch', async url => {
        assert.equal(url.searchParams.get('serviceKey'), 'test+key=');
        const page = url.searchParams.get('PageNo');
        if (page) {
            calls.push(page);
            assert.equal(url.searchParams.get('realmCode'), 'D000');
            assert.equal(url.searchParams.get('from'), '20251215');
            assert.equal(url.searchParams.get('to'), '20270114');
        }
        const seq = url.searchParams.get('seq');
        if (seq) calls.push('detail:' + seq);
        const ongoing = '<item><seq>101</seq><title>전시</title><startDate>20260101</startDate><endDate>20270201</endDate></item>';
        const expired = '<item><seq>102</seq><title>종료된 전시</title><startDate>20260101</startDate><endDate>20261214</endDate></item>';
        const future = '<item><seq>103</seq><title>예정된 전시</title><startDate>20270115</startDate><endDate>20270301</endDate></item>';
        const items = page === '1'
            ? Array.from({length: 100}, (_, index) => '<item><seq>' + (index + 1) + '</seq><title>대관 모집</title></item>').join('')
            : page === '2' && duplicatePage ? ongoing.replace('101', '100') + expired + future
                : page === '2' ? ongoing + expired + future : ongoing;
        if (page === '2') duplicatePage = false;
        return new Response('<response><header><resultCode>00</resultCode></header><body><totalCount>103</totalCount>' +
            '<items>' + items + '</items></body></response>');
    });
    const snapshot = await fetchCultureSnapshot(start, end, 'test+key=', { listingStart: '2025-12-15' });
    assert.equal(snapshot.items.length, 103);
    assert.deepEqual(snapshot.details.map(detail => detail.seq), ['101']);
    const preview = buildCulturePreview(snapshot, []);
    assert.equal(preview.start, start);
    assert.deepEqual(preview.exhibitions.map(({startDate, endDate}) => [startDate, endDate]), [['2026-01-01', '2027-02-01']]);
    assert.deepEqual(calls, ['1', '2', '1', '2', 'detail:101']);
});

test('transient errors retry and successful details survive daily quota exhaustion', async t => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'gigmap-culture-test-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));
    const cacheFile = path.join(directory, 'details.json');
    const calls = [];
    let listingAttempts = 0;
    let retry = true;
    let dailyQuotaUsed = true;
    const row = seq => '<item><seq>' + seq + '</seq><title>전시</title></item>';
    const result = items => '<response><header><resultCode>00</resultCode></header>' +
        '<body><totalCount>2</totalCount><items>' + items + '</items></body></response>';
    const rateLimit = code => new Response('<OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>' + code +
        '</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>', { status: 429 });

    t.mock.method(globalThis, 'fetch', async url => {
        const id = url.searchParams.get('seq');
        calls.push(id || 'list');
        if (!id) {
            listingAttempts++;
            if (listingAttempts === 1) throw new TypeError('fetch failed');
            if (listingAttempts === 2) return new Response(null, { status: 503 });
            return new Response(result(row('1') + row('2')));
        }
        if (id === '1' && retry) {
            retry = false;
            return rateLimit('23');
        }
        if (id === '2' && dailyQuotaUsed) return rateLimit('22');
        return new Response(result(row(id)));
    });

    const fetchPreview = () => fetchCultureSnapshot(start, end, 'test-key', { cacheFile });
    await assert.rejects(fetchPreview, /429 \(API code 22\)/);
    assert.deepEqual(calls.splice(0), ['list', 'list', 'list', '1', '1', '2']);
    assert.deepEqual(Object.keys(JSON.parse(await fs.readFile(cacheFile, 'utf8'))), ['1']);
    dailyQuotaUsed = false;
    const snapshot = await fetchPreview();
    assert.deepEqual(calls, ['list', '2']);
    assert.deepEqual(snapshot.details.map(detail => detail.seq), ['1', '2']);
});
