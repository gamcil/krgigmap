import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.19.0/dist/maplibre-gl.mjs';

// Third-party glyph credits are in marker-icon-licenses.txt.
const eventMarkers = {
    indie: { label: 'Indie', color: '#087e7b', glyph: '<svg x="-1" y="-1" width="18" height="18" viewBox="0 0 32 32" fill="#fff" stroke="none"><path d="M30.8,2.6l-1.4-1.4c-0.3-0.3-0.9-0.4-1.3-0.1l-4.3,2.9c-0.2,0.2-0.4,0.4-0.4,0.7c0,0.3,0.1,0.6,0.3,0.8l0,0l-5.3,5.3 L1.8,15.9c-0.4,0.1-0.7,0.5-0.7,0.9c0,0.4,0.2,0.8,0.6,1l9,3.5l3.5,9c0.1,0.4,0.5,0.6,0.9,0.6c0,0,0,0,0,0c0.4,0,0.8-0.3,0.9-0.7 L21.4,13l-2.5,2.5c-0.4,0.4-1,0.4-1.4,0c-0.2-0.2-0.3-0.5-0.3-0.7l7.9-7.9l0.7,0.7c0,0,0,0,0,0l0.7,0.7c0.2,0.2,0.4,0.3,0.7,0.3 c0,0,0.1,0,0.1,0c0.3,0,0.6-0.2,0.7-0.4l2.9-4.3C31.2,3.5,31.2,3,30.8,2.6z M15.8,20.5c-0.2,0.2-0.5,0.3-0.7,0.3s-0.5-0.1-0.7-0.3 l-2.9-2.9c-0.4-0.4-0.4-1,0-1.4s1-0.4,1.4,0l2.9,2.9C16.2,19.5,16.2,20.1,15.8,20.5z"/></svg>' },
    electronic: { label: 'Electronic', color: '#7151b5', glyph: '<path d="M1 8h2l2-4 3 8 3-8 2 4h2"/>' },
    gigs: { label: 'Popular music', color: '#a93461', glyph: '<path d="M7 11V3l7-2v8"/><ellipse cx="4.5" cy="11.5" rx="2.5" ry="2"/><ellipse cx="11.5" cy="9.5" rx="2.5" ry="2"/>' },
    jazz: { label: 'Jazz', color: '#526c26', glyph: '<svg x="-1" y="-1" width="18" height="18" viewBox="0 0 24 24" fill="#fff" stroke="none"><path d="M4,2A1,1 0 0,0 3,3A1,1 0 0,0 4,4A3,3 0 0,1 7,7V8.66L7,15.5C7,19.1 9.9,22 13.5,22C17.1,22 20,19.1 20,15.5V13A1,1 0 0,0 21,12A1,1 0 0,0 20,11H14A1,1 0 0,0 13,12A1,1 0 0,0 14,13V15A1,1 0 0,1 13,16A1,1 0 0,1 12,15V11A1,1 0 0,0 13,10A1,1 0 0,0 12,9V8A1,1 0 0,0 13,7A1,1 0 0,0 12,6V5.5A3.5,3.5 0 0,0 8.5,2H4Z"/></svg>' },
    classical: { label: 'Classical', color: '#2264a4', glyph: '<svg x="-1" y="-1" width="18" height="18" viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.586 21.414a2 2 0 0 0 3.378-1.791L11.036 4.377a2 2 0 1 1 3.378 1.037C12.414 7.414 7 8 7 13a5 5 0 0 0 5 5a5 4 0 0 0 5-4a3 3 0 0 0-3-3a3 2 0 0 0-3 2"/></svg>' },
    gugak: { label: 'Gugak', description: 'Korean traditional music', color: '#a75111', glyph: '<ellipse cx="8" cy="7" rx="6.5" ry="2.5"/><path d="M1.5 7v4.5a6.5 2.5 0 0 0 13 0V7M8 9.5V14m-4-5 0 4m8-4v4M8 7l4-5m-7 5L2 2"/>' },
    play: { label: 'Play', color: '#98463d', glyph: '<path d="M2 2h12v5c0 4-3 6.5-6 8-3-1.5-6-4-6-8V2Z"/><path d="M5 6h.5m5 0h.5M5 9c1.7 2 4.3 2 6 0"/>' },
    musical: { label: 'Musical', color: '#426482', glyph: '<path d="M2 2h12v5c0 4-3 6.5-6 8-3-1.5-6-4-6-8V2Z"/><path d="M8 9V5l3 1"/><ellipse cx="6.5" cy="9.5" rx="1.5" ry="1"/>' },
    dance: { label: 'Dance', color: '#63417c', glyph: '<circle cx="9" cy="2.5" r="1.3"/><path d="m2 5 4 2 3-2 4 1M9 5 7.5 10l-5 4m5-4 5.5 3"/>' },
    'circus-magic': { label: 'Circus & magic', color: '#9b572a', glyph: '<path d="m2 14 8-8m-5 5 2 2M11 1v4m-2-2h4m1 5v4m-2-2h4M4 2v4M2 4h4"/>' },
    multidisciplinary: { label: 'Cross-genre', color: '#347065', glyph: '<circle cx="5" cy="5" r="2.5"/><path d="m11.5 2 2.5 5H9l2.5-5ZM5.5 9.5h5v5h-5z"/>' },
    exhibition: { label: 'Exhibition', color: '#85547c', glyph: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="m2 11 4-4 3 3 2-2 3 3"/><circle cx="10.5" cy="5.5" r=".6"/>' },
    festival: { label: 'Festival', color: '#76551b', glyph: '<path d="M1 3c4 3 10 3 14 0M3 4l1 5 3-4m2 0 3 4 1-5M4 12v2m8-2v2"/>' },
    mixed: { label: 'Multiple genres', color: '#525a65', glyph: '<path d="m1 5 7-4 7 4-7 4-7-4Zm0 5 7 4 7-4"/>' }
};

function eventMarkerType(event) {
    if (event.genre !== 'gigs' && event.genre !== 'mixed' && Object.hasOwn(eventMarkers, event.genre)) return event.genre;
    const sources = [event.source, ...(event.additionalSources || []).map(item => item.source)];
    if (sources.includes('ra')) return 'electronic';
    if (sources.includes('showdee')) return 'indie';
    return 'gigs';
}

function eventGenreTag(event) {
    const { label, description, color } = eventMarkers[eventMarkerType(event)];
    const tag = document.createElement('span');
    tag.className = 'event-genre-tag';
    tag.textContent = label;
    tag.style.setProperty('--genre-color', color);
    if (description) tag.title = description;
    return tag;
}

function eventMarkerSvg({ color, glyph }, width, height, count = '') {
    const badge = count ? `
        <circle cx="21" cy="7" r="6.4" fill="#20232a" stroke="#fff" stroke-width="1.2"/>
        <text x="21" y="7" dy=".34em" text-anchor="middle" fill="#fff"
            font-family="system-ui, sans-serif" font-size="${count.length > 2 ? 6.1 : count.length === 2 ? 7.3 : 8.8}" font-weight="700">${count}</text>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 28 36" aria-hidden="true">
        <path class="event-sheet-pin-outline" d="M14 35C12 34 1.5 21 1.5 14a12.5 12.5 0 0 1 25 0C26.5 21 16 34 14 35Z" fill="${color}" stroke="#fff" stroke-width="1.4"/>
        <g transform="translate(6 6)" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${glyph}</g>
        ${badge}
    </svg>`;
}

async function addEventMarkerImage(map, type, marker, count) {
    const image = new Image();
    image.src = 'data:image/svg+xml,' + encodeURIComponent(eventMarkerSvg(marker, 84, 108, count));
    await image.decode();
    if (!map.hasImage(type)) map.addImage(type, image, { pixelRatio: 3 });
}


const darkProtomapsURL = "https://api.protomaps.com/styles/v5/dark/en.json?key=015f1cfa3c5010ee";
const lightProtomapsURL = "https://api.protomaps.com/styles/v5/light/en.json?key=015f1cfa3c5010ee";
const LOGICAL_DAY_START_HOUR = 6;

const sunIconSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="5"></circle>
        <line x1="12" y1="1" x2="12" y2="3"></line>
        <line x1="12" y1="21" x2="12" y2="23"></line>
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
        <line x1="1" y1="12" x2="3" y2="12"></line>
        <line x1="21" y1="12" x2="23" y2="12"></line>
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
    </svg>
`;

const moonIconSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
    </svg>
`;

class ThemeToggleControl {
    constructor(onToggle) {
        this._isDark = false;
        this._map = null;
        this._container = null;
        this._button = null;
        this._onToggle = onToggle;
    }
    onAdd(map) {
        this._map = map;
        this._container = document.createElement('div');
        this._container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
        this._button = document.createElement('button');
        this._button.className = 'theme-toggle-button';
        this._button.setAttribute('title', 'Toggle Map Theme');
        this._updateButtonContent();
        this._button.onclick = () => this._toggleTheme();
        this._container.appendChild(this._button);
        return this._container;
    }
    onRemove() {
        if (this._container && this._container.parentNode) {
            this._container.parentNode.removeChild(this._container);
        }
        this._map = undefined;
    }
    _updateButtonContent() {
        if (!this._button) return;
        this._button.innerHTML = this._isDark ? sunIconSvg : moonIconSvg; // Sun for light, Moon for dark
    }
    _toggleTheme() {
        this._onToggle(!this._isDark);
    }
    setInitialTheme(isDark) {
        this._isDark = isDark;
        this._updateButtonContent();
        document.documentElement.style.colorScheme = this._isDark ? 'dark' : 'light';
    }
}

async function getData() {
    try {
        const response = await fetch('./testdata.json');
        const json = await response.json();
        return json;
    } catch (error) {
        console.error(error.message);
    }
}

function countryEmojiFlag(countryCode) {
  	let codePoints = countryCode.toUpperCase().split('').map(char => 127397 + char.charCodeAt());
	return String.fromCodePoint(...codePoints);
}

function safeHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
        const url = new URL(value, window.location.href);
        return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
    } catch {
        return null;
    }
}

const eventSourceLabels = {
    ra: 'Resident Advisor', showdee: '쇼디락스', kopis: 'KOPIS', undr: 'undr.live', 'culture-portal': 'Culture Portal'
};

function externalLink(label, href, className) {
    const link = document.createElement('a');
    link.textContent = label;
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (className) link.className = className;
    return link;
}

