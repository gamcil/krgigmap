const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: pause } = require('node:timers/promises');
const { decodeHTMLStrict } = require('entities');
const { XMLParser, XMLValidator } = require('fast-xml-parser');
const venues = require('./venues.json');

const endpoint = 'https://apis.data.go.kr/B553457/cultureinfo/';
const pageSize = 100;
const requestInterval = 1200;
const retryDelays = [2000, 5000, 12000, 30000];
const parser = new XMLParser({ parseTagValue: false });
const asList = value => Array.isArray(value) ? value : value ? [value] : [];
const text = value => typeof value === 'string' ? decodeHTMLStrict(value).trim() : '';
const nameKey = name => text(name).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const isRentalNotice = title => /대관\s*모집/.test(title) && !/대관\s*모집\s*선정/.test(title);
const isOrganizer = name => /(?:재단|협회|조직위원회|문화원)$/.test(name);
const matchingDistance = 125;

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
            throw new Error('Culture Portal request failed for ' + operation);
        }
        const xml = !/<!DOCTYPE/i.test(body) && XMLValidator.validate(body) === true;
        const parsed = xml ? parser.parse(body) : {};
        const code = parsed.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode ?? parsed.response?.header?.resultCode;
        if (response.ok && ['0', '00', '0000'].includes(code) && parsed.response?.body) return parsed.response.body;
        const reason = /^\d+$/.test(code) ? ' (API code ' + code + ')' : xml ? '' : ' without valid XML';
        const failure = 'Culture Portal ' + operation + ' returned HTTP ' + response.status + reason;
        const rateLimited = code === '23' || (response.status === 429 && code !== '22');
        if (!rateLimited || attempt >= retryDelays.length) throw new Error(failure);
        const retryAfter = response.headers.get('retry-after');
        const requestedDelay = /^\d+$/.test(retryAfter) ? 1000 * Number(retryAfter) : Date.parse(retryAfter) - Date.now();
        const delay = Math.max(retryDelays[attempt], requestedDelay || 0);
        if (delay > 60000) throw new Error(failure + '. Retry after ' + retryAfter);
        console.error(failure + '. Retrying in ' + Math.ceil(delay / 1000) + 's.');
        await pause(delay);
    }
}

