const { loadShowdeeEvents } = require('./showdee.js');
const { fetchRAEvents } = require('./ra.js');
const { fetchKopisEvents, kopisPosterPath } = require('./kopis.js');
const { fetchUndrEvents } = require('./undr.js');
const { fetchCultureSnapshot, buildCulturePreview, buildCultureVenueReview, buildCultureMap } = require('./culture-portal.js');
const { matchEventsToVenues } = require('./venuematcher.js');
const { matchEventsToArtists } = require('./artistmatcher.js');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const publicDirectory = path.join(__dirname, '../public');
const cacheDirectory = path.join(__dirname, '.cache');
const koreaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

function addDays(date, days) {
    const day = new Date(date + 'T00:00:00Z');
    day.setUTCDate(day.getUTCDate() + days);
    return day.toISOString().slice(0, 10);
}

function readSnapshot(name, fallback) {
    try {
        return JSON.parse(fs.readFileSync(path.join(publicDirectory, name + '.json'), 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return fallback;
    }
}

function writeSnapshots(snapshots) {
    const suffix = '.' + randomUUID() + '.tmp';
    const files = Object.entries(snapshots).map(([name, value]) => ({
        file: path.join(publicDirectory, name + '.json'),
        json: JSON.stringify(value, null, name === 'kopis-posters' ? 0 : 2)
    }));
    try {
        // Stage the whole batch before replacing any published file.
        for (const { file, json } of files) fs.writeFileSync(file + suffix, json);
        for (const { file } of files) fs.renameSync(file + suffix, file);
    } finally {
        for (const { file } of files) fs.rmSync(file + suffix, { force: true });
    }
}

function previousKopisEvents() {
    const snapshot = readSnapshot('data', { geo: { features: [] }, artists: [] });
    const posters = readSnapshot('kopis-posters', {});
    const events = new Map();
    for (const listing of [
        ...snapshot.geo.features.flatMap(feature => feature.properties.events),
        ...(snapshot.areaEvents || []),
        ...readSnapshot('unmatched', []).slice(1)
    ]) {
        if (listing.source !== 'kopis') continue;
        const { additionalSources, undrId, unmatchedReason, ...event } = listing;
        event.artists = (event.artists || []).map(artist =>
            typeof artist === 'number' ? snapshot.artists[artist]?.name : artist).filter(Boolean);
        event.imgSrc ??= posters[event.kopisId];
        if (!events.has(event.kopisId)) events.set(event.kopisId, []);
        events.get(event.kopisId).push(event);
    }
    return events;
}

async function buildEventData(events, updateDate) {
    const { geojson, areaEvents, unmatched, duplicateCount } = await matchEventsToVenues(events);
    const artistEvents = [...geojson.features.flatMap(feature => feature.properties.events), ...areaEvents, ...unmatched]
        .filter(event => event.source !== 'ra');
    const { matchedEvents, matchedArtists, unmatchedArtists, artistReview } = await matchEventsToArtists(artistEvents);
    matchedEvents.forEach((event, index) => {
        artistEvents[index].artists = event.artists;
    });
    const kopisPosters = {};
    let kopisEventCount = 0;
    for (const feature of geojson.features) {
        feature.properties.events = feature.properties.events.map(event => {
            if (event.source !== 'kopis') return event;
            kopisEventCount++;
            const { imgSrc, ...listing } = event;
            const poster = kopisPosterPath(imgSrc);
            if (poster) kopisPosters[event.kopisId] = poster;
            return listing;
        });
    }
    return {
        data: { geo: geojson, areaEvents, artists: matchedArtists },
        unmatched: [unmatchedArtists, ...unmatched.map(event => {
            if (event.source !== 'kopis') return event;
            const { imgSrc, ...listing } = event;
            return listing;
        })],
        kopisPosters,
        artistReview,
        metadata: {
            updateDate,
            eventCount: events.length - duplicateCount,
            unmatchedCount: unmatched.length,
            artistCount: matchedArtists.length + Object.keys(unmatchedArtists).length,
            kopisEventCount
        },
        duplicateCount
    };
}

async function refreshCultureEvents(start, end) {
    const key = process.env.CULTURE_PORTAL_SERVICE_KEY?.trim();
    if (!key) return;
    const reviewDirectory = process.env.CULTURE_PORTAL_REVIEW_DIR;
    // Look back for events that started before today and are still running.
    const listingStart = addDays(start, -365);
    for (const genre of ['exhibition', 'festival']) {
        try {
            const feed = await fetchCultureSnapshot(start, end, key, {
                genre, listingStart,
                cacheFile: path.join(cacheDirectory, 'culture-portal-details.json'),
                maxDetailAgeMs: 14 * 86400000
            });
            const preview = buildCulturePreview(feed);
            if (reviewDirectory) {
                try {
                    const review = buildCultureVenueReview(feed, preview);
                    fs.mkdirSync(reviewDirectory, { recursive: true });
                    fs.writeFileSync(path.join(reviewDirectory, genre + 's.json'), JSON.stringify(review, null, 2) + '\n');
                } catch (error) {
                    console.warn(`Could not write Culture Portal ${genre} venue review. ${error.message}`);
                }
            }
            const snapshot = buildCultureMap(preview);
            const pinned = snapshot.features.reduce((total, pin) => total + pin.properties.events.length, 0);
            writeSnapshots({ [genre + 's']: snapshot });
            console.log(`Culture Portal ${genre}s: ${pinned} pinned, ${snapshot.areaEvents?.length || 0} area listings, ${preview.counts.review} need venue review.`);
        } catch (error) {
            console.warn(`Culture Portal ${genre} update failed. Keeping the last snapshot. ${error.message}`);
            if (error.code === '22') break;
        }
    }
}

async function fetchKopis(start, end) {
    const key = process.env.KOPIS_SERVICE_KEY?.trim();
    const previousEvents = previousKopisEvents();
    if (!key) {
        if (previousEvents.size || readSnapshot('metadata', {}).kopisEventCount) {
            throw new Error('KOPIS_SERVICE_KEY is required to refresh data that already includes KOPIS');
        }
        return [];
    }
    return fetchKopisEvents(start, end, key, {
        cacheFile: path.join(cacheDirectory, 'kopis-details.json'), previousEvents
    });
}

async function refreshCoreEvents(start, end) {
    const showdeeSnapshot = process.env.SHOWDEE_SNAPSHOT ||
        path.join(cacheDirectory, 'showdee-' + start + '.json');
    const feeds = Object.entries({
        KOPIS: fetchKopis(start, end),
        Showdee: loadShowdeeEvents(showdeeSnapshot),
        RA: fetchRAEvents(start, end),
        'undr.live': fetchUndrEvents(start, end)
    });
    const results = await Promise.allSettled(feeds.map(([, request]) => request));
    const errors = results.flatMap((result, index) => result.status === 'rejected'
        ? [new Error(feeds[index][0] + ' refresh failed', { cause: result.reason })] : []);
    if (errors.length) {
        console.error('Keeping the previous core event snapshot.', ...errors);
        return false;
    }
    const { data, unmatched, metadata, duplicateCount, kopisPosters, artistReview } = await buildEventData(
        results.flatMap(result => result.value), start
    );
    writeSnapshots({ data, unmatched, 'kopis-posters': kopisPosters, 'artist-review': artistReview, metadata });
    console.log('Listed ' + (metadata.eventCount - metadata.unmatchedCount) + '/' + metadata.eventCount +
        ' events, including ' + data.areaEvents.length + ' area listings. Consolidated ' + duplicateCount + ' duplicate listings.');
    return true;
}

async function main() {
    const start = koreaDate.format(new Date());
    const end = addDays(start, 365);
    console.log(`Fetching events from ${start} to ${end}`);
    const [coreRefreshed, cultureRefreshed] = await Promise.allSettled([refreshCoreEvents(start, end), refreshCultureEvents(start, end)]);
    if (coreRefreshed.status === 'rejected') throw coreRefreshed.reason;
    if (cultureRefreshed.status === 'rejected') throw cultureRefreshed.reason;
    return coreRefreshed.value;
}

if (require.main === module) {
    main().then(refreshed => {
        if (!refreshed) process.exitCode = 2;
    }).catch(error => {
        console.error('Update failed.', error);
        process.exitCode = 1;
    });
}

module.exports = { buildEventData };
