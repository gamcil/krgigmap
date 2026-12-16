function normalized(value) {
    return (value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function listingDate(event) {
    return event.date?.match(/^\d{4}-\d{2}-\d{2}(?=$|T)/)?.[0];
}

function titleKey(event) {
    const year = listingDate(event)?.slice(0, 4);
    const title = (event.title || '').replace(/\s*\[(?:서울|부산|대구|인천|광주|대전|울산|세종|제주|고양|수원|전주|성남|창원)\]\s*$/, '');
    return normalized(year ? title.replace(new RegExp('\\b' + year + '(?:년)?\\b', 'g'), '') : title);
}

function ticketKey(value) {
    try {
        const url = new URL(value);
        if (!['http:', 'https:'].includes(url.protocol)) return;
        const host = url.hostname.replace(/^www\./, '');
        const pathname = url.pathname.replace(/\/$/, '');
        if (!pathname || (host === 'instagram.com' && !/^\/(?:p|reel)\/[^/]+$/.test(pathname))) return;
        const nolProduct = host === 'nol.yanolja.com' && pathname.match(/^\/ticket\/products\/(\d+)$/)?.[1];
        const interparkProduct = host === 'ticket.interpark.com' && /^\/ticket\/goods\/goodsinfo\.asp$/i.test(pathname)
            && url.searchParams.get('GoodsCode');
        const product = nolProduct || interparkProduct;
        if (product && /^\d+$/.test(product)) return 'nol.yanolja.com/ticket/products/' + product;
        const is29cmCatalog = host === 'ticket.29cm.co.kr' && /^\/catalog\/\d+$/.test(pathname);
        for (const key of [...url.searchParams.keys()]) {
            if (/^(?:utm_|fbclid$|igsh$|gclid$)/i.test(key) ||
                (is29cmCatalog && /^category(?:Large|Medium|Small)Code$/.test(key))) url.searchParams.delete(key);
        }
        url.searchParams.sort();
        return host + pathname + url.search;
    } catch {
        return undefined;
    }
}

function localTime(value) {
    if (!value) return undefined;
    if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return value.match(/T(\d{2}:\d{2})/)?.[1];
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return undefined;
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }).format(date);
}

function comparable(event) {
    const date = listingDate(event);
    const time = event.source !== 'ra' || event.startTime?.slice(0, 10) === date
        ? localTime(event.startTime) : undefined;
    return {
        title: titleKey(event),
        englishTitle: event.title_en ? titleKey({ ...event, title: event.title_en }) : '',
        times: event.showingTimes?.length ? event.showingTimes : [time].filter(Boolean),
        artists: [...new Set((event.artists || []).filter(name => typeof name === 'string').map(normalized).filter(Boolean))].sort(),
        tickets: [event.eventUrl, ...(event.ticketUrls || [])].map(ticketKey).filter(Boolean)
    };
}

function bookingLinks(event) {
    if (event.source === 'kopis') return event.ticketUrls || [];
    const links = [...(event.ticketUrls || [])];
    if (event.source === 'ra' || (event.source !== 'undr' && !links.length)) links.push(event.eventUrl);
    return links.filter(value => {
        const key = ticketKey(value);
        return key && !/^(?:instagram\.com|facebook\.com|youtu\.be|youtube\.com)(?:\/|$)/i.test(key);
    });
}

function overlaps(left, right) {
    return left.some(value => right.includes(value));
}

function sameUndrListing(record, candidate) {
    const left = record.comparable;
    const right = candidate.comparable;
    const { event } = record;
    const other = candidate.event;
    if (!left.title || left.title !== right.title ||
        event.undrVenueId !== other.undrVenueId || event.undrLocationId !== other.undrLocationId) return false;
    if (left.times.length && (event.eventUrl !== other.eventUrl ||
        !left.times.every(time => right.times.includes(time)))) return false;
    if (left.artists.length && right.artists.length && !overlaps(left.artists, right.artists)) return false;
    const leftTickets = bookingLinks(event).map(ticketKey);
    const rightTickets = bookingLinks(other).map(ticketKey);
    return !leftTickets.length || !rightTickets.length || overlaps(leftTickets, rightTickets);
}

