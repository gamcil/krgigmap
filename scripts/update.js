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
    const undrEvents = await fetchUndrEvents(startDateStr, endDateStr);
    // Validate KOPIS before fetching Showdee.
    const kopisEvents = kopisKey ? await fetchKopisEvents(startDateStr, endDateStr, kopisKey, {
        cacheFile: path.join(__dirname, '.cache', 'kopis-details.json'),
        previousEvents: previousKopisEvents()
    }) : [];
    const showdeeSnapshot = process.env.SHOWDEE_SNAPSHOT ||
        path.join(__dirname, '.cache', 'showdee-' + startDateStr + '.json');
    const showdeeEvents = await loadShowdeeEvents(showdeeSnapshot);
    const raEvents = await fetchRAEvents(startDateStr, endDateStr);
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
}

if (require.main === module) {
    main().catch(error => {
        console.error('Update failed.', error);
        process.exitCode = 1;
    });
}

module.exports = { buildEventData };