async function readDetailCache(cacheFile) {
    if (!cacheFile) return {};
    try {
        return JSON.parse(await fs.readFile(cacheFile, 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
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

async function fetchExhibitionSnapshot(start, end, key, { cacheFile, maxDetailAgeMs = Infinity } = {}) {
    let requested = false;
    async function request(operation, params) {
        if (requested) await pause(requestInterval);
        requested = true;
        return requestCulturePortal(operation, params, key);
    }

    const items = new Map();
    let total;
    for (let page = 1; ; page++) {
        const listing = await request('realm2', {
            realmCode: 'D000', serviceTp: 'A', PageNo: page, numOfrows: pageSize,
            from: start.replaceAll('-', ''), to: end.replaceAll('-', '')
        });
        const count = Number(listing.totalCount);
        const batch = asList(listing.items?.item);
        total ??= count;
        if (!/^\d+$/.test(listing.totalCount) || !Number.isSafeInteger(count) || count !== total ||
            batch.length !== Math.min(pageSize, total - (page - 1) * pageSize)) {
            throw new Error('Culture Portal exhibition results changed at page ' + page);
        }
        for (const row of batch) {
            if (!/^\d+$/.test(row.seq) || items.has(row.seq)) throw new Error('Invalid or repeated exhibition ID on page ' + page);
            items.set(row.seq, row);
        }
        if (items.size === total) break;
    }
    const exhibitions = [...items.values()].filter(row => !isRentalNotice(text(row.title)));
    const cache = await readDetailCache(cacheFile);
    if (cacheFile) await fs.mkdir(path.dirname(cacheFile), { recursive: true });
    const details = [];
    for (const listing of exhibitions) {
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
        if (cacheFile && (details.length % 20 === 0 || details.length === exhibitions.length)) {
            console.error('Culture Portal details: ' + details.length + '/' + exhibitions.length);
        }
    }
    return { start, end, items: [...items.values()], details };
}

function matchVenue(listing, detail, registry) {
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
    if (!point) return { candidate, reason: 'Missing usable coordinates' };
    if (listedPoint && detailPoint && distance(listedPoint, detailPoint) > matchingDistance) {
        return { candidate, reason: 'Listing and detail coordinates disagree' };
    }
    if (isOrganizer(candidate.name)) return { candidate, reason: 'Venue name may identify the organizer' };
    const name = nameKey(candidate.name);
    const matches = registry.filter(venue => [venue.name, venue.name_ko, ...(venue.alias || [])]
        .some(alias => name && nameKey(alias) === name) && Number.isFinite(venue.lat) && Number.isFinite(venue.lng));
    const nearby = matches.filter(venue => distance(point, venue) <= matchingDistance);
    if (nearby.length === 1) {
        const venue = nearby[0];
        return { candidate, matched: { name: venue.name_ko || venue.name, coordinates: { lat: venue.lat, lng: venue.lng } } };
    }
    if (matches.length) return { candidate, reason: 'Registry name match has conflicting or ambiguous coordinates' };
    if (!candidate.name || !candidate.culturePlaceId || !candidate.address || !detailPoint) {
        return { candidate, reason: 'New venue needs a detail record with venue ID, address and coordinates' };
    }
    return { candidate, proposed: true };
}

function buildExhibitionPreview(snapshot, registry = venues) {
    const {start, end, items, details} = snapshot;
    if (!validDate(start) || !validDate(end) || start > end || !Array.isArray(items) || !Array.isArray(details)) {
        throw new Error('Invalid exhibition snapshot or date range');
    }
    const byId = new Map(details.map(row => [row.seq, row]));
    const seen = new Set();
    const exhibitions = [];
    const excluded = [];
    for (const listing of items) {
        const id = listing.seq;
        if (!/^\d+$/.test(id) || seen.has(id)) throw new Error('Invalid or repeated Culture Portal exhibition ID');
        seen.add(id);
        const detail = byId.get(id);
        const title = text(detail?.title) || text(listing.title);
        const startDate = dateKey(detail?.startDate || listing.startDate);
        const endDate = dateKey(detail?.endDate || listing.endDate);
        if (isRentalNotice(title)) {
            excluded.push({ id, title, reason: 'Venue rental notice' });
            continue;
        }
        if (!title || !validDate(startDate) || !validDate(endDate) || startDate > endDate || endDate < start || startDate > end) {
            excluded.push({ id, title, reason: 'Invalid title or dates outside the trial window' });
            continue;
        }
        const venue = matchVenue(listing, detail, registry);
        exhibitions.push({
            source: 'culture-portal', genre: 'exhibition', cultureId: id, title, startDate, endDate,
            eventUrl: webUrl(detail?.url) ||
                'https://www.culture.go.kr/portal/cltInfo/oneCltInfo/oneCltInfoView.do?menuNo=200010&pblprfrSn=' + id,
            imgSrc: webUrl(detail?.imgUrl) || webUrl(listing.thumbnail),
            entry: text(detail?.price) || undefined,
            venue
        });
    }
    const candidates = new Map();
    for (const {venue} of exhibitions) {
        if (!venue.proposed) continue;
        const id = venue.candidate.culturePlaceId;
        if (!candidates.has(id)) candidates.set(id, []);
        candidates.get(id).push(venue);
    }
    for (const group of candidates.values()) {
        const first = group[0].candidate;
        if (group.every(({candidate}) => nameKey(candidate.name) === nameKey(first.name) &&
            nameKey(candidate.address) === nameKey(first.address) &&
            distance(candidate.coordinates, first.coordinates) <= matchingDistance)) continue;
        for (const venue of group) {
            delete venue.proposed;
            venue.reason = 'Culture Portal venue ID has conflicting names, addresses or coordinates';
        }
    }
    const counts = {
        listed: items.length, withDetails: details.length, exhibitions: exhibitions.length, excluded: excluded.length,
        matched: exhibitions.filter(event => event.venue.matched).length,
        proposed: exhibitions.filter(event => event.venue.proposed).length,
        review: exhibitions.filter(event => event.venue.reason).length
    };
    return { start, end, counts, exhibitions, excluded };
}

function buildExhibitionMap(preview) {
    const features = new Map();
    for (const { venue, ...event } of preview.exhibitions) {
        if (!venue.matched && !venue.proposed) continue;
        const place = venue.matched || venue.candidate;
        const { lng, lat } = place.coordinates;
        const key = venue.matched ? JSON.stringify([place.name, lng, lat]) : venue.candidate.culturePlaceId;
        if (!features.has(key)) {
            features.set(key, {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [lng, lat] },
                properties: {
                    name_ko: place.name,
                    address_ko: venue.candidate.address,
                    website: venue.candidate.website,
                    culturePlaceId: venue.candidate.culturePlaceId,
                    events: []
                }
            });
        }
        features.get(key).properties.events.push(event);
    }
    return { updateDate: preview.start, features: [...features.values()] };
}

async function main([start, end]) {
    let snapshot;
    if (start === '--sample' && end) {
        snapshot = JSON.parse(await fs.readFile(end, 'utf8'));
    } else {
        if (!validDate(start) || !validDate(end) || start > end) {
            throw new Error('Usage: node scripts/culture-portal.js START END or --sample FILE');
        }
        const key = process.env.CULTURE_PORTAL_SERVICE_KEY?.trim();
        if (!key) throw new Error('CULTURE_PORTAL_SERVICE_KEY is required for a live trial');
        const cacheFile = path.join(__dirname, '.cache', 'culture-portal-' + start + '_' + end + '.json');
        snapshot = await fetchExhibitionSnapshot(start, end, key, { cacheFile });
    }
    console.log(JSON.stringify(buildExhibitionPreview(snapshot), null, 2));
}

if (require.main === module) {
    main(process.argv.slice(2)).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { fetchExhibitionSnapshot, buildExhibitionPreview, buildExhibitionMap };