function bookingUrl(value) {
    const href = safeHttpUrl(value);
    if (!href) return;
    const host = new URL(href).hostname.replace(/^(?:www|m)\./, '');
    if (!/(?:^|\.)(?:kopis\.or\.kr|instagram\.com|facebook\.com|youtu\.be|youtube\.com)$/.test(host)) return href;
}

function bookingLabel(href) {
    const host = new URL(href).hostname;
    if (/(?:^|\.)naver\.com$/.test(host)) return 'Naver Booking';
    if (/(?:^|\.)ra\.co$/.test(host)) return 'Resident Advisor';
    if (/(?:^|\.)kakao\.com$/.test(host)) return 'Kakao Booking';
    if (/(?:^|\.)melon\.com$/.test(host)) return 'Melon Ticket';
    if (/(?:^|\.)(?:interpark\.com|yanolja\.com)$/.test(host)) return 'NOL Ticket';
    if (/(?:^|\.)yes24\.com$/.test(host)) return 'YES24';
    return host.replace(/^www\./, '');
}

function renderEventSources(container, event) {
    const festivalSource = event.genre === 'festival' && event.source === 'culture-portal' && /^\d+$/.test(event.cultureId)
        ? 'https://www.culture.go.kr/portal/cltInfo/oneCltInfo/oneCltInfoView.do?menuNo=200010&pblprfrSn=' + event.cultureId
        : null;
    const sources = [
        { source: event.source, url: festivalSource || event.eventUrl },
        ...(event.additionalSources || [])
    ];
    container.classList.add('event-link-list');
    for (const { source, url } of sources) {
        const label = eventSourceLabels[source] || source;
        const href = source === 'showdee' ? null : safeHttpUrl(url);
        container.append(href ? externalLink(label, href) : document.createTextNode(label));
    }
    const program = festivalSource && safeHttpUrl(event.eventUrl);
    if (program && program !== festivalSource) container.append(externalLink('Festival program', program));
}

function ticketPriceList(prices) {
    const list = document.createElement('ul');
    list.className = 'event-ticket-prices';
    list.setAttribute('aria-label', 'Ticket prices');
    for (const price of prices) {
        const item = document.createElement('li');
        const tier = price.match(/^(.+?)\s+(\d[\d,]*\s*원)$/u);
        if (tier) {
            const label = document.createElement('span');
            const amount = document.createElement('strong');
            label.textContent = tier[1];
            amount.textContent = tier[2];
            item.append(label, amount);
        } else {
            item.textContent = price;
        }
        list.append(item);
    }
    return list;
}

function renderEventBooking(container, event) {
    const urls = event.ticketUrls || (['kopis', 'culture-portal'].includes(event.source) ? [] : [event.eventUrl]);
    const links = [...new Set(urls.map(bookingUrl).filter(Boolean))];
    const price = event.entry?.trim();
    const info = event.source === 'showdee' && !bookingUrl(event.eventUrl) && safeHttpUrl(event.eventUrl);
    if (info && !links.length && !/\d\s*원|₩/.test(price || '')) {
        container.append(externalLink(price || 'Event info', info, 'event-ticket'));
        return;
    }
    if (!price && !links.length) {
        container.previousElementSibling.remove();
        container.remove();
        return;
    }
    if (price) {
        // Split after the currency so commas in amounts or ticket labels stay intact.
        const tiers = price.split(/(?<=\d\s*원)\s*[,;\n]\s*/u);
        const visibleCount = 3;
        container.append(ticketPriceList(tiers.slice(0, visibleCount)));
        if (tiers.length > visibleCount) {
            const more = document.createElement('details');
            more.className = 'event-prices';
            const summary = document.createElement('summary');
            summary.textContent = 'More ticket prices (' + (tiers.length - visibleCount) + ')';
            more.append(summary, ticketPriceList(tiers.slice(visibleCount)));
            container.append(more);
        }
    }
    const bookings = document.createElement('div');
    bookings.className = 'event-link-list';
    for (const href of links) {
        bookings.append(externalLink(bookingLabel(href), href, 'event-ticket'));
    }
    if (info) bookings.append(externalLink('Event info', info, 'event-ticket'));
    if (bookings.childElementCount) container.append(bookings);
}

let kopisPosters;
let kopisPosterPaths;

async function loadMapSnapshot(filename) {
    const response = await fetch('./' + filename + '?v=3', { cache: 'no-cache' });
    if (!response.ok) throw new Error('Unable to load ' + filename);
    return response.json();
}

function loadKopisPosters() {
    kopisPosters ||= loadMapSnapshot('kopis-posters.json')
        .then(paths => { kopisPosterPaths = paths; return paths; })
        .catch(() => {
            kopisPosters = undefined;
            return {};
        });
    return kopisPosters;
}

function kopisFlyerUrl(event, paths) {
    const path = paths?.[event.kopisId];
    if (typeof path === 'string' && path.startsWith('/upload/')) return 'https://www.kopis.or.kr' + path;
}

function flyerImage(alt, url) {
    const image = document.createElement('img');
    image.alt = alt;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.src = url;
    return image;
}

function venueMapLinks(props, coordinates) {
    let kakao = props.kakaoMaps;
    let naver = props.naverMaps;
    if (props.kopisFacilityId) {
        const label = props.name_ko || props.name;
        const [longitude, latitude] = coordinates || [];
        if (!kakao && label && Number.isFinite(latitude) && Number.isFinite(longitude)) {
            kakao = 'https://map.kakao.com/link/map/' + encodeURIComponent(label) + ',' + latitude + ',' + longitude;
        }
        const query = props.address_ko || label;
        if (!naver && query) naver = 'https://map.naver.com/p/search/' + encodeURIComponent(query);
    }
    return [
        ['KakaoMap', kakao, 'kakao-map'],
        ['NAVER Maps', naver, 'naver-map'],
        ['Google Maps', props.googleMaps, 'google-map']
    ];
}

function eventMatchesFilters(event, filters) {
    return filters.genres.has(eventMarkerType(event)) && (
        filters.sources.has(event.source) ||
        (event.additionalSources || []).some(({ source }) => filters.sources.has(source))
    );
}

function updateActiveVenues(geojson, scheduled, rowsByVenue, showInactive) {
    for (const feature of geojson.features) {
        const props = feature.properties;
        const rows = rowsByVenue.get(feature) || [];
        const types = new Set(rows.map(row => eventMarkerType(row.event)));
        props.active = rows.length > 0;
        props.marker = types.size > 1 ? 'mixed' : types.values().next().value || '';
        props.markerCount = rows.length < 2 ? '' : rows.length > 99 ? '99+' : String(rows.length);
        props.visible = props.active || (showInactive && !scheduled.has(feature));
    }
}

function eventDensityPoints(rowsByVenue) {
    const features = [];
    for (const [venue, events] of rowsByVenue) {
        const counts = new Map();
        for (const { event } of events) {
            const genre = eventMarkerType(event);
            counts.set(genre, (counts.get(genre) || 0) + 1);
        }
        for (const [genre, count] of counts) {
            features.push({ type: 'Feature', geometry: venue.geometry, properties: { genre, count } });
        }
    }
    return { type: 'FeatureCollection', features };
}

const clusterMaxZoom = 14;
const clusterGenres = Object.entries(eventMarkers).filter(([genre]) => genre !== 'mixed');

function eventClusterPoints(features, rowsByVenue) {
    return {
        type: 'FeatureCollection',
        features: features.flatMap((venue, pinIndex) => {
            const rows = rowsByVenue.get(venue);
            if (!rows?.length) return [];
            const counts = {};
            for (const { event } of rows) {
                const genre = eventMarkerType(event);
                counts[genre] = (counts[genre] || 0) + 1;
            }
            return [{
                type: 'Feature', geometry: venue.geometry,
                properties: { pinIndex, marker: venue.properties.marker, markerCount: venue.properties.markerCount, ...counts }
            }];
        })
    };
}

function eventClusterButton(properties) {
    const genres = clusterGenres.map(([genre, marker]) => ({ ...marker, count: properties[genre] || 0 }))
        .filter(({ count }) => count > 0).sort((a, b) => b.count - a.count);
    const total = genres.reduce((sum, { count }) => sum + count, 0);
    const segments = genres.slice(0, 4);
    const other = genres.slice(4).reduce((sum, { count }) => sum + count, 0);
    if (other) segments.push({ color: eventMarkers.mixed.color, count: other });
    let offset = 0;
    const stops = segments.map(({ color, count }) => {
        const start = offset;
        offset += 100 * count / total;
        const gap = Math.min(1, (offset - start) / 3);
        return `${color} ${start}% ${offset - gap}%, var(--app-surface) ${offset - gap}% ${offset}%`;
    });
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'event-genre-cluster';
    button.style.background = segments.length === 1 ? segments[0].color : `conic-gradient(${stops.join(', ')})`;
    button.style.setProperty('--cluster-size', Math.min(64, Math.round(38 + 5 * Math.log2(total))) + 'px');
    const breakdown = genres.map(({ label, count }) => `${label} ${count}`).join(', ');
    button.title = `${total} events · ${breakdown}`;
    button.setAttribute('aria-label', button.title + '. Zoom in');
    const count = document.createElement('span');
    count.textContent = total;
    button.append(count);
    return button;
}

function eventCountKind(event) {
    return event.genre === 'exhibition' || event.genre === 'festival' ? event.genre : 'performance';
}

function eventDateRange(event, today) {
    if (eventCountKind(event) !== 'performance') {
        const start = event.startDate > today ? event.startDate : today;
        const horizon = addCalendarDays(today, 365);
        const end = event.endDate < horizon ? event.endDate : horizon;
        return start <= end ? [start, end] : [];
    }
    const date = getLogicalEventDate(event);
    return date ? [date, date] : [];
}

function tallyDates(counts, start, end) {
    for (let date = start; date <= end; date = addCalendarDays(date, 1)) {
        counts[date] = (counts[date] || 0) + 1;
    }
}

function formatEventCount(count, kind) {
    return `${count} ${kind}${count === 1 ? '' : 's'}`;
}

function dateCountLabel(kinds) {
    const label = kinds.map(kind => kind + 's').join(' and ');
    return label[0].toUpperCase() + label.slice(1) + ' per day';
}

function describeDateCount(count, kinds) {
    return kinds.length === 1 ? formatEventCount(count, kinds[0]) : `${count} exhibitions and festivals combined`;
}

