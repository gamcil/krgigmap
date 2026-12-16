const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fetchKopisEvents, listPerformances, normalizePerformance, requestKopis } = require('./kopis');
const { matchEventsToVenues } = require('./venuematcher');
const { reconcileVenues } = require('./import-kopis-venues');
const { loadShowdeeEvents } = require('./showdee');
const { buildEventData } = require('./update');
const { venueDisplayName, kopisVenueDetails } = require('./venue-details');

const date = '2027-01-09';
const booking = 'https://nol.yanolja.com/ticket/products/26016745';

test('KOPIS detail fields produce one event per scheduled day with booking links', () => {
    const first = { mt20id: 'PF1', prfnm: 'Fixture', prfpdfrom: '2027.01.08', prfpdto: '2027.01.10' };
    const detail = {
        mt10id: 'FC001910', mt13id: 'FC001910-04', dtguidance: '금요일(19:00), 토요일 ~ 일요일(17:00,20:00)',
        prfcast: '밴드A, 밴드B 등', relates: { relate: { relateurl: booking } }
    };
    const shows = normalizePerformance(first, detail, date, '2027-01-10');
    assert.deepEqual(shows.map(show => show.date), [date, '2027-01-10']);
    assert.deepEqual(shows[0].showingTimes, ['17:00', '20:00']);
    assert.deepEqual(shows[0].artists, ['밴드A', '밴드B']);
    assert.deepEqual(shows[0].ticketUrls, [booking]);
    assert.equal(shows[0].kopisStageId, 'FC001910-04');
});

test('a run with explicit weekdays leaves unstated dates out of the map', () => {
    const listing = { mt20id: 'PF1', prfnm: 'Fixture', prfpdfrom: '2027.01.08', prfpdto: '2027.01.10' };
    const shown = normalizePerformance(listing, { dtguidance: '금요일(19:00), 일요일(17:00)' }, '2027-01-08', '2027-01-10');
    assert.deepEqual(shown.map(event => event.date), ['2027-01-08', '2027-01-10']);
});

test('overseas performances stay out when KOPIS identifies the region or labels the venue', () => {
    const listing = { mt20id: 'PF1', prfnm: 'Fixture', prfpdfrom: '2027.01.09', prfpdto: '2027.01.09' };
    const detail = { dtguidance: '토요일(19:00)' };
    assert.deepEqual(normalizePerformance({ ...listing, area: '해외' }, detail, date, date), []);
    assert.deepEqual(normalizePerformance(listing, { ...detail, fcltynm: 'MoN Takanawa [일본 도쿄]' }, date, date), []);
    assert.equal(normalizePerformance({ ...listing, prfnm: '일본 음악 콘서트' }, detail, date, date).length, 1);
});

test('an opt-in stage trial fetches plays and musicals with their own genres', async t => {
    const requestedGenres = [];
    t.mock.method(globalThis, 'fetch', async url => {
        const genre = url.searchParams.get('shcate');
        if (genre) {
            requestedGenres.push(genre);
            const id = genre === 'AAAA' ? 'PF1' : 'PF2';
            return new Response('<dbs><db><mt20id>' + id + '</mt20id><prfnm>Fixture</prfnm>' +
                '<prfpdfrom>2027.01.09</prfpdfrom><prfpdto>2027.01.10</prfpdto></db></dbs>');
        }
        const id = url.pathname.split('/').at(-1);
        return new Response('<dbs><db><mt20id>' + id + '</mt20id>' +
            '<dtguidance>토요일(14:00,19:00)</dtguidance></db></dbs>');
    });
    const events = await fetchKopisEvents(date, '2027-01-10', 'test-key', { genreCodes: ['AAAA', 'GGGA'] });
    assert.deepEqual(requestedGenres, ['AAAA', 'GGGA']);
    assert.deepEqual(events.map(event => [event.genre, event.date, event.showingTimes]), [
        ['play', date, ['14:00', '19:00']],
        ['musical', date, ['14:00', '19:00']]
    ]);
});

test('holiday hours apply on Christmas rather than the only unscheduled weekday', () => {
    const listing = { mt20id: 'PF1', prfnm: 'Fixture', prfpdfrom: '2026.12.24', prfpdto: '2026.12.27' };
    const detail = { dtguidance: '목요일 ~ 금요일(19:30), 일요일(17:00), HOL(14:00,18:00)' };
    const shown = normalizePerformance(listing, detail, '2026-12-24', '2026-12-27', 'AAAA');
    assert.deepEqual(shown.map(event => [event.date, event.showingTimes]), [
        ['2026-12-24', ['19:30']],
        ['2026-12-25', ['14:00', '18:00']],
        ['2026-12-27', ['17:00']]
    ]);
});

