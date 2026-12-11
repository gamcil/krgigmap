import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.19.0/dist/maplibre-gl.mjs';

/**
 * Create and add variants of the default Maplibre marker to use in symbol layers
 * taken from https://github.com/bogind/maplibre_addMarkerImage
 */
maplibregl.Map.prototype.addMarkerImage = function (id, options = {}, callback) {
    try {
        let marker = new maplibregl.Marker(options);
        let svgDoc;
        if (!options || !options.element) {
            svgDoc = marker._element.firstChild;// default marker
        } else {
            svgDoc = marker._element; // for SVG elements
        }
        let markerSVG = new XMLSerializer().serializeToString(svgDoc);
        let markerImg = new Image(svgDoc.width.baseVal.value * 3, svgDoc.height.baseVal.value * 3);
        markerImg.src = 'data:image/svg+xml;base64,' + window.btoa(markerSVG);
        markerImg.decode()
            .then(() => {
                if (!this.hasImage(id)) this.addImage(id, markerImg, { pixelRatio: 3 });
                if (callback) {
                    callback()
                }
            })
            .catch((encodingError) => {
                console.error("Image Encoding Error")
                console.error(encodingError)
            });

    } catch (error) {
        console.error(error)
    }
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

const eventSourceLabels = { ra: 'Resident Advisor', showdee: '쇼디락스', kopis: 'KOPIS' };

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

function compactPrice(price) {
    if (!price || price.length <= 28) return price;
    const amounts = [...price.matchAll(/(\d[\d,]*)\s*원/g)].map(match => Number(match[1].replaceAll(',', '')));
    if (!amounts.length) return '';
    const low = Math.min(...amounts);
    const high = Math.max(...amounts);
    return '₩' + low.toLocaleString() + (low === high ? '' : '–₩' + high.toLocaleString());
}

function renderEventSources(container, event) {
    const sources = [
        { source: event.source, url: event.eventUrl },
        ...(event.additionalSources || [])
    ];
    container.classList.add('event-link-list');
    for (const { source, url } of sources) {
        const label = eventSourceLabels[source] || source;
        const href = source === 'showdee' ? undefined : safeHttpUrl(url);
        container.append(href ? externalLink(label, href) : document.createTextNode(label));
        const info = source === 'showdee' && !bookingUrl(url) && safeHttpUrl(url);
        if (info) container.append(externalLink('Event info', info));
    }
}

function renderEventBooking(container, event) {
    const urls = event.ticketUrls || (event.source === 'kopis' ? [] : [event.eventUrl]);
    const links = [...new Set(urls.map(bookingUrl).filter(Boolean))];
    const price = event.entry?.trim();
    if (!price && !links.length) {
        container.previousElementSibling.remove();
        container.remove();
        return;
    }
    const bookings = document.createElement('div');
    bookings.className = 'event-link-list';
    if (price && price.length > 64) {
        const prices = document.createElement('details');
        prices.className = 'event-prices';
        const summary = document.createElement('summary');
        summary.textContent = compactPrice(price) || 'Prices';
        const details = document.createElement('div');
        details.textContent = price;
        prices.append(summary, details);
        container.append(prices);
    } else if (price && links.length !== 1) {
        const amount = document.createElement('div');
        amount.textContent = price;
        container.append(amount);
    }
    for (const href of links) {
        const label = bookingLabel(href);
        bookings.append(externalLink(links.length === 1 && price && price.length <= 64 ? price + ' · ' + label : label, href, 'event-ticket'));
    }
    if (links.length) container.append(bookings);
}

function showEventPager(container, events, renderEvent) {
    if (!events.length) {
        container.remove();
        return;
    }
    if (events.length === 1) {
        container.append(renderEvent(events[0]));
        return;
    }
    const nav = document.createElement('span');
    nav.className = 'event-pagination';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Events at this venue');
    const previous = document.createElement('button');
    const next = document.createElement('button');
    const status = document.createElement('span');
    const card = document.createElement('div');
    previous.type = next.type = 'button';
    previous.textContent = '‹';
    next.textContent = '›';
    previous.setAttribute('aria-label', 'Previous event');
    next.setAttribute('aria-label', 'Next event');
    status.setAttribute('aria-live', 'polite');
    let index = 0;
    function show() {
        const focused = document.activeElement;
        previous.disabled = index === 0;
        next.disabled = index === events.length - 1;
        status.textContent = (index + 1) + ' / ' + events.length;
        status.setAttribute('aria-label', 'Event ' + (index + 1) + ' of ' + events.length);

        const event = renderEvent(events[index]);
        const heading = event.querySelector('.event-title, .event-artist, .event-date');
        const content = document.createElement('span');
        content.append(...heading.childNodes);
        heading.classList.add('event-field-with-pagination');
        heading.append(content, nav);
        card.replaceChildren(event);
        if (focused === previous || focused === next) {
            (focused.disabled ? (focused === previous ? next : previous) : focused).focus();
        }
    }
    previous.addEventListener('click', () => { index--; show(); });
    next.addEventListener('click', () => { index++; show(); });
    nav.append(previous, status, next);
    container.append(card);
    show();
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

function flyerLink(event, url) {
    const link = externalLink('', url);
    link.setAttribute('aria-label', 'Open full-size flyer');
    const image = flyerImage(event.title ? 'Flyer for ' + event.title : 'Event flyer', url);
    image.addEventListener('error', () => { link.textContent = 'Open original flyer'; }, { once: true });
    link.append(image);
    return link;
}

async function addKopisFlyer(card, event) {
    const url = kopisFlyerUrl(event, await loadKopisPosters());
    if (!url) return;
    const flyer = document.createElement('details');
    flyer.className = 'event-flyer';
    const caption = document.createElement('summary');
    caption.textContent = 'Flyer';
    flyer.append(caption);
    flyer.addEventListener('toggle', () => {
        if (!flyer.open || flyer.querySelector('a')) return;
        flyer.append(flyerLink(event, url));
    });
    card.append(flyer);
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
        ['Kakao', kakao, 'kakao-map'],
        ['Naver', naver, 'naver-map'],
        ['Google', props.googleMaps, 'google-map']
    ];
}

function visibleEventSource(event, enabledSources) {
    if (enabledSources.has(event.source)) return event.source;
    return event.additionalSources?.find(source => enabledSources.has(source.source))?.source;
}

function updateActiveVenues(geojson, scheduled, rowsByVenue, showInactive) {
    for (const feature of geojson.features) {
        const props = feature.properties;
        const rows = rowsByVenue.get(feature) || [];
        const kopis = rows.some(row => row.sources[0] === 'kopis');
        props.active = rows.length > 0;
        props.source = kopis ? 'kopis' : rows[0]?.sources[0] || '';
        props.visible = props.active || (showInactive && !scheduled.has(feature));
    }
}

function summarizeVisibleEvents(geojson, enabledSources) {
    const counts = {};
    const artists = new Set();
    let venueCount = 0;
    let eventCount = 0;
    for (const feature of geojson.features) {
        let hasVisibleEvent = false;
        for (const event of feature.properties.events || []) {
            if (!visibleEventSource(event, enabledSources)) continue;
            const date = getLogicalEventDate(event);
            if (!date) continue;
            counts[date] = (counts[date] || 0) + 1;
            hasVisibleEvent = true;
            eventCount++;
            for (const artist of event.artists || []) artists.add(artist);
        }
        if (hasVisibleEvent) venueCount++;
    }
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

function renderVenue(props, coordinates) {
    const template = document.getElementById('popup-template');
    const popupEl = template.content.cloneNode(true);
    const placeName = popupEl.querySelector('.place-name');
    placeName.textContent = venueName(props);
    if (props.nameRomanized) placeName.title = 'English display label derived from the Korean name';
    const actions = popupEl.querySelector('.venue-actions');
    const mapLinks = document.createDocumentFragment();
    venueMapLinks(props, coordinates).forEach(([label, value, className]) => {
        const href = safeHttpUrl(value);
        if (!href) return;
        const link = document.createElement('a');
        link.className = `place-link ${className}`;
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = label;
        link.setAttribute('aria-label', 'Open in ' + label);
        mapLinks.append(link);
    });
    actions.prepend(mapLinks);
    popupEl.querySelector('.road-address').textContent = props.address_ko;
    const phone = popupEl.querySelector('.place-phone-link');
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
        const link = popupEl.querySelector(selector);
        if (href) link.href = href;
        else link.remove();
    });
    if (!actions.childElementCount) actions.remove();
    return popupEl;
}