function similarTitle(left, right) {
    if (Math.min(left.length, right.length) < 8) return false;
    if (String(left.match(/\d+/g)) !== String(right.match(/\d+/g))) return false;
    const maxEdits = Math.floor(Math.max(left.length, right.length) / 5);
    if (Math.abs(left.length - right.length) > maxEdits) return false;

    let distances = Array.from({ length: right.length + 1 }, (_, index) => index);
    for (let i = 0; i < left.length; i++) {
        const next = [i + 1];
        for (let j = 0; j < right.length; j++) {
            next.push(Math.min(next[j] + 1, distances[j + 1] + 1, distances[j] + Number(left[i] !== right[j])));
        }
        distances = next;
    }
    return distances[right.length] <= maxEdits;
}

function similarBilling(left, right) {
    const sharedArtists = left.artists.filter(artist => right.artists.includes(artist));
    if (left.artists.length && right.artists.length && !sharedArtists.length) return false;
    const artists = sharedArtists.length ? sharedArtists : [...left.artists, ...right.artists];
    if (!artists.length) return false;

    for (const leftTitle of [left.title, left.englishTitle].filter(Boolean)) {
        for (const rightTitle of [right.title, right.englishTitle].filter(Boolean)) {
            if (sharedArtists.length && similarTitle(leftTitle, rightTitle)) return true;
            // A credited artist named in both titles can identify the act and anchor a prefixed title.
            if (artists.some(artist => {
                if (artist.length < 2) return false;
                const leftStart = leftTitle.indexOf(artist);
                const rightStart = rightTitle.indexOf(artist);
                return leftStart >= 0 && rightStart >= 0 && (leftStart === 0 || rightStart === 0) &&
                    similarTitle(leftTitle.slice(leftStart), rightTitle.slice(rightStart));
            })) return true;
        }
    }
    return false;
}

function samePerformance(record, candidate) {
    const left = record.comparable;
    const right = candidate.comparable;
    const sameStage = record.stageIndex === undefined || candidate.stageIndex === undefined ||
        record.stageIndex === candidate.stageIndex;
    if (!sameStage) return false;
    const sameVenue = record.venueIndex !== undefined && record.venueIndex === candidate.venueIndex;
    const undr = record.event.source === 'undr';
    const timeAgrees = overlaps(left.times, right.times);
    // undr.live announcements often cover several sets. Only booking URLs can match across sources.
    if (undr && (!sameVenue || !timeAgrees)) return false;
    const sharedTicket = undr
        ? overlaps(bookingLinks(record.event).map(ticketKey), bookingLinks(candidate.event).map(ticketKey))
        : overlaps(left.tickets, right.tickets);
    if (sharedTicket && (sameVenue || record.venueIndex === undefined)) return true;
    if (!sameVenue || (left.times.length && right.times.length && !timeAgrees)) return false;
    if (right.title.length >= 4 && (left.title === right.title || (undr && left.englishTitle === right.title))) return true;
    if (timeAgrees && similarBilling(left, right)) return true;
    return timeAgrees && left.artists.length > 0 && left.artists.length === right.artists.length &&
        left.artists.every((artist, index) => artist === right.artists[index]) &&
        (left.artists.length > 1 || (!undr && (!left.title || !right.title)));
}

const festivalTitle = /(?:페스티벌|축제|festival)$/;

function isFestivalProgram(festival, program) {
    const parent = festival.event;
    const child = program.event;
    const left = festival.comparable;
    const right = program.comparable;
    if (!child.kopisId || parent.kopisId === child.kopisId || festivalTitle.test(right.title) ||
        festival.venueIndex !== program.venueIndex ||
        parent.kopisStageId !== child.kopisStageId || parent.genre !== child.genre ||
        left.times.length !== right.times.length || !left.times.every(time => right.times.includes(time)) ||
        normalized(parent.entry) !== normalized(child.entry) || !overlaps(left.artists, right.artists)) return false;
    // The program must name the festival explicitly, followed by its own billing.
    return [...(child.title || '').matchAll(/[,，:：](?=\s*\S)/g)]
        .some(separator => titleKey({ date: child.date, title: child.title.slice(0, separator.index) }) === left.title);
}