test('holiday hours cover the full Seollal break and its substitute day', () => {
    const listing = { mt20id: 'PF1', prfnm: 'Fixture', prfpdfrom: '2027.02.05', prfpdto: '2027.02.10' };
    const detail = { dtguidance: '금요일(19:30), 공휴일(15:00)' };
    const shown = normalizePerformance(listing, detail, '2027-02-05', '2027-02-10', 'GGGA');
    assert.deepEqual(shown.map(event => [event.date, event.showingTimes]), [
        ['2027-02-05', ['19:30']],
        ['2027-02-06', ['15:00']],
        ['2027-02-07', ['15:00']],
        ['2027-02-08', ['15:00']],
        ['2027-02-09', ['15:00']]
    ]);
});

test('an HTTP 200 service-key error stops the KOPIS fetch without exposing the key', async t => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(
        '<dbs><db><returncode>02</returncode><errmsg>Invalid key</errmsg></db></dbs>'
    ));
    await assert.rejects(fetchKopisEvents(date, date, 'private-test-key'), error => {
        assert.match(error.message, /service error 02/);
        assert.doesNotMatch(error.message, /private-test-key/);
        return true;
    });
    assert.equal(fetch.mock.callCount(), 1);
});

test('KOPIS retries the same list window when the first three attempts fail', async t => {
    const responses = [400, 503, 400].map(status => new Response('', { status }));
    responses.push(new Response('<dbs><db><mt20id>PF1</mt20id></db></dbs>'));
    const fetch = t.mock.method(globalThis, 'fetch', async () => responses.shift());
    const rows = await listPerformances('2027-09-21', '2027-10-21', 'test-key', 'GGGA');
    assert.deepEqual(rows, [{ mt20id: 'PF1' }]);
    assert.equal(fetch.mock.callCount(), 4);
    assert.equal(new Set(fetch.mock.calls.map(call => call.arguments[0].href)).size, 1);
});

test('KOPIS HTTP 403 fails immediately and identifies the affected list page', async t => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('private-test-key', { status: 403 }));
    const parameters = { stdate: '20261215', eddate: '20270114', shcate: 'CCCA', cpage: 2 };
    await assert.rejects(requestKopis('pblprfr', 'private-test-key', parameters), {
        message: 'KOPIS HTTP 403 for pblprfr (CCCA, 20261215–20270114, page 2)'
    });
    assert.equal(fetch.mock.callCount(), 1);
});

test('one unfiltered list covers all KOPIS genres and only the failed detail is retried', async t => {
    const requests = [];
    let detailFailed = false;
    const names = [
        '대중음악', '서양음악(클래식)', '한국음악(국악)', '연극', '뮤지컬',
        '무용(서양/한국무용)', '대중무용', '서커스/마술', '복합'
    ];
    t.mock.method(globalThis, 'fetch', async url => {
        const id = url.pathname.split('/').at(-1);
        requests.push(id);
        if (id === 'pblprfr') {
            assert.equal(url.searchParams.has('shcate'), false);
            assert.equal(url.searchParams.get('rows'), '100');
            const listings = names.map((name, index) =>
                `<db><mt20id>PF${index + 1}</mt20id><prfnm>Fixture</prfnm><genrenm>${name}</genrenm>` +
                '<prfpdfrom>2027.01.09</prfpdfrom><prfpdto>2027.01.09</prfpdto></db>');
            return new Response('<dbs>' + listings.join('') + '</dbs>');
        }
        if (id === 'PF2' && !detailFailed) {
            detailFailed = true;
            return new Response('', { status: 400 });
        }
        const genreName = id === 'PF3' ? '<genrenm>한국음악(국악)</genrenm>' : '';
        return new Response('<dbs><db><mt20id>' + id + '</mt20id><mt10id>FC001910</mt10id>' +
            '<mt13id>FC001910-04</mt13id><dtguidance>토요일(19:00)</dtguidance>' + genreName +
            '<relates><relate><relateurl>https://example.com/show?id=1&amp;ref=abc</relateurl></relate></relates></db></dbs>');
    });
    const events = await fetchKopisEvents(date, date, 'test-key');
    assert.deepEqual(requests, [
        'pblprfr',
        'PF1', 'PF2', 'PF3', 'PF4', 'PF2', 'PF5', 'PF6', 'PF7', 'PF8', 'PF9'
    ]);
    assert.deepEqual(events.map(event => [event.kopisId, event.genre]), [
        ['PF1', 'gigs'], ['PF2', 'classical'], ['PF3', 'gugak'], ['PF4', 'play'], ['PF5', 'musical'],
        ['PF6', 'dance'], ['PF7', 'dance'], ['PF8', 'circus-magic'], ['PF9', 'multidisciplinary']
    ]);
    const [event] = events;
    assert.equal(event.kopisStageId, 'FC001910-04');
    assert.deepEqual(event.ticketUrls, ['https://example.com/show?id=1&ref=abc']);
    assert.deepEqual(event.showingTimes, ['19:00']);
});