function areaEventLabel(event) {
    if (event.locationUnpinned) return 'Location not pinned';
    if (event.branchUnspecified) return 'Branch not specified';
    return 'Area event';
}

function summarizeVisibleEvents(geojson, eventFilters, areaEvents, today) {
    const counts = {};
    const artists = new Set();
    let venueCount = 0;
    let eventCount = 0;
    function tally(events) {
        let hasVisibleEvent = false;
        for (const event of events) {
            if (!eventMatchesFilters(event, eventFilters)) continue;
            const [start, end] = eventDateRange(event, today);
            if (!start) continue;
            tallyDates(counts, start, end);
            hasVisibleEvent = true;
            eventCount++;
            for (const artist of event.artists || []) artists.add(artist);
        }
        return hasVisibleEvent;
    }
    for (const feature of geojson.features) {
        if (tally(feature.properties.events || [])) venueCount++;
    }
    tally(areaEvents);
    return { counts, venueCount, eventCount, artistCount: artists.size };
}

function parseDateValueToYMD(value) {
    if (!value) return null;
    if (value instanceof Date) return formatDateToYMD(value);
    if (typeof value === "string") {
        const datePrefix = value.match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/);
        if (datePrefix) return datePrefix[1];
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return formatDateToYMD(parsed);
}

function getLogicalEventDate(event) {
    if (!event) return null;
    if (event.source === 'ra' || event.source === 'kopis') {
        const listingDate = parseDateValueToYMD(event.date);
        if (listingDate) return listingDate;
    }
    if (event.startTime) {
        const start = new Date(event.startTime);
        if (!Number.isNaN(start.getTime())) {
            return koreaGigDate(start.getTime());
        }
    }
    return parseDateValueToYMD(event.date);
}

/**
 * Format Date to YYYY-MM-DD string
 * @param {Date} date Date to format
 * @returns YYYY-MM-DD format string
 */
function formatDateToYMD(date) {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

const koreaDateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
function koreaGigDate(timestamp) {
    return koreaDateFormat.format(new Date(timestamp - LOGICAL_DAY_START_HOUR * 60 * 60 * 1000));
}

/**
 * Format Date to HH:MM:SS time string
 * @param {Date} date Date to format
 * @returns HH:MM:SS format string
 */
function formatTime(date) {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
}

function formatTimeText(start, end) {
    if (!start && !end) return "";
    let startTime = formatTime(new Date(start));
    if (end !== undefined) {
        startTime += ' - ' + formatTime(new Date(end));  
    }
    return startTime;
}

function venueName(props) {
    return [...new Set([props.name, props.name_ko].filter(Boolean))].join(' / ');
}

function venueDisplayName(props) {
    return (props.nameRomanized && props.name_ko) || props.name || props.name_ko || '';
}

function venueRoomName(stage, props) {
    if (!stage) return '';
    const nameKey = name => name?.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    const venueNames = [nameKey(props.name), nameKey(props.name_ko)];
    if (venueNames.includes(nameKey(stage))) return '';
    const floor = stage.match(/^(.*?)\s*[(（]\s*(B\s*\d+|\d+\s*F|(?:지하\s*)?\d+\s*층)\s*[)）]$/i);
    return floor && venueNames.includes(nameKey(floor[1])) ? floor[2] : stage;
}

function renderVenue(props, coordinates, stage) {
    const template = document.getElementById('venue-card-template');
    const venue = template.content.firstElementChild.cloneNode(true);
    const placeName = venue.querySelector('.place-name');
    placeName.textContent = venueDisplayName(props);
    if (props.name_ko && props.name_ko !== placeName.textContent) {
        const koreanName = document.createElement('span');
        koreanName.className = 'venue-local-name';
        koreanName.textContent = props.name_ko;
        placeName.append(koreanName);
    }
    const heading = document.createElement('div');
    heading.className = 'event-meta-row';
    placeName.replaceWith(heading);
    heading.append(document.getElementById('event-location-icon').content.cloneNode(true), placeName);
    const directions = venue.querySelector('.venue-actions');
    const contact = venue.querySelector('.venue-contact');
    venueMapLinks(props, coordinates).forEach(([label, value, className]) => {
        const href = safeHttpUrl(value);
        if (!href) return;
        const link = document.createElement('a');
        link.className = `place-link venue-map-link ${className}`;
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', 'Open in ' + label);
        link.title = label;
        const icon = document.createElement('img');
        icon.src = './map-icons/' + className + '.png';
        icon.alt = '';
        icon.width = icon.height = 20;
        link.append(icon);
        directions.append(link);
    });
    if (!directions.childElementCount) directions.remove();
    venue.querySelector('.road-address').textContent = props.address_ko || '';
    venue.querySelector('.venue-stage').textContent = venueRoomName(stage, props);
    const phone = venue.querySelector('.place-phone-link');
    if (/^\+?[\d\s().-]*\d[\d\s().-]*$/.test(props.phone || '')) {
        phone.href = 'tel:' + props.phone.replace(/[^\d+]/g, '');
        phone.setAttribute('aria-label', 'Call ' + props.phone);
        phone.title = props.phone;
    } else {
        phone.remove();
    }
    const kopisVenueUrl = /^FC\d+$/.test(props.kopisFacilityId)
        ? 'https://kopis.or.kr/mob/db/prfplcView.do?menuId=MNU_00021&mt10Id=' + props.kopisFacilityId
        : undefined;
    let website = safeHttpUrl(props.website);
    let instagram = safeHttpUrl(props.instagram);
    let facebook = safeHttpUrl(props.facebook);
    const websiteHost = website ? new URL(website).hostname : '';
    if (/(^|\.)instagram\.com$/.test(websiteHost) && (!instagram || instagram === website)) {
        instagram = website;
        website = null;
    }
    if (/(^|\.)facebook\.com$/.test(websiteHost) && (!facebook || facebook === website)) {
        facebook = website;
        website = null;
    }
    [
        ['.place-instagram-link', instagram],
        ['.place-facebook-link', facebook],
        ['.place-website-link', website],
        ['.place-kopis-link', safeHttpUrl(kopisVenueUrl)]
    ].forEach(([selector, href]) => {
        const link = venue.querySelector(selector);
        if (href) link.href = href;
        else link.remove();
    });
    if (!contact.childElementCount) contact.remove();
    return venue;
}

function artistDisplayName(artist) {
    if (!artist.name || !artist.name_en || artist.name === artist.name_en) return artist.name || artist.name_en;
    return `${artist.name} (${artist.name_en})`;
}

const eventCardDate = new Intl.DateTimeFormat('en', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Seoul'
});
const rangeDate = new Intl.DateTimeFormat('en', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Seoul'
});

function rangeDateLabel(event) {
    return rangeDate.formatRange(new Date(event.startDate + 'T00:00:00+09:00'),
        new Date(event.endDate + 'T00:00:00+09:00'));
}

function renderEvent(eventData, props, artists) {
    const eventTemplate = document.getElementById('popup-event-template');
    const eventEl = eventTemplate.content.cloneNode(true);
    renderEventSources(eventEl.querySelector('.event-source'), eventData);
    const stage = eventEl.querySelector('.event-stage');
    if (eventData.stage && eventData.stage !== props.name_ko) {
        stage.textContent = eventData.stage;
    } else {
        stage.previousElementSibling.remove();
        stage.remove();
    }
    if (eventData.title) {
        eventEl.querySelector('.event-title').textContent = eventData.title;
    } else {
        eventEl.querySelector('.event-title').previousElementSibling.remove();
        eventEl.querySelector('.event-title').remove();
    }
    const eventArtists = Array.isArray(eventData.artists) ? eventData.artists : [];
    if (eventArtists.length > 0) {
        const artistContainer = eventEl.querySelector('.event-artist');
        eventArtists.forEach((value, index) => {
            if (index > 0) artistContainer.append(', ');
            if (typeof value !== 'number' || !artists[value]) {
                artistContainer.append(document.createTextNode(String(value)));
                return;
            }

            const artist = artists[value];
            const nameElement = document.createElement('span');
            nameElement.className = 'artist-name';
            nameElement.textContent = artist.name || artist.name_en || '';
            if (artist.name && artist.name_en && artist.name !== artist.name_en) {
                const alias = document.createElement('span');
                alias.className = 'artist-alias';
                alias.textContent = ` (${artist.name_en})`;
                nameElement.append(alias);
            }
            if (typeof artist.country === 'string' && artist.country) {
                nameElement.append(' ', countryEmojiFlag(artist.country));
            }

            const href = safeHttpUrl(artist.instagram);
            if (href) {
                const link = document.createElement('a');
                link.href = href;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.append(nameElement);
                artistContainer.append(link);
            } else {
                artistContainer.append(nameElement);
            }
        });
    } else {
        eventEl.querySelector('.event-artist').previousElementSibling.remove();
        eventEl.querySelector('.event-artist').remove();
    }
    const date = eventEl.querySelector('.event-date');
    const eventDate = getLogicalEventDate(eventData);
    if (eventCountKind(eventData) !== 'performance') {
        date.textContent = rangeDateLabel(eventData);
    } else if (eventDate) {
        date.dateTime = eventDate;
        date.textContent = eventCardDate.format(new Date(eventDate + 'T00:00:00+09:00'));
    } else {
        date.textContent = eventData.date || '';
    }
    const time = eventEl.querySelector('.event-time');
    if (eventData.showingTimes?.length) {
        for (const [index, value] of eventData.showingTimes.entries()) {
            if (index) time.append(', ');
            const part = document.createElement('span');
            part.className = 'event-time-item';
            part.textContent = value;
            time.append(part);
        }
    } else {
        const endTime = eventData.endTime?.slice(0, 10) === eventData.startTime?.slice(0, 10)
            ? eventData.endTime : undefined;
        time.textContent = eventData.schedule || formatTimeText(eventData.startTime, endTime);
    }
    if (!time.textContent) {
        time.previousElementSibling.remove();
        time.remove();
    }
    renderEventBooking(eventEl.querySelector('.event-booking'), eventData);
    return eventEl;
}

function eventStartLabel(event) {
    const time = event.showingTimes?.find(value => /^\d{1,2}:\d{2}$/.test(value))
        || event.startTime?.match(/T(\d{2}:\d{2})/)?.[1]
        || event.schedule?.match(/\b\d{1,2}:\d{2}\b/)?.[0];
    return time?.padStart(5, '0') || '';
}

