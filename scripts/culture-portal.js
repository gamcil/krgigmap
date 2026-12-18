const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: pause } = require('node:timers/promises');
const { decodeHTMLStrict } = require('entities');
const { XMLParser, XMLValidator } = require('fast-xml-parser');
const { retryAfterMs } = require('./fetch-json.js');
const venues = require('./venues.json');

const endpoint = 'https://apis.data.go.kr/B553457/cultureinfo/';
const pageSize = 100;
const requestInterval = 1200;
const retryDelays = [2000, 5000, 12000, 30000, 60000];
const parser = new XMLParser({ parseTagValue: false });
const asList = value => Array.isArray(value) ? value : value ? [value] : [];
const text = value => typeof value === 'string' ? decodeHTMLStrict(value).trim() : '';
const nameKey = name => text(name).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const isRentalNotice = title => /대관\s*모집/.test(title) && !/대관\s*모집\s*선정/.test(title);
const isOrganizer = name => /(?:재단|협회|조직위원회|문화원)$/.test(name);
const isFestivalArea = name => /전역|곳곳|일원.+일원|(?:등\s+|및\s+|,\s*).+(?:일원|일대)|\s외(?:\s*\d+\s*곳)?$|광장[-~].+교|차 없는 거리|(?:계곡|거리|해변|시가지)\s*일원/.test(name);
const isFestivalNotice = title => /^\[(?:참가자|참여자)\s*모집\]|단체관람\s*할인\s*안내/.test(title);
const matchingDistance = 125;
const categories = {
    exhibition: { realmCode: 'D000', serviceTp: 'A' },
    festival: { realmCode: 'F000', serviceTp: 'B' }
};

function validDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(date + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function dateKey(value) {
    return typeof value === 'string' ? value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') : '';
}

function coordinates(row) {
    const lng = Number(row?.gpsX);
    const lat = Number(row?.gpsY);
    if (lng >= 124 && lng <= 132 && lat >= 33 && lat <= 39.5) return { lng, lat };
}

function distance(a, b) {
    return 111195 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos(a.lat * Math.PI / 180));
}

function provinceKey(value) {
    return value?.replace(/^(충청|전라|경상)([남북])/, (_, name, direction) => name[0] + direction).slice(0, 2);
}