function artistDisplayName(artist) {
    if (!artist.name || !artist.name_en || artist.name === artist.name_en) return artist.name || artist.name_en;
    return `${artist.name} (${artist.name_en})`;
}

function renderEvent(eventData, props, artists, includeFlyer = true) {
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
    eventEl.querySelector('.event-date').textContent = getLogicalEventDate(eventData) || eventData.date || '';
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
    if (includeFlyer && eventData.source === 'kopis' && eventData.kopisId) {
        addKopisFlyer(eventEl.querySelector('.popup-event'), eventData);
    }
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
    const entry = event.entry?.trim();
    const price = entry && /(?:무료|\d\s*원|₩)/.test(entry) ? compactPrice(entry) : '';
    const venue = includeVenue ? props.name || props.name_ko : '';
    const stage = event.stage && event.stage !== props.name && event.stage !== props.name_ko ? event.stage : '';
    return {
        title: event.title || names.slice(0, 3).join(', ') || venueName(props),
        meta: [startTime, venue, stage, price, englishNames].filter(Boolean).join(' · ')
    };
}

function addFlyerThumbnail(container, event, openFlyer) {
    if (event?.source !== 'kopis' || !event.kopisId) return;
    function append(paths) {
        const url = kopisFlyerUrl(event, paths);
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
    if (kopisPosterPaths) append(kopisPosterPaths);
    else loadKopisPosters().then(paths => { if (container.isConnected) append(paths); });
}

function renderEventSheetIntro(props, event, card, compact = false) {
    const intro = document.createElement('div');
    intro.className = 'event-sheet-card-intro';
    const title = document.createElement('h2');
    const when = document.createElement('p');
    const lineup = card?.querySelector('.event-artist');
    title.textContent = event?.title || '';
    if (!title.textContent) {
        if (lineup) title.append(lineup);
        else title.textContent = venueName(props);
    }
    intro.append(title);
    if (event) {
        const time = card.querySelector('.event-time');
        when.append(card.querySelector('.event-date'));
        if (time) when.append(' · ', time);
        if (compact) when.append(' · ', props.name || props.name_ko);
        intro.append(...[event.title && lineup, when, card.querySelector('.event-booking')].filter(Boolean));
    } else if (props.address_ko) {
        when.textContent = props.address_ko;
        intro.append(when);
    }
    return intro;
}

function renderMobileDetail(feature, event, artists, openFlyer) {
    const props = feature.properties;
    const content = renderVenue(props, feature.geometry.coordinates);
    const venue = content.querySelector('.popup-content');
    const events = content.querySelector('.popup-events');
    if (!event) {
        events.remove();
        return content;
    }
    const card = renderEvent(event, props, artists, false).querySelector('.popup-event');
    card.classList.add('event-sheet-card');
    const header = document.createElement('div');
    header.className = 'event-sheet-card-header';
    header.append(renderEventSheetIntro(props, event, card));
    addFlyerThumbnail(header, event, openFlyer);
    const stage = card.querySelector('.event-stage')?.textContent;
    if (stage && stage !== props.name) {
        const address = venue.querySelector('.road-address');
        address.textContent = [stage, address.textContent].filter(Boolean).join(' · ');
    }
    const sources = document.createElement('div');
    sources.className = 'event-sheet-card-sources';
    sources.append(card.querySelector('.event-source').previousElementSibling, card.querySelector('.event-source'));
    card.replaceChildren(header, sources);
    events.append(card);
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
    return [event.title, props.name, props.name_ko, event.stage, ...names].map(searchKey).filter(Boolean);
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

function setUpEventSheet(map, artists, markerImages, features, today, maximumDate, selectDate, updateMarkers) {
    const mobile = window.matchMedia('(max-width: 768px)');
    const sheet = document.getElementById('event-sheet');
    const browse = document.getElementById('event-sheet-browse');
    const count = document.getElementById('event-sheet-count');
    const heading = document.getElementById('event-sheet-heading');
    const back = document.getElementById('event-sheet-back');
    const close = document.getElementById('event-sheet-close');
    const expand = document.getElementById('event-sheet-expand');
    const list = document.getElementById('event-sheet-list');
    const preview = document.getElementById('event-sheet-preview');
    const detail = document.getElementById('event-sheet-detail');
    const filters = document.getElementById('event-browser-controls');
    const calendar = document.getElementById('event-calendar');
    const calendarHome = calendar.parentElement;
    const mapSummary = document.getElementById('event-info-summary');
    const mapSources = document.getElementById('event-info-header');
    const inlineCalendar = document.getElementById('event-inline-calendar');
    const calendarGrid = document.getElementById('event-inline-calendar-grid');
    const inlineToggle = document.getElementById('event-inline-calendar-toggle');
    const calendarHeader = document.getElementById('event-calendar-header');
    const calendarTitle = document.getElementById('event-calendar-title');
    const weekDays = document.getElementById('event-week-days');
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
    const indexedEvents = features.flatMap(feature => (feature.properties.events || []).map(event => ({
        feature, event, date: getLogicalEventDate(event), startTime: eventStartLabel(event),
        searchFields: eventSearchFields(event, feature.properties, artists),
        sources: [...new Set([event.source, ...(event.additionalSources || []).map(item => item.source)])]
    }))).filter(row => row.date).sort(compareEventRows);
    let selectedDate;
    let enabledSources;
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
    let rowsByVenue = new Map();
    let browseScroll = 0;
    let calendarScroll = 0;
    let venueScroll = 0;
    let listButton;
    let selectedEvent;

    const inlineCalendarOpen = () => sheet.dataset.calendarOpen === 'true';
    function setInlineCalendar(open) {
        if (open === inlineCalendarOpen()) return;
        if (open) {
            calendarScroll = list.scrollTop;
            calendarGrid.append(calendar);
            inlineCalendar.prepend(mapSummary);
            inlineCalendar.append(mapSources);
        } else {
            calendarHome.append(calendar);
            calendarHome.querySelector('h3').after(mapSummary, mapSources);
        }
        sheet.dataset.calendarOpen = String(open);
        inlineCalendar.hidden = !open;
        calendarHeader.hidden = !open;
        inlineToggle.setAttribute('aria-expanded', String(open));
        mapDateToggle.setAttribute('aria-expanded', String(open));
        if (open) calendarTitle.focus({ preventScroll: true });
        else list.scrollTop = calendarScroll;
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
        close.hidden = view === 'closed';
        expand.hidden = !showingEvent;
        expand.setAttribute('aria-label', view === 'detail' ? 'Collapse event details' : 'Show event details');
        expand.setAttribute('aria-expanded', String(view === 'detail'));
        list.hidden = !listing;
        filters.hidden = view !== 'browse';
        inlineToggle.hidden = view !== 'browse';
        browserToday.hidden = view !== 'browse' || previousWeek.disabled;
        weekPicker.hidden = view !== 'browse';
        preview.hidden = view !== 'peek';
        detail.hidden = view !== 'detail';
    }

    function keepPinInView(feature) {
        const height = mapContainer.clientHeight;
        const top = document.getElementById('event-info-toggle').getBoundingClientRect().bottom
            - mapContainer.getBoundingClientRect().top;
        const visibleBottom = height - sheet.offsetHeight;
        const targetY = Math.min(Math.max((top + visibleBottom) / 2, 50), visibleBottom - 12);
        map.easeTo({
            center: feature.geometry.coordinates,
            offset: [0, targetY - height / 2],
            duration: reducedMotion.matches ? 0 : 250
        });
    }

    function clearHighlight() {
        selectedPin?.remove();
        selectedPin = undefined;
    }

    function highlight(feature) {
        clearHighlight();
        const marker = markerImages[feature.properties.source];
        selectedPin = marker
            ? new maplibregl.Marker({ ...marker.options, scale: 1.25, anchor: 'bottom', offset: [0, 0] })
            : new maplibregl.Marker({ element: document.createElement('div') });
        const element = selectedPin.getElement();
        element.classList.add('event-sheet-selected-pin');
        element.classList.toggle('event-sheet-selected-pin-inactive', !marker);
        element.querySelector('svg path')?.classList.add('event-sheet-pin-outline');
        element.setAttribute('aria-hidden', 'true');
        selectedPin.setLngLat(feature.geometry.coordinates).addTo(map);
        keepPinInView(feature);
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
        selectedEvent = event;
        const props = feature.properties;
        const card = event && renderEvent(event, props, artists, false).querySelector('.popup-event');
        const intro = renderEventSheetIntro(props, event, card, true);
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'event-sheet-preview-open';
        open.setAttribute('aria-label', 'Expand event details');
        open.setAttribute('aria-controls', detail.id);
        open.addEventListener('click', () => {
            toggleDetails();
            expand.focus({ preventScroll: true });
        });
        intro.prepend(open);
        preview.replaceChildren(intro);
        addFlyerThumbnail(preview, event, openFlyer);
        detail.replaceChildren();
        show('peek');
        highlight(feature);
        expand.focus({ preventScroll: true });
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
        resultsCount.textContent = rows.length === 1 ? '1 event' : rows.length + ' events';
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
        for (const { feature, event, date, sources, startTime } of rows) {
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
            meta.textContent = summary.meta;
            const info = document.createElement('span');
            info.className = 'event-sheet-row-info';
            info.append(title, meta);
            button.append(info);
            const tags = document.createElement('span');
            tags.className = 'event-sheet-tags';
            for (const source of sources) {
                const tag = document.createElement('span');
                tag.className = 'event-sheet-tag filter-' + source;
                tag.textContent = source === 'ra' ? 'RA' : eventSourceLabels[source];
                tags.append(tag);
            }
            if (tags.childElementCount) meta.append(' ', tags);
            if (event === listButton?.event) focusedRow = button;
            button.addEventListener('click', () => {
                if (venue) venueScroll = list.scrollTop;
                else {
                    const scroll = list.scrollTop;
                    if (date !== selectedDate) selectDate(date, false);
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
        selectedEvent = undefined;
        listButton = undefined;
        clearHighlight();
        preview.replaceChildren();
        detail.replaceChildren();
        show('closed');
    }

    function filterBrowserRows(rows, query) {
        return rows.flatMap(row => {
            const sources = row.sources.filter(source => enabledSources.has(source));
            if (!sources.length || (nearbyLocation && nearbyLocation.distanceTo(
                maplibregl.LngLat.convert(row.feature.geometry.coordinates)) > nearbyRadius)) return [];
            if (query && !row.searchFields.some(field => field.includes(query))) return [];
            return [{ ...row, sources }];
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

    function renderWeekDays(counts) {
        weekDays.replaceChildren();
        const first = calendarWeekStart(today, selectedDate);
        const last = addCalendarDays(first, 6);
        previousWeek.disabled = first === today;
        nextWeek.disabled = last >= maximumDate;
        browserToday.hidden = sheet.dataset.view !== 'browse' || previousWeek.disabled;
        for (let offset = 0; offset < 7; offset++) {
            const date = addCalendarDays(first, offset);
            const day = new Date(date + 'T12:00:00');
            const count = counts[date] || 0;
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.date = date;
            button.setAttribute('aria-pressed', String(date === selectedDate));
            const label = document.createElement('span');
            const isToday = date === today;
            label.className = 'event-week-day-label';
            if (isToday) label.textContent = 'Today';
            else {
                const weekday = document.createElement('span');
                weekday.textContent = weekdayLabel.format(day);
                const dayNumber = document.createElement('span');
                dayNumber.textContent = day.getDate();
                label.append(weekday, dayNumber);
            }
            button.setAttribute('aria-label', (isToday ? 'Today, ' : '') + dateLabel.format(day) + ', '
                + count + (count === 1 ? ' event' : ' events'));
            const total = document.createElement('span');
            total.textContent = count;
            button.append(label, total);
            button.addEventListener('click', () => {
                selectDate(date);
                weekDays.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
            });
            weekDays.append(button);
        }
    }

    function refreshResults() {
        const query = searchKey(search.value);
        clearSearch.hidden = !search.value;
        searchDates.hidden = !query;
        if (!query) allDates.checked = true;
        matchingEvents = matchShowingTimes(filterBrowserRows(indexedEvents.filter(row => row.date >= today), query), ...timeWindow())
            .sort(compareEventRows);
        countsByDate = {};
        for (const { date } of matchingEvents) countsByDate[date] = (countsByDate[date] || 0) + 1;
        renderWeekDays(countsByDate);
        visibleEvents = matchingEvents.filter(row => row.date === selectedDate);
        const date = selectedDate === today ? 'Today' : dateLabel.format(new Date(selectedDate + 'T12:00:00'));
        mapDateLabel.textContent = date;
        mapDateToggle.setAttribute('aria-label', 'Choose event date. Currently ' + date);
        inlineToggle.setAttribute('aria-label', 'Open calendar. Selected date: ' + date);
        rowsByVenue = new Map();
        for (const row of visibleEvents) {
            if (!rowsByVenue.has(row.feature)) rowsByVenue.set(row.feature, []);
            rowsByVenue.get(row.feature).push(row);
        }
        count.textContent = visibleEvents.length;
        const scheduled = indexedEvents.filter(row => row.date === selectedDate);
        updateMarkers(new Set(scheduled.map(row => row.feature)), rowsByVenue);
    }

    function update(date, sources, limitSearch) {
        const view = sheet.dataset.view;
        if (view !== 'closed' && view !== 'browse') reset();
        browseScroll = 0;
        selectedDate = date;
        enabledSources = sources;
        if (limitSearch && !searchDates.hidden) allDates.checked = false;
        refreshResults();
        if (view !== 'closed' && mobile.matches) showList(false, false);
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
            if (sheet.dataset.view === 'browse' && !inlineCalendarOpen()) {
                reset();
                browse.focus({ preventScroll: true });
            }
            const latitudeOffset = nearbyRadius / 111320;
            const longitudeOffset = latitudeOffset / Math.max(Math.cos(location.lat * Math.PI / 180), 0.01);
            map.fitBounds([
                [location.lng - longitudeOffset, Math.max(-90, location.lat - latitudeOffset)],
                [location.lng + longitudeOffset, Math.min(90, location.lat + latitudeOffset)]
            ], {
                padding: { top: 70, right: 50, bottom: 78, left: 24 },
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
        const opening = sheet.dataset.view !== 'detail';
        if (opening && !detail.firstChild) detail.append(renderMobileDetail(selectedVenue, selectedEvent, artists, openFlyer));
        show(opening ? 'detail' : 'peek');
        keepPinInView(selectedVenue);
    }
    expand.addEventListener('click', toggleDetails);
    close.addEventListener('click', () => {
        reset();
        browse.focus({ preventScroll: true });
    });
    sheet.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || close.hidden) return;
        event.stopPropagation();
        if (inlineCalendarOpen()) {
            setInlineCalendar(false);
            inlineToggle.focus();
            return;
        }
        close.click();
    });
    mobile.addEventListener('change', () => reset());
    new ResizeObserver(() => {
        mapContainer.style.setProperty('--event-sheet-height', sheet.offsetHeight + 'px');
    }).observe(sheet);
    sheet.hidden = false;

    function dismiss(keepPreview = false) {
        if (keepPreview && sheet.dataset.view === 'peek') return;
        reset();
    }

    return {
        mobile, update, openBrowser, selectVenue, rowsAt: feature => rowsByVenue.get(feature) || [], dismiss,
        inlineCalendarOpen, setInlineCalendar, calendarCounts: () => countsByDate
    };
}

async function loadMap() {
    const [metadata, datajson] = await Promise.all([
        loadMapSnapshot('metadata.json'),
        loadMapSnapshot('data.json')
    ]);
    const geojson = { ...datajson.geo };
    const artists = datajson.artists;
    const todayDate = koreaGigDate(Date.now());
    const today = new Date(todayDate + 'T00:00:00');
    let selectedDate = todayDate;
    let openPopup;
    const filters = document.getElementById('map-filters');
    const sourceOptions = [...filters.querySelectorAll('input[name="event-source"]')];
    const sheetSourceOptions = [...document.querySelectorAll('#event-list-sources input')];
    const inactiveOption = filters.querySelector('#show-inactive');
    const checkedSources = () => new Set(sourceOptions.filter(input => input.checked).map(input => input.value));
    const allSources = new Set(sourceOptions.map(input => input.value));
    const lastEventDate = [...Object.keys(summarizeVisibleEvents(geojson, allSources).counts), todayDate].sort().at(-1);
    const maximumDate = addCalendarDays(calendarWeekStart(todayDate, lastEventDate), 6);
    let enabledSources = checkedSources();
    let calendarEventCounts = {};
    function updateSummary() {
        const summary = summarizeVisibleEvents(geojson, enabledSources);
        const dates = Object.keys(summary.counts).sort();
        document.getElementById('event-info-event-count').textContent = summary.eventCount;
        document.getElementById('event-info-artist-count').textContent = summary.artistCount;
        document.getElementById('event-info-venue-count').textContent = summary.venueCount;
        document.getElementById('event-info-date-count').textContent = dates.length;
        document.getElementById('event-info-date-range').hidden = !dates.length;
        document.getElementById('event-info-end-date').textContent = dates.at(-1) || '';
    }

    document.getElementById('event-info-last-update-date').textContent = metadata.updateDate;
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
    
    const markerImages = {
        showdee: { id: 'marker2', options: { scale: 1 } },
        ra: { id: 'marker3', options: { scale: 1, color: 'red' } },
        kopis: { id: 'marker-kopis', options: {
            scale: 1, color: getComputedStyle(document.documentElement).getPropertyValue('--kopis-color').trim() || '#168472'
        } }
    };
    const eventSheet = setUpEventSheet(map, artists, markerImages, geojson.features, todayDate, maximumDate, selectDate, (scheduled, rowsByVenue) => {
        updateActiveVenues(geojson, scheduled, rowsByVenue, inactiveOption.checked);
        map.getSource('places')?.setData(geojson);
        if (eventSheet.inlineCalendarOpen()) redrawCalendar();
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
        openPopup?.remove();
        eventSheet.update(selectedDate, enabledSources, limitSearch);
    }

    const calendar = document.getElementById('event-calendar');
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
            const count = calendarEventCounts[date];
            if (count > 0) {
                const badge = document.createElement("span")
                badge.className = "event-count"
                badge.textContent = count;
                dayElem.appendChild(badge)
            }
        },
        onChange(selectedDates) {
            if (selectedDates.length) selectDate(formatDateToYMD(selectedDates[0]));
        }
    });

    function redrawCalendar() {
        calendarEventCounts = eventSheet.calendarCounts();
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

    function updateSources() {
        enabledSources = checkedSources();
        for (const input of sheetSourceOptions) input.checked = enabledSources.has(input.value);
        updateSummary();
        refreshDate();
        redrawCalendar();
    }
    sourceOptions.forEach(input => input.addEventListener('change', updateSources));
    sheetSourceOptions.forEach(input => input.addEventListener('change', () => {
        sourceOptions.find(option => option.value === input.value).checked = input.checked;
        updateSources();
    }));
    inactiveOption.addEventListener('change', () => refreshDate());
    for (const input of sheetSourceOptions) input.checked = enabledSources.has(input.value);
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
            filter: ['all', ['==', 'active', true], ['==', 'source', 'showdee']],
            layout: {
                'icon-image': 'marker2',
                'icon-size': 1,
                'icon-anchor': 'bottom',
                'icon-allow-overlap': true,
                'icon-ignore-placement': true,
                'icon-optional': true
            },
        },
        {
            id: 'places-active-ra',
            type: 'symbol',
            source: 'places',
            filter: ['all', ['==', 'active', true], ['==', 'source', 'ra']],
            layout: {
                'icon-image': 'marker3',
                'icon-size': 1,
                'icon-anchor': 'bottom',
                'icon-allow-overlap': true,
                'icon-ignore-placement': true,
                'icon-optional': true
            }
        },
        {
            id: 'places-active-kopis',
            type: 'symbol',
            source: 'places',
            filter: ['all', ['==', 'active', true], ['==', 'source', 'kopis']],
            layout: {
                'icon-image': 'marker-kopis',
                'icon-size': 1,
                'icon-anchor': 'bottom',
                'icon-allow-overlap': true,
                'icon-ignore-placement': true,
                'icon-optional': true
            }
        }
    ];
    
    function addEventListeners() {
        const activeLayers = ['places-active', 'places-active-ra', 'places-active-kopis'];
        function dismissMapPanels(keepPreview = false) {
            if (eventSheet.mobile.matches) eventSheet.dismiss(keepPreview);
            else openPopup?.remove();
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
            const feature = geojson.features[hit?.id];
            if (!feature || !feature.properties.visible) return dismissMapPanels();
            const props = feature.properties;
            if (eventSheet.mobile.matches) {
                eventSheet.selectVenue(feature);
                return;
            }
            const selectedEvents = eventSheet.rowsAt(feature).map(row => row.event);
            const popupEl = renderVenue(props, feature.geometry.coordinates);
            showEventPager(popupEl.querySelector('.popup-events'), selectedEvents,
                event => renderEvent(event, props, artists));

            openPopup?.remove();
            openPopup = new maplibregl.Popup({ offset: 10, className: 'map-event-popup' })
                .setLngLat(e.lngLat)
                .setDOMContent(popupEl)
                .addTo(map);
        });       
    }
    
    function addToMap() {
        Object.values(markerImages).forEach(marker => {
            if (!map.hasImage(marker.id)) {
                map.addMarkerImage(marker.id, marker.options);
            }
        });
        sources.forEach(source => {
            if (!map.getSource(source.id)) {
                map.addSource(source.id, { type: source.type, data: source.data, generateId: true });
            }
        });
        layers.forEach(layer => {
            if (!map.getLayer(layer.id)) {
                map.addLayer(layer);
            }
        });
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