function mergeBookingLinks(primary, secondary) {
    const links = new Map();
    for (const link of [...bookingLinks(primary), ...bookingLinks(secondary)]) {
        const key = ticketKey(link);
        if (key && (!links.has(key) || /^https:\/\/nol\.yanolja\.com\/ticket\/products\//i.test(link))) {
            links.set(key, link);
        }
    }
    if (links.size) primary.ticketUrls = [...links.values()];
}

function mergeListing(primary, secondary) {
    const merged = primary.event;
    const other = secondary.event;
    const sameSource = merged.source === other.source;
    if (other.artists?.length && (!merged.artists?.length || sameSource || other.source === 'showdee')) {
        merged.artists = [...new Set([...(merged.artists || []), ...other.artists])];
    }
    if (sameSource) {
        if (!merged.ticketUrls?.length) merged.ticketUrls = other.ticketUrls;
        if (other.title_en && !merged.title_en) merged.title_en = other.title_en;
        if (other.entry && !merged.entry) merged.entry = other.entry;
        primary.comparable = comparable(merged);
        return;
    }
    mergeBookingLinks(merged, other);
    const sources = merged.additionalSources || [];
    if (!sources.some(source => source.source === other.source && source.url === other.eventUrl)) {
        merged.additionalSources = [...sources, { source: other.source, url: other.eventUrl }];
    }
    if (other.source === 'undr') {
        merged.genre = 'jazz';
        merged.undrId = other.undrId;
        if (other.entry && !merged.entry) merged.entry = other.entry;
    }
}

function mergeEventDuplicates(records) {
    const byDate = new Map();
    for (const record of records) {
        const date = listingDate(record.event);
        if (!date) continue;
        record.comparable = comparable(record.event);
        if (!byDate.has(date)) byDate.set(date, []);
        byDate.get(date).push(record);
    }

    const removed = new Set();
    function merge(primary, secondary) {
        mergeListing(primary, secondary);
        removed.add(secondary);
    }

    for (const day of byDate.values()) {
        const undr = day.filter(record => record.event.source === 'undr' && !record.event.branchUnspecified)
            .sort((a, b) => b.comparable.times.length - a.comparable.times.length);
        const timed = [];
        for (const record of undr) {
            const matches = timed.filter(candidate => sameUndrListing(record, candidate));
            if (matches.length === 1) merge(matches[0], record);
            else if (record.comparable.times.length) timed.push(record);
        }

        const nonUndr = day.filter(record => record.event.source !== 'undr');
        const kopis = nonUndr.filter(record => record.event.source === 'kopis' && record.venueIndex !== undefined);
        const festivalPrograms = [];
        for (const festival of kopis) {
            const { event, comparable: billing } = festival;
            if (!event.kopisId || !event.kopisStageId || !normalized(event.entry) || !billing.times.length ||
                !festivalTitle.test(billing.title)) continue;
            const matches = kopis.filter(program => isFestivalProgram(festival, program));
            if (matches.length !== 1) continue;
            const [program] = matches;
            festivalPrograms.push([program.event, event]);
            removed.add(festival);
        }
        for (const record of nonUndr.filter(record => record.event.source !== 'kopis')) {
            const matches = kopis.filter(candidate => !removed.has(candidate) && samePerformance(record, candidate));
            if (matches.length === 1) merge(matches[0], record);
        }

        const undrMatches = new Map();
        const candidates = nonUndr.filter(record => !removed.has(record) && record.venueIndex !== undefined);
        for (const record of undr.filter(record => !removed.has(record) && record.venueIndex !== undefined)) {
            const matches = candidates.filter(candidate => samePerformance(record, candidate));
            if (matches.length !== 1) continue;
            const [candidate] = matches;
            if (!undrMatches.has(candidate)) undrMatches.set(candidate, []);
            undrMatches.get(candidate).push(record);
        }
        for (const [candidate, matches] of undrMatches) {
            if (matches.length === 1) merge(candidate, matches[0]);
        }
        // A festival booking link can cover several programs. Keep it out of cross-source matching.
        for (const [program, festival] of festivalPrograms) mergeBookingLinks(program, festival);
    }
    return records.filter(record => !removed.has(record));
}

module.exports = { mergeEventDuplicates };