test('KOPIS refreshes details when the change feed reports an edit and retains failed refreshes for later', async t => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'gigmap-kopis-test-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));
    const cacheFile = path.join(directory, 'details.json');
    const requests = [];
    const changeChecks = [];
    let cancelled = false;
    let changed = false;
    let unavailable = false;
    let time = '19:00';
    t.mock.method(globalThis, 'fetch', async url => {
        const id = url.pathname.split('/').at(-1);
        if (id === 'pblprfr') {
            assert.equal(url.searchParams.has('shcate'), false);
            const afterDate = url.searchParams.get('afterdate');
            if (afterDate) changeChecks.push(afterDate);
            const ids = afterDate ? (changed ? ['PF1'] : []) : ['PF1', 'PF2'];
            return new Response('<dbs>' + ids.map(id =>
                `<db><mt20id>${id}</mt20id><prfnm>Fixture</prfnm><genrenm>대중음악</genrenm><prfpdfrom>2027.01.09</prfpdfrom><prfpdto>2027.01.20</prfpdto><prfstate>${cancelled && id === 'PF2' ? '공연취소' : '공연예정'}</prfstate></db>`
            ).join('') + '</dbs>');
        }
        requests.push(id);
        if (unavailable || id === 'PF2') return new Response('', { status: 400 });
        return new Response(`<dbs><db><mt20id>${id}</mt20id><dtguidance>매일(${time})</dtguidance></db></dbs>`);
    });
    const end = '2027-01-20';
    const previousEvents = new Map([['PF2', [
        { source: 'kopis', kopisId: 'PF2', date, showingTimes: ['21:00'] },
        { source: 'kopis', kopisId: 'PF2', date: '2027-01-21', showingTimes: ['21:00'] }
    ]]]);
    const initial = await fetchKopisEvents(date, end, 'test-key', { cacheFile, previousEvents });
    assert.deepEqual(initial.filter(event => event.kopisId === 'PF2').map(event => event.date), [date]);
    assert.deepEqual(requests.splice(0), ['PF1', 'PF2', 'PF2', 'PF2']);
    cancelled = true;
    const cached = await fetchKopisEvents('2027-01-18', end, 'test-key', { cacheFile, previousEvents });
    assert.deepEqual(requests, []);
    assert.deepEqual(changeChecks, ['20270108']);
    assert.deepEqual(cached.map(event => [event.kopisId, event.date]), [
        ['PF1', '2027-01-18'], ['PF1', '2027-01-19'], ['PF1', '2027-01-20']
    ]);
    changed = true;
    unavailable = true;
    const fallback = await fetchKopisEvents('2027-01-19', end, 'test-key', { cacheFile, previousEvents });
    assert.deepEqual(requests.splice(0), ['PF1', 'PF1', 'PF1']);
    assert.deepEqual(fallback.map(event => event.showingTimes), [['19:00'], ['19:00']]);
    assert.equal(JSON.parse(await fs.readFile(cacheFile, 'utf8')).details.PF1.needsRefresh, true);
    changed = false;
    unavailable = false;
    time = '20:00';
    const recovered = await fetchKopisEvents(end, end, 'test-key', { cacheFile, previousEvents });
    assert.deepEqual(requests, ['PF1']);
    assert.deepEqual(recovered.map(event => event.showingTimes), [['20:00']]);
    assert.equal(JSON.parse(await fs.readFile(cacheFile, 'utf8')).details.PF1.needsRefresh, undefined);
});