function gigSortTime(time) {
    if (!time) return '99:99';
    const hour = Number(time.slice(0, 2));
    return hour < LOGICAL_DAY_START_HOUR ? String(hour + 24) + time.slice(2) : time;
}

function compareEventRows(a, b) {
    return a.date.localeCompare(b.date) || gigSortTime(a.startTime).localeCompare(gigSortTime(b.startTime));
}

function eventPreview(event, props, artists, includeVenue = true, startTime = eventStartLabel(event)) {
    const lineup = (event.artists || []).map(value => typeof value === 'number' ? artists[value] || value : value);
    const names = lineup.map(artist => artist && typeof artist === 'object'
        ? artistDisplayName(artist) : String(artist ?? '')).filter(Boolean);
    const titleKey = searchKey(event.title);
    const englishNames = event.title ? [...new Set(lineup.map(artist => artist?.name_en)
        .filter(name => name && !titleKey.includes(searchKey(name))))].slice(0, 3).join(', ') : '';
    const venue = includeVenue ? props.name || props.name_ko : '';
    const stage = event.stage && event.stage !== props.name && event.stage !== props.name_ko ? event.stage : '';
    return {
        title: event.title || names.slice(0, 3).join(', ') || venueName(props),
        meta: [eventCountKind(event) === 'performance' ? startTime : rangeDateLabel(event), venue, stage, englishNames]
            .filter(Boolean).join(' · ')
    };
}

function addFlyerThumbnail(container, event, openFlyer) {
    function append(url) {
        if (!url) return;
        const image = flyerImage('', url);
        if (!openFlyer) {
            image.className = 'event-row-flyer';
            image.addEventListener('error', () => image.remove(), { once: true });
            container.append(image);
            return;
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'event-sheet-flyer';
        button.setAttribute('aria-label', 'View full-size flyer');
        button.addEventListener('click', () => openFlyer(event, url));
        image.addEventListener('error', () => { button.textContent = 'View flyer'; }, { once: true });
        button.append(image);
        container.append(button);
    }
    if (event?.source === 'culture-portal') append(safeHttpUrl(event.imgSrc));
    if (event?.source !== 'kopis' || !event.kopisId) return;
    if (kopisPosterPaths) append(kopisFlyerUrl(event, kopisPosterPaths));
    else loadKopisPosters().then(paths => { if (container.isConnected) append(kopisFlyerUrl(event, paths)); });
}

function eventTitleTranslation(event, displayedTitle, tagName) {
    const englishTitle = event.title_en?.trim();
    if (!englishTitle || englishTitle === displayedTitle.trim()) return;
    const translation = document.createElement(tagName);
    translation.className = 'event-title-translation';
    translation.lang = 'en';
    if (event.source === 'undr') {
        translation.title = 'English title from undr.live';
    } else {
        const label = document.createElement('span');
        label.className = 'event-title-translation-label';
        label.textContent = 'Machine translated';
        translation.append(label, ' ');
    }
    translation.append(englishTitle);
    return translation;
}

function renderEventDetail(feature, event, artists, openFlyer, showArea) {
    const props = feature.properties;
    if (!event) return renderVenue(props, feature.geometry?.coordinates);

    const card = renderEvent(event, props, artists).querySelector('.popup-event');
    card.classList.add('event-sheet-card');
    const header = document.createElement('div');
    header.className = 'event-sheet-card-header';
    const intro = document.createElement('div');
    intro.className = 'event-sheet-card-intro';
    const title = document.createElement('h2');
    const lineup = card.querySelector('.event-artist');
    if (event.title) title.textContent = event.title;
    else if (lineup) title.append(lineup);
    else title.textContent = venueName(props);
    intro.append(title);
    const translation = eventTitleTranslation(event, title.textContent, 'p');
    if (translation) intro.append(translation);
    if (event.title && lineup) {
        const credits = document.createElement('p');
        credits.className = 'event-sheet-lineup event-meta-row';
        credits.append(document.getElementById('event-lineup-icon').content.cloneNode(true), lineup);
        intro.append(credits);
    }
    const when = document.createElement('p');
    when.className = 'event-card-when event-meta-row';
    const time = card.querySelector('.event-time');
    const schedule = document.createElement('span');
    schedule.append(card.querySelector('.event-date'));
    if (time) schedule.append(' · ', time);
    schedule.append(' · ', eventGenreTag(event));
    when.append(document.getElementById('event-calendar-icon').content.cloneNode(true), schedule);
    intro.append(when);
    const venue = document.createElement('p');
    venue.className = (props.area ? 'event-area-location' : 'event-preview-venue') + ' event-meta-row';
    const location = document.createElement('span');
    location.textContent = props.area
        ? [event.regionLabel, props.name, event.genre === 'festival' || event.branchUnspecified ? areaEventLabel(event) : 'Venue not specified']
            .filter(Boolean).join(' · ')
        : venueDisplayName(props);
    if (location.textContent) {
        venue.append(document.getElementById('event-location-icon').content.cloneNode(true), location);
        intro.append(venue);
    }
    if (props.area && event.genre === 'festival') {
        const areaActions = document.createElement('div');
        areaActions.className = 'event-area-actions';
        if (feature.areaCenter) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'event-area-map-button';
            button.textContent = 'Show area on map';
            button.addEventListener('click', showArea);
            areaActions.append(button);
        } else if (props.name || event.regionLabel) {
            const query = [event.regionLabel, props.name].filter(Boolean).join(' ');
            areaActions.append(externalLink('Find on Kakao Map', 'https://map.kakao.com/?q=' + encodeURIComponent(query)));
        }
        if (areaActions.childElementCount) intro.append(areaActions);
    }
    header.append(intro);
    addFlyerThumbnail(header, event, openFlyer);

    const stage = card.querySelector('.event-stage')?.textContent;
    const sources = document.createElement('div');
    sources.className = 'event-sheet-card-sources';
    sources.append(card.querySelector('.event-source').previousElementSibling, card.querySelector('.event-source'));
    const booking = card.querySelector('.event-booking');
    card.replaceChildren(header);
    if (booking) {
        const tickets = document.createElement('section');
        tickets.className = 'event-card-tickets';
        tickets.setAttribute('aria-label', 'Tickets');
        tickets.append(booking);
        card.append(tickets);
    }
    card.append(sources);

    const content = document.createDocumentFragment();
    content.append(card);
    if (!props.area) content.append(renderVenue(props, feature.geometry?.coordinates, stage));
    return content;
}

