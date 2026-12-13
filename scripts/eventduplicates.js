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
        for (const key of [...url.searchParams.keys()]) {
            if (/^(?:utm_|fbclid$|igsh$|gclid$)/i.test(key)) url.searchParams.delete(key);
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
    const startsOnListingDate = event.source !== 'ra' || event.startTime?.slice(0, 10) === date;
    return {
        title: titleKey(event),
        tickets: [event.eventUrl, ...(event.ticketUrls || [])].map(ticketKey).filter(Boolean),
        artists: [...new Set((event.artists || []).filter(name => typeof name === 'string').map(normalized).filter(Boolean))].sort(),
        times: event.showingTimes?.length ? event.showingTimes : startsOnListingDate ? [localTime(event.startTime)].filter(Boolean) : []
    };
}

function samePerformance(a, b) {
    const left = a.comparable;
    const right = b.comparable;
    const differentStages = a.stageIndex !== undefined && b.stageIndex !== undefined && a.stageIndex !== b.stageIndex;
    const sameVenue = a.venueIndex !== undefined && a.venueIndex === b.venueIndex && !differentStages;
    const sameTicket = left.tickets.some(url => right.tickets.includes(url));
    const timeAgrees = left.times.some(time => right.times.includes(time));
    if (sameTicket && !differentStages && (sameVenue || a.venueIndex === undefined || b.venueIndex === undefined)) return true;
    if (!sameVenue || (left.times.length && right.times.length && !timeAgrees)) return false;
    if (left.title.length >= 4 && left.title === right.title) return true;
    const sharedLineup = left.artists.length && left.artists.length === right.artists.length &&
        left.artists.every((artist, index) => artist === right.artists[index]);
    return Boolean(sharedLineup && timeAgrees && (left.artists.length > 1 || !left.title || !right.title));
}

function bookingLinks(event) {
    if (event.source === 'kopis') return event.ticketUrls || [];
    const links = [...(event.ticketUrls || [])];
    if (event.source === 'ra' || !links.length) links.push(event.eventUrl);
    return links.filter(value => {
        const key = ticketKey(value);
        return key && !/^(?:instagram\.com|facebook\.com|youtu\.be|youtube\.com)(?:\/|$)/i.test(key);
    });
}

function mergeListing(primary, secondary) {
    const other = secondary.event;
    const merged = primary.event;
    if (other.artists?.length) {
        if (!merged.artists?.length) merged.artists = other.artists;
        else if (other.source === 'showdee') {
            merged.artists = [...new Set([...merged.artists, ...other.artists])];
        }
    }
    const links = new Map();
    for (const link of [...bookingLinks(merged), ...bookingLinks(other)]) {
        const key = ticketKey(link);
        if (key && (!links.has(key) || /^https:\/\/nol\.yanolja\.com\/ticket\/products\//i.test(link))) {
            links.set(key, link);
        }
    }
    if (links.size) merged.ticketUrls = [...links.values()];
    const sources = merged.additionalSources || [];
    if (!sources.some(source => source.source === other.source && source.url === other.eventUrl)) {
        merged.additionalSources = [...sources, { source: other.source, url: other.eventUrl }];
    }
}

function mergeKopisDuplicates(records) {
    const kopisByDate = new Map();
    for (const record of records) {
        record.comparable = comparable(record.event);
        if (record.event.source !== 'kopis' || record.venueIndex === undefined) continue;
        const date = listingDate(record.event);
        if (!date) continue;
        if (!kopisByDate.has(date)) kopisByDate.set(date, []);
        kopisByDate.get(date).push(record);
    }
    return records.filter(record => {
        if (record.event.source === 'kopis') return true;
        const matches = (kopisByDate.get(listingDate(record.event)) || []).filter(kopis => samePerformance(record, kopis));
        if (matches.length !== 1) return true;
        mergeListing(matches[0], record);
        return false;
    });
}

module.exports = { mergeKopisDuplicates };