test('KOPIS wins duplicate listings while Hall 9 and Hall 10 keep their identities on the shared pin', async () => {
    const kopis = {
        date, source: 'kopis', title: '쏜애플 콘서트 디오라마', kopisFacilityId: 'FC001910', kopisStageId: 'FC001910-04',
        ticketUrls: [booking], showingTimes: ['17:00'], artists: ['쏜애플']
    };
    const duplicate = {
        date, source: 'showdee', location: '킨텍스 제2전시장 9홀', eventUrl: booking + '?utm_source=showdee',
        startTime: date + 'T17:00:00+09:00', artists: ['쏜애플']
    };
    const otherStage = { ...duplicate, location: '킨텍스 제2전시장 10홀', eventUrl: 'https://example.com/other-show' };
    const nativeRa = { ...duplicate, source: 'ra', title: kopis.title };
    const result = await matchEventsToVenues([duplicate, kopis, otherStage, nativeRa]);
    assert.equal(result.duplicateCount, 2);
    const feature = result.geojson.features.find(pin => pin.properties.name_ko === '킨텍스 제2전시장');
    assert.equal(feature.properties.name, 'KINTEX Exhibition Center 2');
    assert.equal(feature.properties.nameRomanized, undefined);
    assert.deepEqual(feature.properties.events.map(event => [event.source, event.stage]), [
        ['kopis', '제2전시장 9홀'],
        ['showdee', '제2전시장 10홀']
    ]);
});

test('similar titles with the same artist and showtime consolidate across KOPIS and Showdee', async () => {
    const kopis = {
        source: 'kopis', date, kopisFacilityId: 'FC002949', kopisStageId: 'FC002949-01',
        title: '키라라 단독 콘서트: 고마워 죽겠네', showingTimes: ['20:00'], artists: ['키라라']
    };
    const showdee = {
        source: 'showdee', date, location: '무신사 개러지',
        title: '키라라 단독 콘서트 고마워 죽겠내', startTime: date + 'T20:00:00+09:00', artists: ['키라라']
    };
    const { geojson, duplicateCount } = await matchEventsToVenues([
        kopis, showdee, { ...showdee, startTime: undefined }, { ...showdee, artists: ['다른 가수'] }
    ]);
    assert.equal(duplicateCount, 1);
    const listings = geojson.features.flatMap(feature => feature.properties.events);
    assert.deepEqual(listings.map(event => [event.source, event.artists, event.startTime]), [
        ['kopis', ['키라라'], undefined],
        ['showdee', ['키라라'], undefined],
        ['showdee', ['다른 가수'], date + 'T20:00:00+09:00']
    ]);
});

test('KOPIS festival and program listings merge only when one program matches the session', async () => {
    const festival = {
        source: 'kopis', genre: 'play', date: '2026-12-16', kopisId: 'PF307187',
        kopisFacilityId: 'FC001218', kopisStageId: 'FC001218-01',
        title: '극단아리랑 40주년 기념 릴레이 페스티벌',
        showingTimes: ['20:00'], artists: ['김동순', '박영남', '조현숙'],
        entry: '전석 15,000원', ticketUrls: ['https://booking.naver.com/booking/12/bizes/622670']
    };
    const program = {
        ...festival, kopisId: 'PF307381', title: festival.title + ', 명랑시골로맨스 동백꽃',
        artists: ['김동순', '박영남', '양신우'], ticketUrls: [booking]
    };
    const otherProgram = { ...program, kopisId: 'PF308550', title: festival.title + ', 낙하산' };
    const otherTime = { ...otherProgram, showingTimes: ['17:00'] };
    const uncoveredDate = { ...festival, date: '2026-12-17' };
    const { geojson, duplicateCount } = await matchEventsToVenues([festival, program, otherTime, uncoveredDate]);
    assert.equal(duplicateCount, 1);
    const listings = geojson.features.flatMap(feature => feature.properties.events);
    assert.deepEqual(listings.map(event => [event.kopisId, event.date]),
        [[program.kopisId, festival.date], [otherTime.kopisId, festival.date], [festival.kopisId, uncoveredDate.date]]);
    assert.deepEqual(listings[0].artists, program.artists);
    assert.deepEqual(listings[0].ticketUrls, [booking, ...festival.ticketUrls]);
    const ambiguous = await matchEventsToVenues([festival, program, otherProgram]);
    assert.equal(ambiguous.duplicateCount, 0);
});

