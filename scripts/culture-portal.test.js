const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { buildExhibitionMap, buildExhibitionPreview, fetchExhibitionSnapshot } = require('./culture-portal');

const start = '2026-12-15';
const end = '2027-01-14';
const listing = {
    title: '전시 &lt;색 &amp; 빛&gt;', startDate: '20260601', endDate: '20261231',
    place: '박물관', gpsX: '127.01', gpsY: '37.51'
};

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
    const preview = buildExhibitionPreview(snapshot, [{name_ko: '박물관', lng: 127.01, lat: 37.51}]);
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
    const map = buildExhibitionMap(preview);
    assert.equal(map.features.length, 2);
    assert.deepEqual(map.features.map(pin => pin.properties.events.map(event => event.cultureId)), [['1'], ['4']]);
    assert.equal(map.features[0].properties.events[0].startDate, '2026-06-01');
});

test('conflicting coordinates for one Culture Portal venue ID require review', () => {
    const first = {...listing, seq: '1', placeSeq: '99', placeAddr: '서울 전시장 주소'};
    const second = {...first, seq: '2', gpsY: '37.61'};
    const preview = buildExhibitionPreview({start, end, items: [first, second], details: [first, second]}, []);
    assert.equal(preview.counts.review, 2);
    assert.equal(preview.counts.proposed, 0);
});

test('the live preview paginates exhibitions and fetches details for non-rental listings', async t => {
    const calls = [];
    t.mock.method(globalThis, 'fetch', async url => {
        assert.equal(url.searchParams.get('serviceKey'), 'test+key=');
        const page = url.searchParams.get('PageNo');
        if (page) {
            calls.push(page);
            assert.equal(url.searchParams.get('realmCode'), 'D000');
            assert.equal(url.searchParams.get('from'), '20261215');
        }
        const seq = url.searchParams.get('seq');
        if (seq) calls.push('detail:' + seq);
        const items = page === '1'
            ? Array.from({length: 100}, (_, index) => '<item><seq>' + (index + 1) + '</seq><title>대관 모집</title></item>').join('')
            : '<item><seq>101</seq><title>전시</title></item>';
        return new Response('<response><header><resultCode>00</resultCode></header><body><totalCount>101</totalCount>' +
            '<items>' + items + '</items></body></response>');
    });
    const snapshot = await fetchExhibitionSnapshot(start, end, 'test+key=');
    assert.equal(snapshot.items.length, 101);
    assert.equal(snapshot.details[0].seq, '101');
    assert.deepEqual(calls, ['1', '2', 'detail:101']);
});

test('rate-limited requests retry and successful details survive an interrupted run', async t => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'gigmap-culture-test-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));
    const cacheFile = path.join(directory, 'details.json');
    const calls = [];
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
        if (!id) return new Response(result(row('1') + row('2')));
        if (id === '1' && retry) {
            retry = false;
            return rateLimit('23');
        }
        if (id === '2' && dailyQuotaUsed) return rateLimit('22');
        return new Response(result(row(id)));
    });

    const fetchPreview = () => fetchExhibitionSnapshot(start, end, 'test-key', { cacheFile });
    await assert.rejects(fetchPreview, /429 \(API code 22\)/);
    assert.deepEqual(calls.splice(0), ['list', '1', '1', '2']);
    assert.deepEqual(Object.keys(JSON.parse(await fs.readFile(cacheFile, 'utf8'))), ['1']);
    dailyQuotaUsed = false;
    const snapshot = await fetchPreview();
    assert.deepEqual(calls, ['list', '2']);
    assert.deepEqual(snapshot.details.map(detail => detail.seq), ['1', '2']);
});