function searchKey(value) {
    return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function eventSearchFields(event, props, artists) {
    const names = (event.artists || []).flatMap(value => {
        const artist = typeof value === 'number' ? artists[value] : null;
        return artist ? [artist.name, artist.name_en] : [value];
    });
    return [event.title, event.title_en, props.name, props.name_ko, event.stage, event.regionLabel, ...names].map(searchKey).filter(Boolean);
}

function addCalendarDays(date, days) {
    const day = new Date(date + 'T00:00:00Z');
    day.setUTCDate(day.getUTCDate() + days);
    return day.toISOString().slice(0, 10);
}

function calendarWeekStart(today, date) {
    const daysFromToday = (Date.parse(date) - Date.parse(today)) / 86400000;
    return addCalendarDays(today, Math.floor(daysFromToday / 7) * 7);
}

function setUpEventSheet(map, artists, features, areaEvents, today, maximumDate, selectDate, updateMarkers) {
    const mobile = window.matchMedia('(max-width: 768px)');
    const sheet = document.getElementById('event-sheet');
    const browse = document.getElementById('event-sheet-browse');
    const count = document.getElementById('event-sheet-count');
    const heading = document.getElementById('event-sheet-heading');
    const back = document.getElementById('event-sheet-back');
    const close = document.getElementById('event-sheet-close');
    const expand = document.getElementById('event-sheet-expand');
    const expandLabel = expand.querySelector('.event-sheet-expand-label');
    const list = document.getElementById('event-sheet-list');
    const detail = document.getElementById('event-sheet-detail');
    const filters = document.getElementById('event-browser-controls');
    const calendar = document.getElementById('event-calendar');
    const calendarHome = calendar.parentElement;
    const mapSummary = document.getElementById('event-info-summary');
    const mapSources = document.getElementById('event-info-header');
    const mapInfo = mapSummary.parentElement;
    const inlineCalendar = document.getElementById('event-inline-calendar');
    const calendarGrid = document.getElementById('event-inline-calendar-grid');
    const inlineToggle = document.getElementById('event-inline-calendar-toggle');
    const calendarHeader = document.getElementById('event-calendar-header');
    const calendarTitle = document.getElementById('event-calendar-title');
    const weekDays = document.getElementById('event-week-days');
    const weekCountLabel = document.getElementById('event-week-count-label');
    const weekPicker = document.getElementById('event-week-picker');
    const previousWeek = document.getElementById('event-week-prev');
    const nextWeek = document.getElementById('event-week-next');
    const browserToday = document.getElementById('event-browser-today');
    const mapDateToggle = document.getElementById('event-info-toggle');
    const mapDateLabel = document.getElementById('calendar-date-label');
    const search = document.getElementById('event-search');
    const clearSearch = document.getElementById('event-clear-search');
    const searchDates = document.getElementById('event-search-dates');
    const allDates = document.getElementById('event-search-all-dates');
    const timeFilter = document.getElementById('event-list-time');
    const resultsCount = document.getElementById('event-results-count');
    const listDate = document.getElementById('event-list-date');
    const areaStatus = document.getElementById('event-discover-status');
    const nearButton = document.getElementById('event-near-me');
    const nearbyActive = document.getElementById('event-nearby-active');
    const flyerViewer = document.getElementById('event-flyer-viewer');
    const flyerOriginal = document.getElementById('event-flyer-original');
    const flyerViewerImage = document.getElementById('event-flyer-viewer-image');
    const dateLabel = new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' });
    const weekdayLabel = new Intl.DateTimeFormat('en', { weekday: 'short' });
    // This is a neighborhood camera target and never enters the map's pin data.
    const areaCenters = { hongdae: [126.9245, 37.552] };
    const areaLocations = areaEvents.map(event => ({
        areaCenter: event.areaCenter || (Object.hasOwn(areaCenters, event.region) ? areaCenters[event.region] : undefined),
        areaZoom: event.genre === 'festival' ? (event.regionLabel?.includes(' ') ? 12 : 10) : 14,
        properties: { name: event.location, area: true, events: [event] }
    }));
    const indexedEvents = [...features, ...areaLocations].flatMap(feature => (feature.properties.events || []).map(event => {
        const [date, endDate] = eventDateRange(event, today);
        return { feature, event, date, endDate, startTime: eventStartLabel(event),
            searchFields: eventSearchFields(event, feature.properties, artists) };
    })).filter(row => row.date).sort(compareEventRows);
    let selectedDate;
    let eventFilters;
    const nearbyRadius = 1000;
    let nearbyLocation;
    const mapContainer = map.getContainer();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let selectedPin;
    let selectedVenue;
    let venueEvents = [];
    let visibleEvents = [];
    let matchingEvents = [];
    let countsByDate = {};
    let dateCountKinds = ['performance'];
    let rowsByVenue = new Map();
    let browseScroll = 0;
    let calendarScroll = 0;
    let venueScroll = 0;
    let listButton;

    const inlineCalendarOpen = () => sheet.dataset.calendarOpen === 'true';
    const shortDesktop = window.matchMedia('(min-width: 769px) and (max-height: 900px)');
    const usesInlineCalendar = () => mobile.matches || shortDesktop.matches;
    function setInlineCalendar(open) {
        if (open === inlineCalendarOpen()) return;
        if (open) {
            calendarScroll = list.scrollTop;
            calendarGrid.append(calendar);
            inlineCalendar.prepend(mapSummary);
            inlineCalendar.append(mapSources);
        } else {
            calendarHome.insertBefore(calendar, calendarHome.contains(sheet) ? sheet : null);
            mapInfo.append(mapSummary, mapSources);
        }
        sheet.dataset.calendarOpen = String(open);
        inlineCalendar.hidden = !open;
        calendarHeader.hidden = !open;
        inlineToggle.setAttribute('aria-expanded', String(open));
        mapDateToggle.setAttribute('aria-expanded', String(open));
        if (open) calendarTitle.focus({ preventScroll: true });
        else list.scrollTop = calendarScroll;
    }

    function updateDateControls() {
        const showWeek = usesInlineCalendar() && sheet.dataset.view === 'browse';
        const wasHidden = weekPicker.hidden;
        inlineToggle.hidden = !showWeek;
        browserToday.hidden = !mobile.matches || !showWeek || previousWeek.disabled;
        weekPicker.hidden = !showWeek;
        if (wasHidden && showWeek) revealSelectedWeekDay();
    }

    function show(view) {
        if (view !== 'browse') setInlineCalendar(false);
        sheet.dataset.view = view;
        const listing = view === 'browse' || view === 'venue';
        const showingEvent = view === 'peek' || view === 'detail';
        browse.hidden = view !== 'closed';
        nearbyActive.hidden = view !== 'closed' || !nearbyLocation;
        browse.setAttribute('aria-expanded', String(view === 'browse'));
        heading.hidden = !listing;
        back.hidden = !showingEvent && view !== 'venue';
        back.textContent = showingEvent && listButton?.venue ? '‹ Venue' : '‹ Events';
        close.hidden = view === 'closed' || !mobile.matches;
        expand.hidden = !mobile.matches || !showingEvent;
        expandLabel.textContent = view === 'detail' ? 'Less' : 'Full details';
        expand.setAttribute('aria-label', view === 'detail' ? 'Collapse event details' : 'Show event details');
        expand.setAttribute('aria-expanded', String(view === 'detail'));
        list.hidden = !listing;
        filters.hidden = view !== 'browse';
        updateDateControls();
        detail.hidden = !showingEvent;
    }

    function mapPanelInsets() {
        const mapBounds = mapContainer.getBoundingClientRect();
        if (mobile.matches) {
            const top = mapDateToggle.getBoundingClientRect().bottom - mapBounds.top;
            return { top: Math.max(0, top), bottom: sheet.offsetHeight, left: 0, right: 0 };
        }
        return { top: 0, bottom: 0, left: calendarHome.getBoundingClientRect().right - mapBounds.left, right: 0 };
    }

    function centerMapLocation(center, zoom) {
        if (!center) return;
        const { top, bottom, left, right } = mapPanelInsets();
        map.easeTo({
            center, zoom, offset: [(left - right) / 2, (top - bottom) / 2],
            duration: reducedMotion.matches ? 0 : 250
        });
    }

    function zoomToCluster(center, expansionZoom, venues) {
        if (venues.length > 1) {
            const bounds = new maplibregl.LngLatBounds();
            for (const venue of venues) bounds.extend(venue.geometry.coordinates);
            const padding = Object.fromEntries(Object.entries(mapPanelInsets()).map(([edge, inset]) => [edge, inset + 48]));
            const camera = map.cameraForBounds(bounds, { padding, maxZoom: 15, bearing: map.getBearing() });
            if (camera?.zoom >= expansionZoom && camera.zoom > map.getZoom()) {
                map.easeTo({ ...camera, duration: reducedMotion.matches ? 0 : 250 });
                return;
            }
        }
        centerMapLocation(center, expansionZoom);
    }

    function clearHighlight() {
        selectedPin?.remove();
        selectedPin = undefined;
    }

    function highlight(feature, event) {
        clearHighlight();
        if (!feature.geometry) {
            if (feature.areaCenter && event?.genre === 'festival' && event.regionLabel) {
                const label = document.createElement('div');
                label.className = 'event-map-area-label';
                label.textContent = event.regionLabel;
                selectedPin = new maplibregl.Marker({ element: label }).setLngLat(feature.areaCenter).addTo(map);
            }
            return centerMapLocation(feature.areaCenter, feature.areaZoom);
        }
        const marker = eventMarkers[event ? eventMarkerType(event) : feature.properties.marker];
        const element = document.createElement('div');
        if (marker) element.innerHTML = eventMarkerSvg(marker, 35, 45, feature.properties.markerCount);
        selectedPin = new maplibregl.Marker({ element, anchor: marker ? 'bottom' : 'center' });
        element.classList.add('event-sheet-selected-pin');
        element.classList.toggle('event-sheet-selected-pin-inactive', !marker);
        element.setAttribute('aria-hidden', 'true');
        selectedPin.setLngLat(feature.geometry.coordinates).addTo(map);
        centerMapLocation(feature.geometry.coordinates);
    }

    function openFlyer(event, url) {
        const image = flyerImage(event.title ? 'Flyer for ' + event.title : 'Event flyer', url);
        image.loading = 'eager';
        image.addEventListener('click', () => flyerViewer.close());
        image.addEventListener('error', () => {
            flyerViewerImage.textContent = 'Couldn’t load the flyer. Try opening the original.';
        }, { once: true });
        flyerOriginal.href = url;
        flyerViewerImage.replaceChildren(image);
        flyerViewer.showModal();
    }
    flyerViewer.addEventListener('close', () => flyerViewerImage.replaceChildren());

    function openEvent(feature, event) {
        selectedVenue = feature;
        detail.replaceChildren(renderEventDetail(feature, event, artists, openFlyer, () => highlight(feature, event)));
        show(mobile.matches ? 'peek' : 'detail');
        detail.scrollTop = 0;
        highlight(feature, event);
        (mobile.matches ? expand : back).focus({ preventScroll: true });
    }

    function matchShowingTimes(rows, start, end) {
        if (!start) return rows;
        return rows.flatMap(row => {
            const times = row.event.showingTimes?.length ? row.event.showingTimes : [row.startTime];
            const matching = times.filter(time => /^\d{1,2}:\d{2}$/.test(time))
                .map(time => time.padStart(5, '0'))
                .sort((a, b) => gigSortTime(a).localeCompare(gigSortTime(b)))
                .find(time => {
                    const sorted = gigSortTime(time);
                    return sorted >= start && sorted < end;
                });
            return matching ? [{ ...row, startTime: matching }] : [];
        });
    }

    function showList(venue, focus = true) {
        const searchingAllDates = !venue && !searchDates.hidden && allDates.checked;
        const rows = venue ? venueEvents : searchingAllDates ? matchingEvents : visibleEvents;
        const totals = { performance: 0, exhibition: 0, festival: 0 };
        for (const { event } of rows) totals[eventCountKind(event)]++;
        resultsCount.textContent = Object.entries(totals)
            .filter(([kind, count]) => count || (!rows.length && dateCountKinds.includes(kind)))
            .map(([kind, count]) => formatEventCount(count, kind)).join('\n');
        listDate.hidden = venue || searchingAllDates;
        listDate.textContent = listDate.hidden ? '' : dateLabel.format(new Date(selectedDate + 'T12:00:00'));
        heading.textContent = venue ? venueName(selectedVenue.properties) : 'Events';
        list.replaceChildren();
        function appendDate(date) {
            const day = document.createElement('h3');
            day.className = 'event-sheet-day';
            day.textContent = dateLabel.format(new Date(date + 'T12:00:00'));
            list.append(day);
        }
        if (!rows.length) {
            const empty = document.createElement('p');
            empty.textContent = 'No events with the current filters.';
            list.append(empty);
        }
        let focusedRow;
        let previousDate;
        for (const { feature, event, date, startTime } of rows) {
            if (searchingAllDates && previousDate !== date) {
                appendDate(date);
                previousDate = date;
            }
            const summary = eventPreview(event, feature.properties, artists, !venue, startTime);
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'event-sheet-row';
            const title = document.createElement('strong');
            title.textContent = summary.title;
            const meta = document.createElement('span');
            meta.className = 'event-sheet-meta';
            meta.append(eventGenreTag(event));
            if (summary.meta) meta.append(' · ', summary.meta);
            const info = document.createElement('span');
            info.className = 'event-sheet-row-info';
            info.append(title);
            const translation = eventTitleTranslation(event, summary.title, 'span');
            if (translation) info.append(translation);
            info.append(meta);
            button.append(info);
            if (feature.properties.area) {
                const areaLabel = document.createElement('span');
                areaLabel.className = 'event-area-label';
                areaLabel.textContent = [event.regionLabel, areaEventLabel(event)].filter(Boolean).join(' · ');
                meta.append(' ', areaLabel);
            }
            if (event === listButton?.event) focusedRow = button;
            button.addEventListener('click', () => {
                if (venue) venueScroll = list.scrollTop;
                else {
                    const scroll = list.scrollTop;
                    if (searchingAllDates && date !== selectedDate) selectDate(date, false);
                    browseScroll = scroll;
                }
                listButton = { venue, event };
                openEvent(feature, event);
            });
            list.append(button);
            addFlyerThumbnail(button, event);
        }
        show(venue ? 'venue' : 'browse');
        list.scrollTop = venue ? venueScroll : browseScroll;
        if (focus) (focusedRow || heading).focus({ preventScroll: true });
        listButton = undefined;
    }

    function reset() {
        const oldView = sheet.dataset.view;
        if (oldView === 'browse') browseScroll = inlineCalendarOpen() ? calendarScroll : list.scrollTop;
        selectedVenue = undefined;
        listButton = undefined;
        clearHighlight();
        detail.replaceChildren();
        show('closed');
    }

    function filterBrowserRows(rows, query) {
        return rows.filter(row => {
            if (!eventMatchesFilters(row.event, eventFilters)) return false;
            if (nearbyLocation && (!row.feature.geometry || nearbyLocation.distanceTo(
                maplibregl.LngLat.convert(row.feature.geometry.coordinates)) > nearbyRadius)) return false;
            return !query || row.searchFields.some(field => field.includes(query));
        });
    }

    function timeWindow() {
        return {
            'after-five': ['17:00', '30:00'],
            daytime: ['06:00', '18:00'],
            evening: ['18:00', '21:00'],
            late: ['21:00', '30:00']
        }[timeFilter.value] || [];
    }

    function revealSelectedWeekDay() {
        const day = weekDays.querySelector('[aria-pressed="true"]');
        if (!day || weekPicker.hidden) return;
        const stripBounds = weekDays.getBoundingClientRect();
        const dayBounds = day.getBoundingClientRect();
        weekDays.scrollLeft += Math.min(0, dayBounds.left - stripBounds.left)
            + Math.max(0, dayBounds.right - stripBounds.right);
    }

    function renderWeekDays() {
        const previousDate = weekDays.querySelector('[aria-pressed="true"]')?.dataset.date;
        const scrollLeft = weekDays.scrollLeft;
        weekDays.replaceChildren();
        const first = calendarWeekStart(today, selectedDate);
        const last = addCalendarDays(first, 6);
        previousWeek.disabled = first === today;
        nextWeek.disabled = last >= maximumDate;
        browserToday.hidden = !mobile.matches || sheet.dataset.view !== 'browse' || previousWeek.disabled;
        weekCountLabel.textContent = dateCountLabel(dateCountKinds);
        for (let offset = 0; offset < 7; offset++) {
            const date = addCalendarDays(first, offset);
            const day = new Date(date + 'T12:00:00');
            const count = countsByDate[date] || 0;
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.date = date;
            button.setAttribute('aria-pressed', String(date === selectedDate));
            const label = document.createElement('span');
            const isToday = date === today;
            label.className = 'event-week-day-label';
            const weekday = document.createElement('span');
            weekday.textContent = isToday ? 'Today' : weekdayLabel.format(day);
            const dayNumber = document.createElement('span');
            dayNumber.textContent = day.getDate();
            label.append(weekday, dayNumber);
            button.setAttribute('aria-label', (isToday ? 'Today, ' : '') + dateLabel.format(day) + ', '
                + describeDateCount(count, dateCountKinds));
            const total = document.createElement('span');
            total.textContent = count;
            button.append(label, total);
            button.addEventListener('click', () => {
                selectDate(date);
                weekDays.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
            });
            weekDays.append(button);
        }
        weekDays.scrollLeft = scrollLeft;
        if (selectedDate !== previousDate) revealSelectedWeekDay();
    }

    function refreshResults() {
        const query = searchKey(search.value);
        clearSearch.hidden = !search.value;
        searchDates.hidden = !query;
        if (!query) allDates.checked = true;
        matchingEvents = matchShowingTimes(filterBrowserRows(indexedEvents.filter(row => row.date >= today), query), ...timeWindow())
            .sort(compareEventRows);
        const ranges = ['exhibition', 'festival'].filter(genre => eventFilters.genres.has(genre));
        const rangesOnly = ranges.length && eventFilters.sources.has('culture-portal')
            && (eventFilters.genres.size === ranges.length || eventFilters.sources.size === 1);
        dateCountKinds = rangesOnly ? ranges : ['performance'];
        countsByDate = {};
        for (const { event, date, endDate } of matchingEvents) {
            if (dateCountKinds.includes(eventCountKind(event))) tallyDates(countsByDate, date, endDate);
        }
        renderWeekDays();
        const isOnSelectedDate = row => row.date <= selectedDate && selectedDate <= row.endDate;
        visibleEvents = matchingEvents.filter(isOnSelectedDate).sort((a, b) =>
            gigSortTime(a.startTime).localeCompare(gigSortTime(b.startTime)));
        const date = selectedDate === today ? 'Today' : dateLabel.format(new Date(selectedDate + 'T12:00:00'));
        mapDateLabel.textContent = date;
        mapDateToggle.setAttribute('aria-label', 'Choose event date. Currently ' + date);
        inlineToggle.setAttribute('aria-label', 'Open calendar. Selected date: ' + date);
        rowsByVenue = new Map();
        for (const row of visibleEvents) {
            if (!row.feature.geometry) continue;
            if (!rowsByVenue.has(row.feature)) rowsByVenue.set(row.feature, []);
            rowsByVenue.get(row.feature).push(row);
        }
        count.textContent = visibleEvents.length;
        const scheduled = indexedEvents.filter(row => row.feature.geometry && isOnSelectedDate(row));
        updateMarkers(new Set(scheduled.map(row => row.feature)), rowsByVenue);
    }

    function update(date, selectedFilters, limitSearch) {
        const view = sheet.dataset.view;
        if (view !== 'closed' && view !== 'browse') reset();
        browseScroll = 0;
        selectedDate = date;
        eventFilters = selectedFilters;
        if (limitSearch && !searchDates.hidden) allDates.checked = false;
        refreshResults();
        if (!mobile.matches || view !== 'closed') showList(false, false);
    }

    function selectVenue(feature) {
        if (sheet.dataset.view === 'browse') browseScroll = list.scrollTop;
        selectedVenue = feature;
        listButton = undefined;
        venueScroll = 0;
        venueEvents = rowsByVenue.get(feature) || [];
        if (venueEvents.length <= 1) {
            const row = venueEvents[0];
            openEvent(feature, row?.event);
        } else {
            showList(true);
            highlight(feature);
        }
    }

    function openBrowser() {
        if (sheet.dataset.view === 'browse') return;
        reset();
        showList(false);
    }
    browse.addEventListener('click', openBrowser);
    previousWeek.addEventListener('click', () => selectDate(addCalendarDays(calendarWeekStart(today, selectedDate), -7)));
    nextWeek.addEventListener('click', () => selectDate(addCalendarDays(calendarWeekStart(today, selectedDate), 7)));

    function refreshBrowser() {
        browseScroll = 0;
        refreshResults();
        if (sheet.dataset.view === 'browse') showList(false, false);
    }

    search.addEventListener('input', refreshBrowser);
    clearSearch.addEventListener('click', () => {
        search.value = '';
        refreshBrowser();
        search.focus({ preventScroll: true });
    });
    allDates.addEventListener('change', refreshBrowser);
    timeFilter.addEventListener('change', refreshBrowser);

    function showAreaStatus(message) {
        areaStatus.textContent = message;
        areaStatus.hidden = !message;
    }

    function setNearbyLocation(location, message) {
        nearbyLocation = location;
        nearButton.setAttribute('aria-pressed', String(Boolean(location)));
        nearbyActive.hidden = sheet.dataset.view !== 'closed' || !location;
        showAreaStatus(message);
        refreshBrowser();
    }

    nearbyActive.addEventListener('click', () => {
        setNearbyLocation(undefined, '');
        browse.focus({ preventScroll: true });
    });
    nearButton.addEventListener('click', () => {
        if (nearbyLocation) {
            setNearbyLocation(undefined, '');
            return;
        }
        if (!navigator.geolocation) {
            showAreaStatus('Location is unavailable.');
            return;
        }
        nearButton.disabled = true;
        showAreaStatus('Getting your location…');
        navigator.geolocation.getCurrentPosition(({ coords }) => {
            nearButton.disabled = false;
            const location = new maplibregl.LngLat(coords.longitude, coords.latitude);
            setNearbyLocation(location, 'Within 1 km of you');
            if (mobile.matches && sheet.dataset.view === 'browse' && !inlineCalendarOpen()) {
                reset();
                browse.focus({ preventScroll: true });
            }
            const latitudeOffset = nearbyRadius / 111320;
            const longitudeOffset = latitudeOffset / Math.max(Math.cos(location.lat * Math.PI / 180), 0.01);
            map.fitBounds([
                [location.lng - longitudeOffset, Math.max(-90, location.lat - latitudeOffset)],
                [location.lng + longitudeOffset, Math.min(90, location.lat + latitudeOffset)]
            ], {
                padding: { top: 70, right: 50, bottom: 78, left: mobile.matches ? 24 : calendarHome.offsetWidth + 30 },
                duration: reducedMotion.matches ? 0 : 400
            });
        }, () => {
            nearButton.disabled = false;
            showAreaStatus('Location is unavailable.');
        }, { timeout: 10000, maximumAge: 60000 });
    });
    back.addEventListener('click', () => {
        const venue = Boolean(listButton?.venue);
        if (!venue) clearHighlight();
        showList(venue);
    });
    function toggleDetails() {
        show(sheet.dataset.view === 'detail' ? 'peek' : 'detail');
        detail.scrollTop = 0;
        keepLocationInView(selectedVenue);
    }
    detail.addEventListener('click', event => {
        if (sheet.dataset.view !== 'peek' || event.target.closest('a, button, summary')) return;
        toggleDetails();
        expand.focus({ preventScroll: true });
    });
    expand.addEventListener('click', toggleDetails);
    close.addEventListener('click', () => {
        reset();
        browse.focus({ preventScroll: true });
    });
    sheet.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || (!inlineCalendarOpen() && close.hidden && back.hidden)) return;
        event.stopPropagation();
        if (inlineCalendarOpen()) {
            setInlineCalendar(false);
            inlineToggle.focus();
            return;
        }
        if (!mobile.matches) return back.click();
        close.click();
    });
    function placeSheet() {
        (mobile.matches ? mapContainer : calendarHome).append(sheet);
    }
    mobile.addEventListener('change', () => {
        reset();
        placeSheet();
    });
    shortDesktop.addEventListener('change', () => {
        if (!usesInlineCalendar()) setInlineCalendar(false);
        updateDateControls();
    });
    placeSheet();
    new ResizeObserver(() => {
        mapContainer.style.setProperty('--event-sheet-height', sheet.offsetHeight + 'px');
    }).observe(sheet);
    sheet.hidden = false;

    function dismiss(keepPreview = false) {
        if (keepPreview && sheet.dataset.view === 'peek') return;
        reset();
    }

    return {
        mobile, update, openBrowser, selectVenue, dismiss, zoomToCluster,
        inlineCalendarOpen, setInlineCalendar, calendarCounts: () => ({ counts: countsByDate, kinds: dateCountKinds })
    };
}

