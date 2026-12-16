const fs = require('node:fs/promises');
const path = require('node:path');
const { XMLParser, XMLValidator } = require('fast-xml-parser');
const Holidays = require('date-holidays');
const { retryAfterMs } = require('./fetch-json.js');

const BASE_URL = 'https://kopis.or.kr/openApi/restful/';
const PAGE_SIZE = 100;
const parser = new XMLParser({ parseTagValue: false });
const weekdays = '일월화수목금토';
const genres = {
    CCCD: { key: 'gigs', name: '대중음악' },
    CCCA: { key: 'classical', name: '서양음악(클래식)' },
    CCCC: { key: 'gugak', name: '한국음악(국악)' },
    AAAA: { key: 'play', name: '연극' },
    GGGA: { key: 'musical', name: '뮤지컬' },
    BBBC: { key: 'dance', name: '무용(서양/한국무용)' },
    BBBE: { key: 'dance', name: '대중무용' },
    EEEB: { key: 'circus-magic', name: '서커스/마술' },
    EEEA: { key: 'multidisciplinary', name: '복합' }
};
const genreCodeByName = new Map(Object.entries(genres).map(([code, { name }]) => [name, code]));
const koreanHolidays = new Holidays('KR');
const holidaysByYear = new Map();

function addDays(date, days) {
    const result = new Date(date + 'T00:00:00Z');
    result.setUTCDate(result.getUTCDate() + days);
    return result.toISOString().slice(0, 10);
}

function isPublicHoliday(date) {
    const year = Number(date.slice(0, 4));
    if (!holidaysByYear.has(year)) {
        const days = new Set();
        for (const holiday of koreanHolidays.getHolidays(year - 1).concat(koreanHolidays.getHolidays(year))) {
            if (holiday.type !== 'public') continue;
            const first = holiday.date.slice(0, 10);
            const duration = Math.round((holiday.end - holiday.start) / 86400000);
            for (let offset = 0; offset < duration; offset++) days.add(addDays(first, offset));
        }
        holidaysByYear.set(year, days);
    }
    return holidaysByYear.get(year).has(date);
}

class KopisUnavailable extends Error {}