function roadAddressKey(address) {
    const match = text(address).match(/^(\S+)\s+(.+?)\s+([\p{L}\p{N}·.]+(?:로|길))\s+(\d+(?:-\d+)?)(?=[\s(,]|$)/u);
    if (!match) return '';
    const [, province, locality, road, number] = match;
    return JSON.stringify([provinceKey(province), nameKey(locality), nameKey(road), number]);
}

function festivalRegion(address, region, district) {
    const [province, locality] = address.split(/\s+/);
    if (province && locality && /[시군구]$/.test(locality) && (!region || provinceKey(province) === provinceKey(region))) {
        return `${province} ${locality}`;
    }
    return [...new Set([region, district].filter(Boolean))].join(' ');
}

function festivalAreaCenter(venue, region, registry) {
    const point = venue.candidate.coordinates;
    if (point && !venue.reason) return [point.lng, point.lat];
    const [province, locality] = region.split(' ');
    if (!province) return;
    const places = registry.filter(place => {
        const [first, second] = text(place.address_ko || place.address).split(/\s+/);
        return provinceKey(first) === provinceKey(province) && (!locality || second === locality) &&
            Number.isFinite(place.lng) && Number.isFinite(place.lat);
    });
    if (!places.length) return;
    return ['lng', 'lat'].map(key => places.map(place => place[key]).sort((a, b) => a - b)[Math.floor(places.length / 2)]);
}

function webUrl(value) {
    try {
        const url = new URL(text(value));
        if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
    } catch {
        return undefined;
    }
}

async function requestCulturePortal(operation, params, key) {
    const url = new URL(operation, endpoint);
    url.search = new URLSearchParams({ ...params, serviceKey: key });
    for (let attempt = 0; ; attempt++) {
        let response;
        let body;
        try {
            response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
            body = await response.text();
        } catch {
            response = undefined;
        }
        const xml = typeof body === 'string' && !/<!DOCTYPE/i.test(body) && XMLValidator.validate(body) === true;
        const parsed = xml ? parser.parse(body) : {};
        const code = parsed.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode ?? parsed.response?.header?.resultCode;
        if (response?.ok && ['0', '00', '0000'].includes(code) && parsed.response?.body) return parsed.response.body;
        const reason = /^\d+$/.test(code) ? ' (API code ' + code + ')' : xml ? '' : ' without valid XML';
        const failure = response ? 'Culture Portal ' + operation + ' returned HTTP ' + response.status + reason
            : 'Culture Portal request failed for ' + operation;
        const transient = !response || ['01', '04', '23'].includes(code) ||
            [408, 429].includes(response.status) || response.status >= 500;
        if (code === '22' || !transient || attempt >= retryDelays.length) {
            throw Object.assign(new Error(failure), { code });
        }
        const delay = Math.max(retryDelays[attempt], retryAfterMs(response));
        if (delay > 60000) throw new Error(failure + '. Retry-After exceeds 60s.');
        console.error(failure + '. Retrying in ' + Math.ceil(delay / 1000) + 's.');
        await pause(delay);
    }
}

async function readDetailCache(cacheFile) {
    if (!cacheFile) return {};
    try {
        const cache = JSON.parse(await fs.readFile(cacheFile, 'utf8'));
        if (cache && typeof cache === 'object' && !Array.isArray(cache)) return cache;
        throw new SyntaxError('Expected an object');
    } catch (error) {
        if (error instanceof SyntaxError) console.warn('Ignoring invalid Culture Portal detail cache.');
        else if (error.code !== 'ENOENT') throw error;
        return {};
    }
}

async function saveDetailCache(cacheFile, cache) {
    const temporary = cacheFile + '.' + randomUUID() + '.tmp';
    try {
        await fs.writeFile(temporary, JSON.stringify(cache));
        await fs.rename(temporary, cacheFile);
    } finally {
        await fs.rm(temporary, { force: true });
    }
}

class CultureListingChanged extends Error {}

async function listCultureEvents(request, genre, listingStart, end) {
    const items = new Map();
    let total;
    for (let page = 1; ; page++) {
        const listing = await request('realm2', {
            ...categories[genre], PageNo: page, numOfrows: pageSize,
            from: listingStart.replaceAll('-', ''), to: end.replaceAll('-', '')
        });
        const count = Number(listing.totalCount);
        const batch = asList(listing.items?.item);
        total ??= count;
        if (!/^\d+$/.test(listing.totalCount) || !Number.isSafeInteger(count) || count !== total ||
            batch.length !== Math.min(pageSize, total - (page - 1) * pageSize)) {
            throw new CultureListingChanged(`Culture Portal ${genre} results changed at page ${page}`);
        }
        for (const row of batch) {
            if (!/^\d+$/.test(row.seq)) throw new Error(`Invalid Culture Portal ${genre} ID on page ${page}`);
            if (items.has(row.seq)) throw new CultureListingChanged(`Repeated Culture Portal ${genre} ID on page ${page}`);
            items.set(row.seq, row);
        }
        if (items.size === total) return items;
    }
}

async function fetchCultureSnapshot(start, end, key, {
    cacheFile, maxDetailAgeMs = Infinity, listingStart = start, genre = 'exhibition'
} = {}) {
    async function request(operation, params) {
        await pause(requestInterval);
        return requestCulturePortal(operation, params, key);
    }

    let items;
    try {
        items = await listCultureEvents(request, genre, listingStart, end);
    } catch (error) {
        if (!(error instanceof CultureListingChanged)) throw error;
        console.warn(error.message + '. Restarting from page 1.');
        items = await listCultureEvents(request, genre, listingStart, end);
    }
    const candidates = [...items.values()].filter(row => {
        const title = text(row.title);
        if (isRentalNotice(title) || (genre === 'festival' && isFestivalNotice(title))) return false;
        const first = dateKey(row.startDate);
        const last = dateKey(row.endDate);
        return !(validDate(first) && first > end) && !(validDate(last) && last < start);
    });
    console.error(`Culture Portal: ${items.size} ${genre} listings from ${listingStart} to ${end}, ${candidates.length} candidates for ${start} onward.`);
    const cache = await readDetailCache(cacheFile);
    if (cacheFile) await fs.mkdir(path.dirname(cacheFile), { recursive: true });
    const details = [];
    for (const listing of candidates) {
        const { seq } = listing;
        const signature = JSON.stringify(listing);
        let entry = cache[seq];
        const current = maxDetailAgeMs === Infinity || Date.now() - (entry?.fetchedAt || 0) < maxDetailAgeMs;
        if (entry?.signature !== signature || entry.detail?.seq !== seq || !current) {
            const body = await request('detail2', { seq });
            const rows = asList(body.items?.item);
            if (rows.length !== 1 || rows[0].seq !== seq) throw new Error('Missing Culture Portal detail for ' + seq);
            entry = cache[seq] = { signature, detail: rows[0], fetchedAt: Date.now() };
            if (cacheFile) await saveDetailCache(cacheFile, cache);
        }
        details.push(entry.detail);
        if (cacheFile && (details.length % 20 === 0 || details.length === candidates.length)) {
            console.error('Culture Portal details: ' + details.length + '/' + candidates.length);
        }
    }
    return { start, end, genre, items: [...items.values()], details };
}

function matchVenue(listing, detail, registry, genre) {
    const listedPoint = coordinates(listing);
    const detailPoint = coordinates(detail);
    const point = detailPoint || listedPoint;
    const candidate = {
        name: text(detail?.place) || text(listing.place),
        culturePlaceId: /^\d+$/.test(detail?.placeSeq) && detail.placeSeq !== '0' ? detail.placeSeq : undefined,
        address: text(detail?.placeAddr) || undefined,
        website: webUrl(detail?.placeUrl),
        coordinates: point
    };
    const namedCity = genre === 'festival' && candidate.name.match(/^(서울|부산|대구|대전|인천|울산|광주)시립/)?.[1];
    if (namedCity && candidate.address && !candidate.address.startsWith(namedCity)) {
        return { candidate, reason: 'Venue and address identify different cities' };
    }
    if (genre === 'festival' && (isFestivalArea(candidate.name) || (!point && /(?:일원|일대)$/.test(candidate.name)))) {
        return { candidate, area: true };
    }
    if (listedPoint && detailPoint && distance(listedPoint, detailPoint) > matchingDistance) {
        return { candidate, reason: 'Listing and detail coordinates disagree' };
    }
    if (isOrganizer(candidate.name)) return { candidate, reason: 'Venue name may identify the organizer' };
    const name = nameKey(candidate.name);
    const matches = registry.filter(venue => [venue.name, venue.name_ko, ...(venue.alias || [])]
        .some(alias => name && nameKey(alias) === name) && Number.isFinite(venue.lat) && Number.isFinite(venue.lng));
    const address = point ? '' : roadAddressKey(candidate.address);
    const confirmed = matches.filter(venue => point ? distance(point, venue) <= matchingDistance :
        address && address === roadAddressKey(venue.address_ko));
    if (confirmed.length === 1) {
        const venue = confirmed[0];
        return { candidate, matched: { name: venue.name_ko || venue.name, address: venue.address_ko, website: venue.website,
            coordinates: { lat: venue.lat, lng: venue.lng } } };
    }
    if (!point) return { candidate, reason: 'Missing usable coordinates' };
    if (matches.length) return { candidate, reason: 'Registry name match has conflicting or ambiguous coordinates' };
    if (!candidate.name || !candidate.address || !detailPoint || (!candidate.culturePlaceId && genre !== 'festival')) {
        return { candidate, reason: 'New venue needs a detail record with venue ID, address and coordinates' };
    }
    return { candidate, proposed: true };
}

function reconcileProposedFacilities(events) {
    const groups = new Map();
    for (const { venue } of events) {
        const id = venue.candidate.culturePlaceId;
        if (!venue.proposed || !id) continue;
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push(venue);
    }
    const addressKey = address => address.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
    for (const group of groups.values()) {
        if (group.length < 2) continue;
        const candidates = group.map(venue => venue.candidate);
        const first = candidates[0];
        const address = addressKey(first.address);
        const consistent = candidates.every((candidate, index) => addressKey(candidate.address) === address &&
            candidates.slice(0, index).every(other => distance(candidate.coordinates, other.coordinates) <= matchingDistance));
        if (!consistent) {
            for (const venue of group) {
                delete venue.proposed;
                venue.reason = 'Culture Portal venue ID has conflicting addresses or coordinates';
            }
            continue;
        }

        if (candidates.every(candidate => nameKey(candidate.name) === nameKey(first.name))) continue;
        const names = candidates.map(candidate => candidate.name.split(/\s+/));
        // Use the shared name for the pin and retain each listed room on its event.
        const shared = names[0].slice();
        for (const words of names.slice(1)) {
            const difference = shared.findIndex((word, index) => nameKey(word) !== nameKey(words[index]));
            if (difference >= 0) shared.length = difference;
        }
        const facility = { ...first, name: shared.join(' ') || first.address };
        for (const venue of group) venue.facility = facility;
    }
}

function buildCulturePreview(snapshot, registry = venues) {
    const {start, end, items, details, genre = 'exhibition'} = snapshot;
    if (!validDate(start) || !validDate(end) || start > end || !Array.isArray(items) || !Array.isArray(details)) {
        throw new Error('Invalid Culture Portal snapshot or date range');
    }
    const byId = new Map(details.map(row => [row.seq, row]));
    const seen = new Set();
    const events = [];
    const excluded = [];
    const festivalKeys = new Set();
    for (const listing of items) {
        const id = listing.seq;
        if (!/^\d+$/.test(id) || seen.has(id)) throw new Error(`Invalid or repeated Culture Portal ${genre} ID`);
        seen.add(id);
        const detail = byId.get(id);
        const title = text(detail?.title) || text(listing.title);
        const startDate = dateKey(detail?.startDate || listing.startDate);
        const endDate = dateKey(detail?.endDate || listing.endDate);
        if (isRentalNotice(title)) {
            excluded.push({ id, title, reason: 'Venue rental notice' });
            continue;
        }
        if (genre === 'festival' && isFestivalNotice(title)) {
            excluded.push({ id, title, reason: 'Registration or discount notice' });
            continue;
        }
        if (!title || !validDate(startDate) || !validDate(endDate) || startDate > endDate || endDate < start || startDate > end) {
            excluded.push({ id, title, reason: 'Invalid title or dates outside the trial window' });
            continue;
        }
        const venue = matchVenue(listing, detail, registry, genre);
        let regionLabel;
        let areaCenter;
        if (genre === 'festival') {
            const address = venue.candidate.address || '';
            const namedCity = venue.candidate.name.match(/^(서울|부산|대구|대전|인천|울산|광주)시립/)?.[1];
            const region = namedCity || text(detail?.area || listing.area);
            const district = text(detail?.sigungu || listing.sigungu);
            regionLabel = festivalRegion(address, region, district);
            if (!venue.matched && !venue.proposed) areaCenter = festivalAreaCenter(venue, regionLabel, registry);
            const location = nameKey(address || venue.candidate.name);
            const key = JSON.stringify([nameKey(title), startDate, endDate, location]);
            if (location && festivalKeys.has(key)) {
                excluded.push({ id, title, reason: 'Duplicate festival at the same location' });
                continue;
            }
            if (location) festivalKeys.add(key);
        }
        const schedule = genre === 'festival' ? text(detail?.eventTime || detail?.showTime || detail?.time) ||
            text(detail?.contents1).replace(/<[^>]+>/g, '\n').match(/(?:운영|관람|공연)\s*시간\s*[:：]\s*([^\n]+)/)?.[1]?.trim() : undefined;
        events.push({
            source: 'culture-portal', genre, cultureId: id, title, startDate, endDate,
            eventUrl: webUrl(detail?.url) ||
                'https://www.culture.go.kr/portal/cltInfo/oneCltInfo/oneCltInfoView.do?menuNo=200010&pblprfrSn=' + id,
            imgSrc: webUrl(detail?.imgUrl) || webUrl(listing.thumbnail),
            entry: text(detail?.price) || undefined,
            ...(schedule && { schedule }),
            ...(regionLabel && { regionLabel }),
            ...(areaCenter && { areaCenter }),
            venue
        });
    }
    reconcileProposedFacilities(events);
    const counts = {
        listed: items.length, withDetails: details.length, [genre + 's']: events.length, excluded: excluded.length,
        matched: events.filter(event => event.venue.matched).length,
        proposed: events.filter(event => event.venue.proposed).length,
        review: events.filter(event => event.venue.reason).length
    };
    return { start, end, counts, [genre + 's']: events, excluded };
}

function buildCultureVenueReview(snapshot, preview) {
    const { start, end, genre = 'exhibition', items, details } = snapshot;
    const listingsById = new Map(items.map(row => [row.seq, row]));
    const detailsById = new Map(details.map(row => [row.seq, row]));

    function venueFields(row) {
        if (!row) return null;
        return {
            name: text(row.place) || null,
            address: text(row.placeAddr) || null,
            culturePlaceId: text(row.placeSeq) || null,
            // Keep the supplied values, including coordinates rejected by the matcher.
            latitude: text(row.gpsY) || null,
            longitude: text(row.gpsX) || null
        };
    }

    const listings = preview[genre + 's'].filter(event => event.venue.reason)
        .map(({ cultureId, title, startDate, endDate, venue }) => ({
            cultureId, title, startDate, endDate, reason: venue.reason,
            listing: venueFields(listingsById.get(cultureId)),
            detail: venueFields(detailsById.get(cultureId))
        }));
    return { start, end, genre, listings };
}

function buildCultureMap(preview) {
    const features = new Map();
    const areaEvents = [];
    for (const { venue, ...event } of preview.exhibitions || preview.festivals) {
        if (!venue.matched && !venue.proposed) {
            if (event.genre === 'festival') {
                const name = venue.candidate.name;
                const location = name && !isOrganizer(name) ? name : venue.candidate.address || event.regionLabel;
                if (location) areaEvents.push({ ...event, location, ...(venue.area ? {} : { locationUnpinned: true }) });
            }
            continue;
        }
        const place = venue.matched || venue.facility || venue.candidate;
        const { lng, lat } = place.coordinates;
        const key = !venue.matched && venue.candidate.culturePlaceId || JSON.stringify([place.name, lng, lat]);
        if (!features.has(key)) {
            features.set(key, {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [lng, lat] },
                properties: {
                    name_ko: place.name,
                    address_ko: venue.candidate.address || place.address,
                    website: venue.candidate.website || place.website,
                    culturePlaceId: venue.candidate.culturePlaceId,
                    events: []
                }
            });
        }
        if (venue.facility && nameKey(venue.candidate.name) !== nameKey(place.name)) event.stage = venue.candidate.name;
        features.get(key).properties.events.push(event);
    }
    return { updateDate: preview.start, features: [...features.values()], ...(preview.festivals && { areaEvents }) };
}

async function main([start, end, listingStart = start]) {
    let snapshot;
    if (start === '--sample' && end) {
        snapshot = JSON.parse(await fs.readFile(end, 'utf8'));
    } else {
        if (!validDate(start) || !validDate(end) || !validDate(listingStart) || listingStart > start || start > end) {
            throw new Error('Usage: node scripts/culture-portal.js START END [LISTING_START] or --sample FILE');
        }
        const key = process.env.CULTURE_PORTAL_SERVICE_KEY?.trim();
        if (!key) throw new Error('CULTURE_PORTAL_SERVICE_KEY is required for a live trial');
        const cacheFile = path.join(__dirname, '.cache', 'culture-portal-' + start + '_' + end + '.json');
        snapshot = await fetchCultureSnapshot(start, end, key, { cacheFile, listingStart });
    }
    console.log(JSON.stringify(buildCulturePreview(snapshot), null, 2));
}

if (require.main === module) {
    main(process.argv.slice(2)).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { fetchCultureSnapshot, buildCulturePreview, buildCultureVenueReview, buildCultureMap };