function setUpGenreFilters(options, updateFilters) {
    function preventSelection(event) {
        event.preventDefault();
    }

    function isOnlySelected(input) {
        return input.checked && options.every(option => option === input || !option.checked);
    }

    function toggleSolo(input) {
        const showAll = isOnlySelected(input);
        for (const option of options) option.checked = showAll || option === input;
        updateFilters();
    }

    for (const input of options) {
        const label = input.parentElement;
        label.style.setProperty('--genre-color', eventMarkers[input.value].color);
        input.title = 'Hold to show only this genre · Shift+Space also works';
        input.addEventListener('keydown', event => {
            if (!event.shiftKey || event.code !== 'Space') return;
            event.preventDefault();
            if (!event.repeat) toggleSolo(input);
        });
        input.addEventListener('change', () => {
            if (!options.some(option => option.checked)) {
                for (const option of options) option.checked = true;
            }
            updateFilters();
        });

        let press;
        let suppressClick = false;
        function clearPress() {
            clearTimeout(press?.timer);
            if (press?.type === 'touch') {
                document.body.classList.remove('event-genre-press');
                document.removeEventListener('selectstart', preventSelection, true);
            }
            press = undefined;
        }
        input.addEventListener('pointerdown', event => {
            clearPress();
            suppressClick = false;
            if (event.button !== 0 || !event.isPrimary) return;
            if (event.pointerType === 'touch') {
                document.body.classList.add('event-genre-press');
                document.addEventListener('selectstart', preventSelection, true);
            }
            press = {
                id: event.pointerId, type: event.pointerType, x: event.clientX, y: event.clientY,
                timer: setTimeout(() => {
                    suppressClick = true;
                    toggleSolo(input);
                }, 500)
            };
        });
        input.addEventListener('pointermove', event => {
            if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) {
                clearPress();
            }
        });
        for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
            input.addEventListener(type, event => {
                if (press?.id === event.pointerId) clearPress();
            });
        }
        input.addEventListener('contextmenu', event => {
            if (event.pointerType !== 'touch' && press?.type !== 'touch') return;
            event.preventDefault();
            event.stopPropagation();
        });
        input.addEventListener('click', event => {
            if (suppressClick && event.detail !== 0) {
                suppressClick = false;
                event.preventDefault();
            }
        });
    }
}