test('a verified Showdee event ID selects its hall while a shared venue name stays ambiguous', async () => {
    const common = { source: 'showdee', date: '2026-12-13', location: 'JS 아트홀' };
    const result = await matchEventsToVenues([
        { ...common, showdeeId: 862957 },
        { ...common, showdeeId: 'unverified' }
    ]);
    const hall = result.geojson.features.find(pin => pin.properties.kopisFacilityId === 'FC004349');
    assert.deepEqual(hall.properties.events.map(event => [event.showdeeId, event.stage]), [[862957, 'JS 아트홀 (B1)']]);
    assert.equal(result.unmatched[0].unmatchedReason, 'ambiguous venue name');
});

test('Busan Hidden Track merges across sources at Hongdae while the cinema keeps its stage', async () => {
    const showDate = '2026-12-17';
    const ticket = 'https://ticket.melon.com/performance/index.htm?prodId=214433';
    const { geojson, duplicateCount, unmatched } = await matchEventsToVenues([
        {
            source: 'kopis', date: showDate, kopisId: 'PF307760', kopisFacilityId: 'FC000328', kopisStageId: 'FC000328-01',
            title: '부산히든트랙 [서울]', showingTimes: ['19:00'], ticketUrls: [ticket]
        },
        {
            source: 'showdee', date: showDate, showdeeId: 862967, location: 'KT&G 상상마당 홍대', eventUrl: ticket,
            startTime: showDate + 'T19:00:00+09:00', artists: ['ddbb']
        },
        {
            source: 'kopis', date: showDate, kopisFacilityId: 'FC000328', kopisStageId: 'FC000328-02',
            title: '별도 시네마 상영', showingTimes: ['19:00']
        }
    ]);
    assert.deepEqual(unmatched, []);
    assert.equal(duplicateCount, 1);
    const [pin] = geojson.features.filter(feature => feature.properties.events.length);
    assert.equal(pin.properties.name, 'KT&G Sangsangmadang Hongdae');
    assert.deepEqual(pin.properties.events.map(event => event.stage), ['라이브홀', '시네마']);
    const [event] = pin.properties.events;
    assert.deepEqual(event.artists, ['ddbb']);
    assert.deepEqual(event.additionalSources, [{ source: 'showdee', url: ticket }]);
});

test('MPMG merges the same Interpark and NOL product at Lounge M.', async () => {
    const showDate = '2026-12-17';
    const ticket = 'https://nol.yanolja.com/ticket/products/26016852';
    const showdee = {
        source: 'showdee', date: showDate, showdeeId: 862965, location: '엠피엠지 2층 LOUNGE M.',
        startTime: showDate + 'T19:30:00+09:00', artists: ['맨앤뎀'], eventUrl: ticket
    };
    const result = await matchEventsToVenues([
        {
            source: 'kopis', date: showDate, kopisId: 'PF307511', kopisFacilityId: 'FC002622',
            kopisStageId: 'FC002622-01', title: '78LIVE, 맨앤뎀 (Men And Them)', showingTimes: ['19:30'],
            ticketUrls: ['http://ticket.interpark.com/Ticket/Goods/GoodsInfo.asp?GoodsCode=26016852']
        },
        showdee,
        { ...showdee, showdeeId: 'other', eventUrl: 'https://example.com/ticket/products/26016852' }
    ]);
    assert.deepEqual(result.unmatched, []);
    assert.equal(result.duplicateCount, 1);
    const pin = result.geojson.features.find(feature => feature.properties.kopisFacilityId === 'FC002622');
    const [merged, separate] = pin.properties.events;
    assert.deepEqual(merged.ticketUrls, [ticket]);
    assert.deepEqual(merged.additionalSources, [{ source: 'showdee', url: ticket }]);
    assert.deepEqual(merged.artists, ['맨앤뎀']);
    assert.equal(merged.stage, 'LOUNGE M.');
    assert.equal(separate.showdeeId, 'other');
    assert.equal(separate.stage, 'LOUNGE M.');
});