async function fetchKopisXml(url, label, retryDelays) {
    let failure;
    let retryAfter = 0;
    for (const delay of retryDelays) {
        const wait = Math.max(delay, retryAfter);
        if (wait) await new Promise(resolve => setTimeout(resolve, wait));
        retryAfter = 0;
        let response;
        try {
            response = await fetch(url, {
                headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/xml,text/xml,*/*' },
                redirect: 'error',
                signal: AbortSignal.timeout(20000)
            });
            if (response.ok) return await response.text();
        } catch {
            failure = new KopisUnavailable('KOPIS request failed for ' + label);
            continue;
        }
        await response.body?.cancel().catch(() => {});
        const { status } = response;
        const message = 'KOPIS HTTP ' + status + ' for ' + label;
        // KOPIS has returned intermittent HTTP 400s for requests that succeed on retry.
        if (![400, 408, 429].includes(status) && status < 500) throw new Error(message);
        failure = new KopisUnavailable(message);
        retryAfter = retryAfterMs(response);
        if (retryAfter > 60_000) throw new KopisUnavailable(message + '. Retry-After exceeds 60s.');
    }
    throw failure;
}

async function requestKopis(endpoint, key, parameters = {}) {
    const url = new URL(endpoint, BASE_URL);
    url.search = new URLSearchParams({ service: key, ...parameters });
    let label = parameters.stdate
        ? `${endpoint} (${parameters.shcate ?? 'all genres'}, ${parameters.stdate}–${parameters.eddate}, page ${parameters.cpage})`
        : endpoint;
    if (parameters.afterdate) label += ' afterdate=' + parameters.afterdate;
    const retryDelays = parameters.stdate ? [0, 1000, 3000, 8000, 16000, 30000, 60000] : [0, 1000, 3000];
    const xml = await fetchKopisXml(url, label, retryDelays);
    if (XMLValidator.validate(xml) !== true || /<!DOCTYPE/i.test(xml)) {
        throw new Error('Invalid KOPIS XML for ' + label);
    }
    const { dbs } = parser.parse(xml);
    if (dbs === undefined || (dbs && !Object.hasOwn(dbs, 'db'))) {
        throw new Error('Invalid KOPIS response for ' + label);
    }
    const rows = Array.isArray(dbs?.db) ? dbs.db : dbs?.db ? [dbs.db] : [];
    const error = rows.find(row => row.errmsg || row.returncode);
    if (error) throw new Error('KOPIS service error ' + (error.returncode || 'unknown') + ' for ' + label);
    return rows;
}

async function listPerformances(start, end, key, genreCode = 'CCCD', afterDate) {
    const performances = new Map();
    for (let first = start; first <= end; first = addDays(first, 31)) {
        const last = [addDays(first, 30), end].sort()[0];
        const seenPages = new Set();
        for (let page = 1; page <= 999; page++) {
            const rows = await requestKopis('pblprfr', key, {
                stdate: first.replaceAll('-', ''),
                eddate: last.replaceAll('-', ''),
                ...(genreCode && { shcate: genreCode }),
                cpage: page,
                rows: PAGE_SIZE,
                ...(afterDate && { afterdate: afterDate.replaceAll('-', '') })
            });
            const ids = rows.map(row => row.mt20id);
            const signature = JSON.stringify(ids);
            if (ids.some(id => !/^PF\d+$/.test(id)) || seenPages.has(signature) || rows.length > PAGE_SIZE) {
                throw new Error('Invalid KOPIS performance page for ' + first + ', page ' + page);
            }
            seenPages.add(signature);
            rows.forEach(row => performances.set(row.mt20id, row));
            if (rows.length < PAGE_SIZE) break;
            if (page === 999) throw new Error('KOPIS pagination limit reached for ' + first);
            await new Promise(resolve => setTimeout(resolve, 160));
        }
        await new Promise(resolve => setTimeout(resolve, 160));
    }
    return [...performances.values()];
}

function showings(first, last, guidance) {
    const times = text => [...new Set(text.match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/g) || [])];
    const holiday = guidance.match(/(?:HOL|공휴일)\s*\(([^)]*)\)/);
    const holidayTimes = holiday && times(holiday[1]);
    if (first === last) {
        return [{ date: first, times: holidayTimes && isPublicHoliday(first) ? holidayTimes : times(guidance) }];
    }
    const weekly = new Map();
    for (const match of guidance.matchAll(/([일월화수목금토])요일(?:\s*[~∼–-]\s*([일월화수목금토])요일)?\s*\(([^)]*)\)/g)) {
        const start = weekdays.indexOf(match[1]);
        const end = weekdays.indexOf(match[2] || match[1]);
        for (let day = start; ; day = (day + 1) % 7) {
            weekly.set(day, times(match[3]));
            if (day === end) break;
        }
    }
    const daily = guidance.match(/매일\s*\(([^)]*)\)/);
    const dates = [];
    for (let date = first; date <= last; date = addDays(date, 1)) {
        const weekDay = new Date(date + 'T00:00:00Z').getUTCDay();
        const regularTimes = daily ? times(daily[1]) : weekly.get(weekDay);
        const dayTimes = holidayTimes && isPublicHoliday(date) ? holidayTimes : regularTimes;
        if (dayTimes) dates.push({ date, times: dayTimes });
    }
    if (!dates.length) return [{ date: first, times: [] }];
    return dates;
}

function isOverseasPerformance({ area, fcltynm }) {
    // Some overseas listings leave area blank and put the location in the venue label.
    return area?.trim() === '해외' || /\[(?:해외|일본)(?=\s|\])/.test(fcltynm || '');
}

function normalizePerformance(listing, detail, start, end, genreCode = 'CCCD') {
    if (/취소|공연완료/.test(detail.prfstate || listing.prfstate || '')) return [];
    if (isOverseasPerformance(listing) || isOverseasPerformance(detail)) return [];
    const performance = { ...listing, ...detail };
    const genre = genres[genreCodeByName.get(performance.genrenm?.trim()) ?? genreCode].key;
    const first = performance.prfpdfrom?.replaceAll('.', '-');
    const last = performance.prfpdto?.replaceAll('.', '-');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || !/^\d{4}-\d{2}-\d{2}$/.test(last) || first > last) {
        throw new Error('Invalid performance dates for ' + listing.mt20id);
    }
    const eventUrl = 'https://kopis.or.kr/mob/db/pblprfrView.do?mt20Id=' + listing.mt20id;
    const schedule = performance.dtguidance?.trim() || '';
    const related = performance.relates?.relate;
    const ticketUrls = (Array.isArray(related) ? related : related ? [related] : [])
        .map(link => link.relateurl).filter(url => /^https?:\/\//i.test(url || ''));
    return showings(first, last, schedule).filter(show => show.date >= start && show.date <= end).map(show => ({
        source: 'kopis',
        genre,
        kopisId: listing.mt20id,
        kopisFacilityId: performance.mt10id,
        kopisStageId: performance.mt13id,
        title: performance.prfnm,
        location: performance.fcltynm,
        date: show.date,
        showingTimes: show.times,
        schedule: show.times.length ? undefined : schedule || undefined,
        artists: (performance.prfcast || '').replace(/\s+등\s*$/, '').split(/[,，]/).map(name => name.trim()).filter(Boolean),
        eventUrl,
        ticketUrls,
        entry: performance.pcseguidance?.trim(),
        imgSrc: performance.poster
    }));
}

function kopisPosterPath(value) {
    if (!value) return undefined;
    try {
        const url = new URL(value, BASE_URL);
        if (['http:', 'https:'].includes(url.protocol) && ['kopis.or.kr', 'www.kopis.or.kr'].includes(url.hostname) &&
            url.pathname.startsWith('/upload/')) {
            return url.pathname + url.search;
        }
    } catch {
        return undefined;
    }
}

async function readDetailCache(filename) {
    if (filename) {
        try {
            const stored = JSON.parse(await fs.readFile(filename, 'utf8'));
            return { scanDate: stored?.scanDate, details: new Map(Object.entries(stored?.details || {})) };
        } catch (error) {
            if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
        }
    }
    return { details: new Map() };
}

function listingSignature(listing) {
    return JSON.stringify([
        listing.prfnm, listing.fcltynm, listing.prfpdfrom, listing.prfpdto,
        listing.genrenm, listing.prfstate, listing.poster, listing.updatedate
    ]);
}

async function fetchKopisEvents(start, end, key, {
    cacheFile, previousEvents = new Map(), genreCodes
} = {}) {
    const genreFilters = genreCodes ?? [null];
    const byId = new Map();
    for (const filter of genreFilters) {
        if (filter !== null && !Object.hasOwn(genres, filter)) throw new Error('Unsupported KOPIS genre: ' + filter);
        for (const listing of await listPerformances(start, end, key, filter)) {
            if (/취소|공연완료/.test(listing.prfstate || '') || isOverseasPerformance(listing) || byId.has(listing.mt20id)) continue;
            const genreCode = filter ?? genreCodeByName.get(listing.genrenm?.trim());
            if (!genreCode) throw new Error('Unrecognized KOPIS listing genre for ' + listing.mt20id);
            byId.set(listing.mt20id, { listing, genreCode });
        }
    }
    const listings = [...byId.values()];
    const { scanDate, details: cache } = await readDetailCache(cacheFile);
    for (const id of cache.keys()) if (!byId.has(id)) cache.delete(id);
    let scannedOn = start;
    if (cache.size && scanDate) {
        // Overlap the last scan day because KOPIS only accepts a date, without a time.
        try {
            for (const filter of genreFilters) {
                const changed = await listPerformances(start, end, key, filter, addDays(scanDate, -1));
                for (const { mt20id } of changed) {
                    const saved = cache.get(mt20id);
                    if (saved) saved.needsRefresh = true;
                }
            }
        } catch (error) {
            if (!(error instanceof KopisUnavailable)) throw error;
            console.warn(error.message + '. Will check for changes from the same date next run.');
            scannedOn = scanDate;
        }
    }
    const events = [];
    const missing = [];
    let requestCount = 0;

    async function loadDetails({ listing, genreCode }) {
        const id = listing.mt20id;
        const signature = listingSignature(listing);
        const saved = cache.get(id);
        const unchanged = saved?.signature === signature && saved.detail?.mt20id === id;
        const normalize = detail => normalizePerformance(listing, detail, start, end, genreCode);
        if (unchanged && !saved.needsRefresh) return normalize(saved.detail);

        let detail;
        try {
            requestCount++;
            [detail] = await requestKopis('pblprfr/' + id, key);
        } catch (error) {
            if (!(error instanceof KopisUnavailable)) throw error;
            if (unchanged) {
                console.warn(error.message + '. Using cached detail.');
                return normalize(saved.detail);
            }
            const first = listing.prfpdfrom?.replaceAll('.', '-');
            const last = listing.prfpdto?.replaceAll('.', '-');
            const previous = (previousEvents.get(id) || [])
                .filter(event => event.date >= start && event.date <= end && event.date >= first && event.date <= last);
            if (previous.length) {
                console.warn(error.message + '. Keeping previously published dates within the current listing range.');
                return previous.map(event => ({ ...event, genre: genres[genreCode].key }));
            }
            missing.push(id);
            console.warn(error.message + '. No saved detail for this performance.');
            return [];
        }
        if (detail?.mt20id !== id) throw new Error('Missing KOPIS detail for ' + id);
        const result = normalize(detail);
        cache.set(id, { signature, detail });
        return result;
    }

    try {
        for (let offset = 0; offset < listings.length; offset += 4) {
            const requestsBeforeBatch = requestCount;
            // Wait for all requests to settle so successful responses can be saved even if another fails.
            const batch = await Promise.allSettled(listings.slice(offset, offset + 4).map(loadDetails));
            for (const result of batch) {
                if (result.status === 'rejected') throw result.reason;
                events.push(...result.value);
            }
            if (missing.length > Math.max(1, Math.floor(listings.length * 0.02))) {
                throw new Error('KOPIS details unavailable for too many performances: ' + missing.join(', '));
            }
            if (requestCount > requestsBeforeBatch && offset + 4 < listings.length) {
                await new Promise(resolve => setTimeout(resolve, 560));
            }
        }
        if (missing.length && !events.length) throw new Error('KOPIS returned no usable performances');
    } finally {
        if (cacheFile && cache.size) {
            await fs.mkdir(path.dirname(cacheFile), { recursive: true });
            const temporary = cacheFile + '.' + process.pid + '.tmp';
            try {
                await fs.writeFile(temporary, JSON.stringify({ scanDate: scannedOn, details: Object.fromEntries(cache) }));
                await fs.rename(temporary, cacheFile);
            } finally {
                await fs.rm(temporary, { force: true });
            }
        }
    }
    if (cacheFile) {
        console.log(`KOPIS details: requested ${requestCount}/${listings.length} performances. Unavailable without fallback: ${missing.length}.`);
    }
    return events;
}

module.exports = { fetchKopisEvents, normalizePerformance, listPerformances, requestKopis, kopisPosterPath };
