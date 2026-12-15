/**
 * Main script for fetching events and matching them to venues.
 *
 * Generates:
 *
 *   ../public/data.json
 *       GeoJSON file used for display in Maplibre. Each venue
 *       is one Feature in the FeatureCollection. Events are populated
 *       in the feature.properties.events property.
 *
 *   ../public/unmatched.json
 *       Events that could not be matched to venues.
 */

const { loadShowdeeEvents } = require('./showdee.js');
const { fetchRAEvents } = require('./ra.js');
const { fetchKopisEvents, kopisPosterPath } = require('./kopis.js');
const { fetchUndrEvents } = require('./undr.js');
const { fetchCultureSnapshot, buildCulturePreview, buildCultureMap } = require('./culture-portal.js');
const { matchEventsToVenues } = require('./venuematcher.js');
const { matchEventsToArtists } = require('./artistmatcher.js');
const fs = require('fs');
const path = require('node:path');

function previousKopisEvents() {
    function load(name, fallback) {
        const filename = path.resolve(__dirname, '../public', name + '.json');
        return fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')) : fallback;
    }
    const snapshot = load('data', { geo: { features: [] }, artists: [] });
    const posters = load('kopis-posters', {});
    const events = new Map();
    for (const listing of [
        ...snapshot.geo.features.flatMap(feature => feature.properties.events),
        ...load('unmatched', []).slice(1)
    ]) {
        if (listing.source !== 'kopis') continue;
        const { additionalSources, undrId, unmatchedReason, ...event } = listing;
        event.artists = (event.artists || []).map(artist =>
            typeof artist === 'number' ? snapshot.artists[artist]?.name : artist).filter(Boolean);
        event.imgSrc = posters[event.kopisId];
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

async function fetchCultureEvents(start, end) {
    const key = process.env.CULTURE_PORTAL_SERVICE_KEY?.trim();
    if (!key) return [];
    const previews = [];
    // Look back for events that started before today and are still running.
    const listingStart = new Date(start + 'T00:00:00Z');
    listingStart.setUTCDate(listingStart.getUTCDate() - 365);
    for (const genre of ['exhibition', 'festival']) {
        try {
            const snapshot = await fetchCultureSnapshot(start, end, key, {
                genre, listingStart: listingStart.toISOString().slice(0, 10),
                cacheFile: path.join(__dirname, '.cache', 'culture-portal-details.json'),
                maxDetailAgeMs: 14 * 86400000
            });
            previews.push([genre, buildCulturePreview(snapshot)]);
        } catch (error) {
            console.warn(`Culture Portal ${genre} update failed. Keeping the last snapshot. ${error.message}`);
            if (error.code === '22') break;
        }
    }
    return previews;
}

function publishCultureEvents(genre, preview) {
    const file = path.join(__dirname, '../public', genre + 's.json');
    try {
        const snapshot = buildCultureMap(preview);
        fs.writeFileSync(file + '.tmp', JSON.stringify(snapshot, null, 2));
        fs.renameSync(file + '.tmp', file);
        const pinned = snapshot.features.reduce((total, pin) => total + pin.properties.events.length, 0);
        console.log(`Culture Portal ${genre}s: ${pinned} pinned, ${snapshot.areaEvents?.length || 0} area listings, ${preview.counts.review} need venue review.`);
    } catch (error) {
        console.warn(`Culture Portal ${genre} update failed. Keeping the last snapshot. ${error.message}`);
    }
}

async function main() {
    const startDateStr = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
    const endDate = new Date(startDateStr + 'T00:00:00Z');
    endDate.setUTCDate(endDate.getUTCDate() + 365);
    const endDateStr = endDate.toISOString().slice(0, 10);

    console.log(`Fetching events from ${startDateStr} to ${endDateStr}`);
    const kopisKey = process.env.KOPIS_SERVICE_KEY?.trim();
    const previousMetadata = path.resolve(__dirname, '../public/metadata.json');
    if (!kopisKey && fs.existsSync(previousMetadata) && JSON.parse(fs.readFileSync(previousMetadata)).kopisEventCount) {
        throw new Error('KOPIS_SERVICE_KEY is required to refresh data that already includes KOPIS');
    }
    const kopisOptions = kopisKey ? {
        cacheFile: path.join(__dirname, '.cache', 'kopis-details.json'),
        previousEvents: previousKopisEvents()
    } : undefined;
    const showdeeSnapshot = process.env.SHOWDEE_SNAPSHOT ||
        path.join(__dirname, '.cache', 'showdee-' + startDateStr + '.json');
    const [kopisEvents, showdeeEvents, raEvents, undrEvents, culturePreviews] = await Promise.all([
        kopisKey ? fetchKopisEvents(startDateStr, endDateStr, kopisKey, kopisOptions) : [],
        loadShowdeeEvents(showdeeSnapshot),
        fetchRAEvents(startDateStr, endDateStr),
        fetchUndrEvents(startDateStr, endDateStr),
        fetchCultureEvents(startDateStr, endDateStr)
    ]);
    const { data, unmatched, metadata, duplicateCount, kopisPosters, artistReview } = await buildEventData(
        [...kopisEvents, ...showdeeEvents, ...raEvents, ...undrEvents], startDateStr
    );
    console.log('Listed ' + (metadata.eventCount - metadata.unmatchedCount) + '/' + metadata.eventCount +
        ' events, including ' + data.areaEvents.length + ' area listings. Consolidated ' + duplicateCount + ' duplicate listings.');
    for (const [file, value] of Object.entries({ data, unmatched, metadata })) {
        fs.writeFileSync(path.resolve(__dirname, '../public', file + '.json'), JSON.stringify(value, null, 2));
    }
    fs.writeFileSync(path.resolve(__dirname, '../public/kopis-posters.json'), JSON.stringify(kopisPosters));
    fs.writeFileSync(path.resolve(__dirname, '../public/artist-review.json'), JSON.stringify(artistReview, null, 2));
    for (const [genre, preview] of culturePreviews) publishCultureEvents(genre, preview);
}

if (require.main === module) {
    main().catch(error => {
        console.error('Update failed.', error);
        process.exitCode = 1;
    });
}

module.exports = { buildEventData };