test('29CM category parameters do not split a Musinsa Garage show across sources', async () => {
    const ticket = 'https://ticket.29cm.co.kr/catalog/4378143';
    const showdeeLink = ticket + '?categoryLargeCode=312100100&categoryMediumCode=312103100&categorySmallCode=';
    const shows = [['2026-12-24', '20:00'], ['2026-12-25', '18:00']];
    const events = shows.flatMap(([date, time]) => [
        {
            source: 'kopis', date, kopisId: 'PF307319', kopisFacilityId: 'FC002949', kopisStageId: 'FC002949-01',
            title: '키라라 연말 단독 콘서트: 고마워 죽겠네', showingTimes: [time], ticketUrls: [ticket]
        },
        {
            source: 'showdee', date, location: '무신사 개러지', startTime: date + 'T' + time + ':00+09:00',
            artists: ['키라라'], eventUrl: showdeeLink
        }
    ]);
    const { geojson, duplicateCount, unmatched } = await matchEventsToVenues([
        ...events,
        { ...events[1], artists: ['다른 공연'], eventUrl: 'https://ticket.29cm.co.kr/catalog/1234567' }
    ]);
    assert.deepEqual(unmatched, []);
    assert.equal(duplicateCount, 2);
    const pin = geojson.features.find(feature => feature.properties.kopisFacilityId === 'FC002949');
    const merged = pin.properties.events.filter(event => event.source === 'kopis');
    assert.deepEqual(merged.map(event => [event.date, event.showingTimes[0]]), shows);
    for (const event of merged) {
        assert.deepEqual(event.ticketUrls, [ticket]);
        assert.deepEqual(event.artists, ['키라라']);
        assert.deepEqual(event.additionalSources, [{ source: 'showdee', url: showdeeLink }]);
    }
    assert.deepEqual(pin.properties.events.filter(event => event.source === 'showdee').map(event => event.artists), [['다른 공연']]);
});

test('Showdee area listings stay on their advertised dates without venue pins', async () => {
    const common = { source: 'showdee', location: '홍대 클럽 일대', artists: ['와우성탄특급'] };
    const events = [
        { ...common, showdeeId: 863022, date: '2026-12-24', startTime: '2026-12-24T00:00:00.000+09:00' },
        { ...common, showdeeId: 863034, date: '2026-12-25', startTime: '2026-12-25T00:00:00+09:00' }
    ];
    const result = await buildEventData(events, '2026-12-13');
    assert.deepEqual(result.data.areaEvents.map(event => [event.date, event.startTime]), [
        ['2026-12-24', undefined],
        ['2026-12-25', undefined]
    ]);
    assert.ok(result.data.geo.features.every(feature => !feature.properties.events.length));
    assert.equal(result.metadata.unmatchedCount, 0);
    assert.equal(result.metadata.eventCount, 2);
});

test('WeSA consolidates each festival date with both source and booking links', async () => {
    const dates = ['2026-12-11', '2026-12-12', '2026-12-13'];
    const naver = 'https://booking.naver.com/booking/5/bizes/1527839';
    const ra = 'https://ra.co/events/2578812';
    const performances = dates.flatMap((day, index) => [
        {
            source: 'kopis', date: day, kopisFacilityId: 'FC003760', kopisStageId: 'FC003760-01',
            title: 'WeSA Festival: UnTamed Sound', showingTimes: [index === 0 ? '19:30' : '19:00'],
            eventUrl: 'https://kopis.or.kr/mob/db/pblprfrView.do?mt20Id=PF304508', ticketUrls: [naver], entry: '일반 44,000원'
        },
        {
            source: 'ra', date: day + 'T00:00:00.000', ra_id: 245277,
            title: 'WeSA Festival 2026: UnTamed Sound', startTime: '2026-12-11T19:30:00.000',
            endTime: '2026-12-13T19:00:00.000', eventUrl: ra, artists: ['Ytem']
        }
    ]);
    const result = await matchEventsToVenues(performances);
    const shows = result.geojson.features.flatMap(feature => feature.properties.events);
    assert.equal(result.duplicateCount, 3);
    assert.deepEqual(shows.map(show => show.date), dates);
    for (const show of shows) {
        assert.equal(show.source, 'kopis');
        assert.deepEqual(show.ticketUrls, [naver, ra]);
        assert.deepEqual(show.additionalSources, [{ source: 'ra', url: ra }]);
        assert.deepEqual(show.artists, ['Ytem']);
        assert.equal(show.entry, '일반 44,000원');
    }
});