async function loadMap() {
    const [metadata, datajson, exhibitionData, festivalData] = await Promise.all([
        loadMapSnapshot('metadata.json'),
        loadMapSnapshot('data.json'),
        loadMapSnapshot('exhibitions.json').catch(() => ({ features: [] })),
        loadMapSnapshot('festivals.json').catch(() => ({ features: [] }))
    ]);
    const geojson = { ...datajson.geo };
    const pinKey = feature => JSON.stringify([feature.properties.name_ko, feature.geometry.coordinates]);
    const pins = new Map(geojson.features.map(feature => [pinKey(feature), feature]));
    for (const feature of [...exhibitionData.features, ...festivalData.features]) {
        const key = pinKey(feature);
        const pin = pins.get(key);
        if (pin) pin.properties.events.push(...feature.properties.events);
        else {
            geojson.features.push(feature);
            pins.set(key, feature);
        }
    }
    const areaEvents = [...(datajson.areaEvents || []), ...(festivalData.areaEvents || [])];
    const artists = datajson.artists;
    const todayDate = koreaGigDate(Date.now());
    const today = new Date(todayDate + 'T00:00:00');
    let selectedDate = todayDate;
    const filters = document.getElementById('map-filters');
    const sourceOptions = [...filters.querySelectorAll('input[name="event-source"]')];
    const genreOptions = [...document.querySelectorAll('#event-list-genres input')];
    const sourceStatus = document.getElementById('event-source-status');
    const inactiveOption = document.getElementById('show-inactive');
    const optionValues = inputs => new Set(inputs.map(input => input.value));
    const readFilters = () => ({
        sources: optionValues(sourceOptions.filter(input => input.checked)),
        genres: optionValues(genreOptions.filter(input => input.checked))
    });
    const allFilters = { sources: optionValues(sourceOptions), genres: optionValues(genreOptions) };
    const lastEventDate = [...Object.keys(summarizeVisibleEvents(geojson, allFilters, areaEvents, todayDate).counts), todayDate].sort().at(-1);
    const maximumDate = addCalendarDays(calendarWeekStart(todayDate, lastEventDate), 6);
    let eventFilters = readFilters();
    let calendarCounts = { counts: {}, kinds: ['performance'] };
    function updateSummary() {
        const summary = summarizeVisibleEvents(geojson, eventFilters, areaEvents, todayDate);
        sourceStatus.hidden = eventFilters.sources.size === sourceOptions.length;
        sourceStatus.textContent = sourceStatus.hidden ? '' : `${eventFilters.sources.size} of ${sourceOptions.length} sources`;
        document.getElementById('event-info-event-count').textContent = summary.eventCount;
        document.getElementById('event-info-artist-count').textContent = summary.artistCount;
        document.getElementById('event-info-venue-count').textContent = summary.venueCount;
        document.getElementById('event-info-date-count').textContent = Object.keys(summary.counts).length;
    }

    const updateDate = document.getElementById('event-info-last-update-date');
    updateDate.textContent = updateDate.dateTime = metadata.updateDate;
    updateSummary();

    let protocol = new pmtiles.Protocol();
    maplibregl.addProtocol("pmtiles", protocol.tile);

    const prefersDarkScheme = window.matchMedia("(prefers-color-scheme: dark)");
    let currentIsDark = prefersDarkScheme.matches;
    const mapContainer = document.getElementById('map');
    document.documentElement.style.colorScheme = currentIsDark ? 'dark' : 'light';
    mapContainer.classList.toggle('dark', currentIsDark);

    const map = new maplibregl.Map({
        style: prefersDarkScheme.matches ? darkProtomapsURL : lightProtomapsURL,
        center: [126.9762, 37.5136],
        maxBounds: [
            [124.61, 33.034],
            [131.025, 38.63]
        ],
        zoom: 12,
        container: 'map',
    });
    
    const legend = document.getElementById('event-map-legend');
    const densityOption = document.getElementById('show-event-density');
    const preview = new URLSearchParams(location.search);
    const densityExperiment = preview.has('heatmap') && !preview.has('clusters');
    const showClusters = !densityExperiment;
    document.getElementById('event-cluster-key').hidden = !showClusters;
    document.getElementById('event-density-option').hidden = !densityExperiment;
    densityOption.checked = densityExperiment;
    const markerKey = document.getElementById('event-marker-key');
    for (const marker of Object.values(eventMarkers)) {
        const item = document.createElement('li');
        item.innerHTML = eventMarkerSvg(marker, 16, 20);
        item.append(marker.description ? marker.label + ' (' + marker.description + ')' : marker.label);
        markerKey.append(item);
    }
    legend.addEventListener('keydown', event => {
        if (event.key === 'Escape' && legend.open) {
            legend.open = false;
            legend.querySelector('summary').focus();
        }
    });
    const clusterMarkers = new Map();
    let densityRows = new Map();
    function updateDensity() {
        map.getSource('event-density')?.setData(eventDensityPoints(densityRows));
    }
    const eventSheet = setUpEventSheet(map, artists, geojson.features, areaEvents, todayDate, maximumDate, selectDate, (scheduled, rowsByVenue) => {
        updateActiveVenues(geojson, scheduled, rowsByVenue, inactiveOption.checked);
        const places = map.getSource('places');
        if (places) {
            addVenueCountImages();
            places.setData(geojson);
        }
        if (densityExperiment) {
            densityRows = rowsByVenue;
            updateDensity();
        }
        if (showClusters) {
            densityRows = rowsByVenue;
            clearClusterMarkers();
            map.getSource('event-clusters')?.setData(eventClusterPoints(geojson.features, rowsByVenue));
        }
        if (!eventSheet.mobile.matches || eventSheet.inlineCalendarOpen()) redrawCalendar();
    });
    const calendarToggle = document.getElementById('event-info-toggle');
    const inlineToggle = document.getElementById('event-inline-calendar-toggle');
    function openCalendar() {
        eventSheet.openBrowser();
        eventSheet.setInlineCalendar(true);
        redrawCalendar();
    }
    inlineToggle.addEventListener('click', openCalendar);
    calendarToggle.addEventListener('click', openCalendar);
    function closeCalendar() {
        eventSheet.setInlineCalendar(false);
        inlineToggle.focus({ preventScroll: true });
    }
    document.getElementById('event-calendar-back').addEventListener('click', closeCalendar);
    eventSheet.mobile.addEventListener('change', () => {
        refreshDate();
        redrawCalendar();
    });

    function refreshDate(limitSearch = false) {
        eventSheet.update(selectedDate, eventFilters, limitSearch);
    }

    const calendar = document.getElementById('event-calendar');
    const calendarCountLabel = document.getElementById('event-calendar-count-label');
    const fp = flatpickr(calendar, {
        inline: true,
        appendTo: calendar,
        mode: 'single',
        defaultDate: today,
        enableTime: false,
        minDate: today,
        maxDate: maximumDate,
        disableMobile: false,
        onDayCreate: function (dObj, dStr, fp, dayElem) {
            if (dayElem.dateObj < today) return;
            const date = formatDateToYMD(dayElem.dateObj);
            const count = calendarCounts.counts[date] || 0;
            dayElem.setAttribute('aria-label', dayElem.getAttribute('aria-label') + ', ' + describeDateCount(count, calendarCounts.kinds));
            if (count > 0) {
                const badge = document.createElement("span")
                badge.className = "event-count"
                badge.textContent = count;
                badge.setAttribute('aria-hidden', 'true');
                dayElem.appendChild(badge)
            }
        },
        onChange(selectedDates) {
            if (selectedDates.length) selectDate(formatDateToYMD(selectedDates[0]));
        }
    });

    function redrawCalendar() {
        calendarCounts = eventSheet.calendarCounts();
        calendarCountLabel.textContent = dateCountLabel(calendarCounts.kinds);
        fp.redraw();
    }

    function selectDate(date, limitSearch = true) {
        if (!fp.selectedDates[0] || formatDateToYMD(fp.selectedDates[0]) !== date) fp.setDate(date, false);
        if (eventSheet.inlineCalendarOpen()) closeCalendar();
        selectedDate = date;
        refreshDate(limitSearch);
    }
    for (const button of document.querySelectorAll('[data-calendar-today]')) {
        button.addEventListener('click', () => {
            fp.jumpToDate(todayDate);
            selectDate(todayDate);
            if (button.id === 'event-browser-today') document.querySelector('#event-week-days [aria-pressed="true"]').focus();
        });
    }

    function updateFilters() {
        eventFilters = readFilters();
        updateSummary();
        refreshDate();
        redrawCalendar();
    }
    sourceOptions.forEach(input => input.addEventListener('change', updateFilters));
    setUpGenreFilters(genreOptions, updateFilters);
    inactiveOption.addEventListener('change', () => refreshDate());
    refreshDate();
    redrawCalendar();

    const sources = [
        { id: 'places', type: 'geojson', data: geojson }
    ];

    const layers = [
        {
            id: 'places-inactive',
            type: 'circle',
            source: 'places',
            filter: ['all', ['==', 'visible', true], ['==', 'active', false]],
            paint: {
                'circle-radius': 6,
                'circle-color': '#bbb',
                'circle-opacity': 1.0,
                'circle-stroke-width': 2,
                'circle-stroke-color': '#aaa',
            }
        },
        {
            id: 'places-active',
            type: 'symbol',
            source: 'places',
            filter: ['==', 'active', true],
            layout: {
                'icon-image': ['coalesce',
                    ['image', ['concat', ['get', 'marker'], '-', ['get', 'markerCount']]],
                    ['image', ['get', 'marker']]],
                'icon-size': 1,
                'icon-anchor': 'bottom',
                'icon-allow-overlap': true,
                'icon-ignore-placement': true,
                'icon-optional': true
            }
        }
    ];
    if (densityExperiment) {
        for (const [genre, marker] of Object.entries(eventMarkers)) {
            if (genre === 'mixed') continue;
            const rgb = marker.color.slice(1).match(/../g).map(channel => parseInt(channel, 16)).join(', ');
            layers.unshift({
                id: 'event-density-' + genre,
                type: 'heatmap',
                source: 'event-density',
                maxzoom: 15,
                filter: ['==', 'genre', genre],
                paint: {
                    'heatmap-weight': ['get', 'count'],
                    'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 6, 14, 12, 40, 15, 46],
                    'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.85, 13.5, 0.85, 15, 0],
                    'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'],
                        0, `rgba(${rgb}, 0)`, 0.12, `rgba(${rgb}, 0.12)`, 0.4, `rgba(${rgb}, 0.64)`, 1, marker.color]
                }
            });
        }
        densityOption.addEventListener('change', updateDensityVisibility);
    }
    if (showClusters) {
        const venueLayer = layers.find(layer => layer.id === 'places-active');
        const venueLayout = venueLayer.layout;
        venueLayer.layout = { ...venueLayout, visibility: 'none' };
        layers.push({
            ...venueLayer,
            id: 'event-cluster-venues', source: 'event-clusters', layout: venueLayout,
            filter: ['!', ['has', 'point_count']]
        }, {
            id: 'event-cluster-anchors', source: 'event-clusters', type: 'circle',
            filter: ['has', 'point_count'],
            paint: { 'circle-radius': 1, 'circle-opacity': 0 }
        });
        map.on('render', updateClusterMarkers);
        map.on('style.load', clearClusterMarkers);
    }

    function clearClusterMarkers() {
        for (const marker of clusterMarkers.values()) marker.remove();
        clusterMarkers.clear();
    }

    function updateClusterMarkers() {
        const source = map.getSource('event-clusters');
        if (!source || !map.getLayer('event-cluster-anchors') || !map.isSourceLoaded('event-clusters')) return;
        const visible = new Set();
        for (const { geometry, properties } of map.queryRenderedFeatures({ layers: ['event-cluster-anchors'] })) {
            const id = properties.cluster_id;
            if (visible.has(id)) continue;
            visible.add(id);
            if (clusterMarkers.has(id)) continue;
            const button = eventClusterButton(properties);
            button.addEventListener('click', async event => {
                event.stopPropagation();
                try {
                    const [zoom, venues] = await Promise.all([
                        source.getClusterExpansionZoom(id),
                        properties.point_count <= 6 ? source.getClusterLeaves(id, properties.point_count, 0).catch(() => []) : []
                    ]);
                    if (map.getSource('event-clusters') === source && clusterMarkers.get(id)?.getElement() === button) {
                        eventSheet.zoomToCluster(geometry.coordinates, zoom, venues);
                    }
                } catch {
                    // The active filter may have replaced the cluster while the request was pending.
                }
            });
            clusterMarkers.set(id, new maplibregl.Marker({ element: button }).setLngLat(geometry.coordinates).addTo(map));
        }
        for (const [id, marker] of clusterMarkers) {
            if (visible.has(id)) continue;
            marker.remove();
            clusterMarkers.delete(id);
        }
    }

    function updateDensityVisibility() {
        const enabled = densityOption.checked;
        for (const layer of layers.filter(layer => layer.source === 'event-density')) {
            if (map.getLayer(layer.id)) map.setLayoutProperty(layer.id, 'visibility', enabled ? 'visible' : 'none');
        }
        for (const id of ['places-active', 'places-inactive']) {
            if (map.getLayer(id)) map.setLayerZoomRange(id, enabled ? 12.5 : 0, 24);
        }
    }

    function addEventListeners() {
        const activeLayers = showClusters ? ['event-cluster-venues'] : ['places-active'];
        function dismissMapPanels(keepPreview = false) {
            if (eventSheet.mobile.matches) eventSheet.dismiss(keepPreview);
        }
        const onMapGesture = () => dismissMapPanels(true);
        map.on('dragstart', onMapGesture);
        map.on('movestart', event => {
            if (event.originalEvent) onMapGesture();
        });
        map.on('contextmenu', () => dismissMapPanels());
        map.getCanvasContainer().addEventListener('wheel', onMapGesture, { passive: true });
        mapContainer.addEventListener('click', event => {
            if (event.target.closest('.maplibregl-ctrl button, .maplibregl-ctrl summary, .maplibregl-ctrl a')) onMapGesture();
        }, { capture: true });
        map.on('click', (e) => {
            legend.open = false;
            const layers = [...activeLayers, 'places-inactive'].filter(id => map.getLayer(id));
            if (!layers.length) return dismissMapPanels();
            const exact = map.queryRenderedFeatures(e.point, { layers });
            let hit = exact[0];
            if (eventSheet.mobile.matches && !exact.some(feature => feature.layer.id !== 'places-inactive')) {
                const { x, y } = e.point;
                const nearby = map.queryRenderedFeatures([[x - 10, y - 9], [x + 10, y + 9]],
                    { layers: activeLayers.filter(id => map.getLayer(id)) });
                const distance = feature => {
                    const point = map.project(feature.geometry.coordinates);
                    return Math.hypot(x - point.x, y - point.y + 14);
                };
                hit = nearby.sort((a, b) => distance(a) - distance(b))[0] || hit;
            }
            const feature = geojson.features[hit?.layer.id === 'event-cluster-venues' ? hit.properties.pinIndex : hit?.id];
            if (!feature || !feature.properties.visible) return dismissMapPanels();
            eventSheet.selectVenue(feature);
        });       
    }
    
    function addVenueCountImages() {
        const variants = new Map();
        for (const { properties: { marker, markerCount } } of geojson.features) {
            if (markerCount) variants.set(marker + '-' + markerCount, [eventMarkers[marker], markerCount]);
        }
        for (const [id, [marker, count]] of variants) {
            if (!map.hasImage(id)) addEventMarkerImage(map, id, marker, count).catch(console.error);
        }
    }

    function addToMap() {
        for (const [type, marker] of Object.entries(eventMarkers)) {
            if (!map.hasImage(type)) addEventMarkerImage(map, type, marker).catch(console.error);
        }
        addVenueCountImages();
        sources.forEach(source => {
            if (!map.getSource(source.id)) {
                map.addSource(source.id, { type: source.type, data: source.data, generateId: true });
            }
        });
        if (densityExperiment && !map.getSource('event-density')) {
            map.addSource('event-density', { type: 'geojson', data: eventDensityPoints(densityRows) });
        }
        if (showClusters && !map.getSource('event-clusters')) {
            map.addSource('event-clusters', {
                type: 'geojson', data: eventClusterPoints(geojson.features, densityRows),
                cluster: true, clusterRadius: 58, clusterMaxZoom,
                clusterProperties: Object.fromEntries(clusterGenres.map(([genre]) =>
                    [genre, ['+', ['coalesce', ['get', genre], 0]]]))
            });
        }
        const firstLabel = map.getStyle().layers.find(layer => layer.type === 'symbol' && layer.source !== 'places')?.id;
        layers.forEach(layer => {
            if (!map.getLayer(layer.id)) {
                map.addLayer(layer, layer.source === 'event-density' ? firstLabel : undefined);
            }
        });
        if (densityExperiment) updateDensityVisibility();
    }

    const setTheme = (isDark) => {
        if (isDark !== currentIsDark) {
            map.setStyle(isDark ? darkProtomapsURL : lightProtomapsURL, { diff: false });
        }
        currentIsDark = isDark;
        mapContainer.classList.toggle('dark', isDark);
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
        themeToggleControl._isDark = isDark;
        themeToggleControl._updateButtonContent();
    }

    const themeToggleControl = new ThemeToggleControl(setTheme);
    prefersDarkScheme.addEventListener("change", (e) => { setTheme(e.matches) });
   
    map.on('load', () => {
        map.addControl(new maplibregl.NavigationControl());
        map.addControl(new maplibregl.FullscreenControl());
        map.addControl(new maplibregl.GeolocateControl({
            positionOptions: {
                enableHighAccuracy: true
            },
            trackUserLocation: true
        }));
        map.addControl(themeToggleControl);
        addToMap();
        addEventListeners();
        themeToggleControl.setInitialTheme(currentIsDark);
    });

    map.on('style.load', () => {
        addToMap();
    });

}

document.addEventListener('DOMContentLoaded', () => {
    loadMap();
})
