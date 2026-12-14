const BASE_URL = 'https://undr.live/api/seoul/jazz/';
const koreaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const koreaTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit'
});
const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

async function readFeed(filename, key) {
    const response = await fetch(BASE_URL + filename, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`undr.live ${filename} returned HTTP ${response.status}`);
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.length || rows.some(row => typeof row?.[key] !== 'string' || !row[key])) {
        throw new Error('Invalid undr.live feed: ' + filename);
    }
    return rows;
}

function httpUrl(value) {
    return typeof value === 'string' && /^https?:\/\/[^\s]+$/i.test(value) ? value : undefined;
}

function localSetOrder(time) {
    return (Number(time.slice(0, 2)) + 18) % 24 * 60 + Number(time.slice(3));
}

function bookingPage(value) {
    if (!httpUrl(value)) return;
    try {
        const url = new URL(value);
        const host = url.hostname.replace(/^www\./, '');
        const path = url.pathname.replace(/\/$/, '');
        if (/(?:^|\.)booking\.naver\.com$/.test(host)) {
            const business = path.match(/\/bizes\/(\d+)(?:\/|$)/)?.[1];
            if (business) return 'booking.naver.com/bizes/' + business;
        }
        if (path) return host + path;
    } catch {
        return undefined;
    }
}

async function fetchUndrEvents(start, end) {
    const [listings, english, venues, masters] = await Promise.all([
        readFeed('events.ko.json', 'id'),
        readFeed('events.en.json', 'id'),
        readFeed('venues.en.json', 'id'),
        readFeed('venue-masters.json', 'ig_handle')
    ]);
    const englishTitles = new Map(english.map(row => [row.id, row.title]));
    const venuesById = new Map(venues.map(venue => [venue.id, venue]));
    const mastersByHandle = new Map(masters.map(venue => [venue.ig_handle, venue]));
    const events = new Map();

    for (const row of listings) {
        if (events.has(row.id)) continue;
        const instant = new Date(row.datetime || '');
        if (!Number.isFinite(instant.getTime()) || !/(?:Z|[+-]\d\d:\d\d)$/.test(row.datetime)) {
            throw new Error('Invalid undr.live timestamp for ' + row.id);
        }
        const time = koreaTime.format(instant);
        const setTimes = (row.sets || []).map(set => set.time).filter(value => validTime.test(value));
        // The feed uses local midnight with no timed sets for date-only listings.
        const dateOnly = time === '00:00:00' && !setTimes.length;
        const date = dateOnly ? koreaDate.format(instant) : koreaDate.format(new Date(instant.getTime() - 6 * 3600000));
        if (date < start || date > end) continue;
        const title = typeof row.title === 'string' && row.title.trim();
        const eventUrl = httpUrl(row.source_url);
        if (!title || !eventUrl || typeof row.venue_id !== 'string' || !row.venue_id ||
            typeof row.venue_location_id !== 'string' || !row.venue_location_id) {
            throw new Error('Missing required undr.live event fields for ' + row.id);
        }
        const venue = venuesById.get(row.venue_id);
        const master = mastersByHandle.get(venue?.ig_handle || row.venue_handle);
        const locations = venue?.venue_data?.locations || master?.locations || [];
        const ticket = httpUrl(row.ticket_link);
        const booking = bookingPage(ticket);
        const mainWithoutLocation = row.venue_location_id === 'main' && !locations.some(loc => loc.location_id === 'main');
        const bookingMatches = mainWithoutLocation && booking
            ? locations.filter(loc => bookingPage(loc.booking_link) === booking) : [];
        const branch = locations.find(loc => loc.location_id === row.venue_location_id) ||
            (bookingMatches.length === 1 ? bookingMatches[0] : undefined);
        const branchUnspecified = !branch && mainWithoutLocation && locations.length > 1;
        const point = branch || (!locations.length && row.venue_location_id === 'main' ? venue : undefined);
        const englishTitle = englishTitles.get(row.id);
        const titleEn = typeof englishTitle === 'string' && englishTitle.trim();
        const artists = (row.musicians || []).map(artist => artist.name_ko || artist.name_irl || artist.name_en)
            .filter(name => typeof name === 'string' && name.trim()).map(name => name.trim());
        events.set(row.id, {
            source: 'undr',
            genre: 'jazz',
            undrId: row.id,
            undrVenueId: row.venue_id,
            undrLocationId: branch?.location_id || row.venue_location_id,
            ...(branchUnspecified && { branchUnspecified }),
            title,
            ...(titleEn && titleEn !== title && { title_en: titleEn }),
            location: branch?.i18n?.name?.ko || branch?.name || venue?.i18n_data?.name?.ko || venue?.name_irl || row.venue_handle,
            venueAddress: branch?.i18n?.address_text?.ko || branch?.address_text || point?.location_text,
            venueCoordinates: [point?.location_lon, point?.location_lat].every(Number.isFinite)
                ? [point.location_lon, point.location_lat] : undefined,
            date,
            ...(!dateOnly && {
                startTime: `${koreaDate.format(instant)}T${time}+09:00`,
                showingTimes: [...new Set([time.slice(0, 5), ...setTimes])].sort((a, b) => localSetOrder(a) - localSetOrder(b))
            }),
            artists: [...new Set(artists)],
            eventUrl,
            ticketUrls: ticket ? [ticket] : [],
            ...(row.price && { entry: row.price })
        });
    }
    return [...events.values()];
}

module.exports = { fetchUndrEvents };