test('the daily build keeps a matching Showdee stage name alongside the KOPIS cast credit', async () => {
    const showDate = '2026-12-12';
    const ticket = 'https://ticket.melon.com/performance/index.htm?prodId=214201';
    const { data, duplicateCount } = await buildEventData([
        {
            source: 'kopis', date: showDate, kopisFacilityId: 'FC004506', kopisStageId: 'FC004506-01',
            title: '김뜻돌 클럽 투어: 하나에게 [대구]', showingTimes: ['18:00'], ticketUrls: [ticket],
            artists: ['김지민']
        },
        {
            source: 'showdee', date: showDate, location: '제임스레코드', eventUrl: ticket,
            startTime: showDate + 'T18:00:00+09:00', artists: ['김뜻돌']
        }
    ], showDate);
    assert.equal(duplicateCount, 1);
    const [event] = data.geo.features.flatMap(venue => venue.properties.events);
    assert.equal(event.source, 'kopis');
    assert.deepEqual(event.artists, ['김지민', 0]);
    assert.equal(data.artists[0].name_en, 'Meaningful Stone');
});

test('bulk import requires independent location evidence and remains repeatable', () => {
    const existing = [{
        name_ko: '예시홀', address_ko: '서울 마포구 토정로 20', lat: 37.55, lng: 126.92
    }, {
        name_ko: '예시점', address_ko: '서울 마포구 토정로 20', lat: 37.55, lng: 126.92
    }];
    const fixture = {
        complete: true,
        activity: { FC000010: 'PF1', FC000011: 'PF2' },
        facilities: {
            FC000010: {
                fcltynm: '예시홀', adres: '서울특별시 마포구 토정로 20', la: '37.55', lo: '126.92',
                halls: [{ mt13id: 'FC000010-01', prfplcnm: '메인홀' }]
            },
            FC000011: {
                fcltynm: '새공연장', adres: '서울특별시 마포구 토정로 50', la: '37.54', lo: '126.93',
                halls: []
            }
        }
    };
    const first = reconcileVenues(existing, fixture);
    assert.equal(first.stats.added, 1);
    assert.equal(first.venues[0].kopis_id, 'FC000010');
    assert.equal(first.venues[1].kopis_id, undefined);
    assert.equal(first.venues[0].stages[0].kopis_id, 'FC000010-01');
    assert.equal(first.venues[2].kopis_id, 'FC000011');
    assert.deepEqual(reconcileVenues(first.venues, fixture).venues, first.venues);
});

test('an existing Showdee snapshot performs no HTTP requests', async t => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'gigmap-showdee-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));
    t.mock.method(globalThis, 'fetch', () => assert.fail('Snapshot reuse requested Showdee again'));
    const event = { showdeeId: 11, source: 'showdee', location: '예시홀' };
    const filename = path.join(directory, 'saved.json');
    await fs.writeFile(filename, JSON.stringify([event]));
    assert.deepEqual(await loadShowdeeEvents(filename), [event]);
});

test('multiple dates share one KOPIS flyer without a URL in the map event data', async () => {
    const event = {
        source: 'kopis', kopisId: 'PF123', kopisFacilityId: 'FC001910', kopisStageId: 'FC001910-04',
        title: 'Concert', date, imgSrc: 'http://www.kopis.or.kr/upload/pfmPoster/PF123.jpg', entry: '전석 50,000원'
    };
    const built = await buildEventData([event, { ...event, date: '2027-01-10' }], date);
    assert.deepEqual(built.kopisPosters, { PF123: '/upload/pfmPoster/PF123.jpg' });
    const results = built.data.geo.features.flatMap(feature => feature.properties.events);
    assert.equal(results.length, 2);
    assert(results.every(listing => !Object.hasOwn(listing, 'imgSrc') && listing.entry === '전석 50,000원'));
});

test('the venue label preserves curated or bilingual names and generates a readable fallback', () => {
    assert.deepEqual(venueDisplayName('벨르', 'Vel.R'), { name: 'Vel.R' });
    assert.deepEqual(venueDisplayName('세티 라이브홀 (SETI LIVE HALL)'), { name: 'SETI LIVE HALL' });
    assert.deepEqual(venueDisplayName('태백문화예술회관'), { name: 'Taebaek Culture and Arts Center', nameRomanized: true });
    assert.deepEqual(venueDisplayName('킨텍스 제2전시장'), { name: 'KINTEX Exhibition Center 2', nameRomanized: true });
    assert.deepEqual(kopisVenueDetails({ telno: '02-1234-5678', seatscale: '1,500', relateurl: 'https://example.com' }), {
        phone: '02-1234-5678', seats: 1500, website: 'https://example.com'
    });
});
