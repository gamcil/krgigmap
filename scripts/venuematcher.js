const fs = require('fs');
const path = require('path');
const Fuse = require('fuse.js');
const hangul = require('es-hangul');
const { mergeEventDuplicates } = require('./eventduplicates.js');
const { venueDisplayName } = require('./venue-details.js');
const venueNameReviewPath = path.resolve(__dirname, 'venue-name-review.json');


const EN_TO_HANGUL = {
    A: '에이', B: '비', C: '씨', D: '디', E: '이',
    F: '에프', G: '지', H: '에이치', I: '아이', J: '제이',
    K: '케이', L: '엘', M: '엠', N: '엔', O: '오',
    P: '피', Q: '큐', R: '알', S: '에스', T: '티',
    U: '유', V: '브이', W: '더블유', X: '엑스', Y: '와이', Z: '지'
};

// Digits -> hangul (e.g. 001클럽 to 영영일클럽)
// Latin characters -> hangul (e.g. AP스튜디오 to 에이피스튜디오)
// Normalize, remove diacritics, whitespace, special characters
function normalize(text) {
    if (!text) return ''
    const changeAlphanumeric = (c) => {
        let C = c.toUpperCase()
        return (c >= '0' && c <= '9')
            ? hangul.numberToHangul(parseInt(c))
            : (EN_TO_HANGUL[C] ? EN_TO_HANGUL[C] : c);
    }
    return text.split('')
        .map(changeAlphanumeric)
        .join('')
        .replace(/[^가-힣a-zA-Z0-9\s]/g, '')
        .normalize("NFKD")  // decomposes hangul to jamo
        .toLowerCase()
        .replace(/([\u0041-\u007A])[\u0300-\u036f]+/g, '$1')  // latin diacritics
        .replace(/\s+/g, '')  // whitespace
        .normalize("NFC")   // recompose here for hangul.disassemble
}

function getVenueList() {
    return JSON.parse(fs.readFileSync(path.resolve(__dirname, 'venues.json')));
}

function buildFuseIndex(venues) {
    return new Fuse(
        venues.map((v, i) => ({
            id: i,
            key: `${i}_${v.name_ko}_${v.name}`,
            name_en: v.name?.toLowerCase().normalize().replace(/ /g, ''),
            name_en_norm: normalize(v.name),
            name: normalize(v.name_ko),
            address_en: v.address_ko?.toLowerCase().normalize().replace(/ /g, ''),
            address: normalize(v.address_ko),
            aliases: v.alias?.map(a => normalize(a)) || [],
            nameJamo: hangul.disassemble(normalize(v.name_ko)),
            addressJamo: hangul.disassemble(normalize(v.address_ko)),
            aliasesJamo: (v.alias || []).map(a => hangul.disassemble(normalize(a))),
        })), {
        keys: [
            { name: 'name', weight: 0.7 },
            { name: 'name_en', weight: 0.7 },
            { name: 'name_en_norm', weight: 0.5 },
            { name: 'address', weight: 0.3 },
            { name: 'address_en', weight: 0.2 },
            { name: 'aliases', weight: 0.1 },
            { name: 'nameJamo', weight: 0.2 },
            { name: 'addressJamo', weight: 0.03 },
            { name: 'aliasesJamo', weight: 0.02 }
        ],
        // tokenize: true,
        // matchAllTokens: true,
        threshold: 0.4,
        ignoreLocation: true,
        shouldSort: true,
        distance: 300
    });
}

function indexIds(targets, field) {
    const index = new Map();
    for (const target of targets) {
        const ids = target[field];
        for (const id of (Array.isArray(ids) ? ids : ids ? [ids] : [])) {
            const key = String(id);
            index.set(key, index.has(key) ? null : target);
        }
    }
    return index;
}

function buildTargets(venues) {
    const pins = [];
    const stages = [];
    const facilities = venues.map((venue, venueIndex) => {
        const kopisFacilityId = Array.isArray(venue.kopis_id) ? venue.kopis_id[0] : venue.kopis_id;
        const facility = { ...venue, kopisFacilityId, nameReviewId: kopisFacilityId, venueIndex, pinIndex: pins.length };
        pins.push(facility);
        const stagePins = new Map();
        for (const stage of venue.stages || []) {
            const stageName = stage.name_ko || stage.name;
            const isOwnPin = Number.isFinite(stage.lat) && Number.isFinite(stage.lng);
            const position = stage.lat + ',' + stage.lng;
            const existingPin = stagePins.get(position);
            const target = {
                ...stage,
                name_ko: stage.mapName || (venue.name_ko === stageName ? venue.name_ko : venue.name_ko + ' ' + stageName),
                alias: stage.alias || [],
                stageName,
                stageIndex: stages.length,
                nameReviewId: Array.isArray(stage.kopis_id) ? stage.kopis_id[0] : stage.kopis_id,
                kopis_imported: venue.kopis_imported,
                venueIndex,
                pinIndex: isOwnPin ? existingPin ?? pins.length : facility.pinIndex
            };
            stages.push(target);
            if (isOwnPin && existingPin === undefined) {
                stagePins.set(position, target.pinIndex);
                const pin = {
                    ...facility, ...target,
                    name: stage.name || stage.pinName || target.name_ko,
                    name_ko: stage.pinName || target.name_ko,
                    address_ko: stage.address_ko || venue.address_ko, seats: stage.seats
                };
                pins.push(pin);
            }
        }
        return facility;
    });
    return { pins, stages, facilities };
}

function isLikelyKoreanAddress(text = '') {
    return /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[시도]?\s?.*?[구군]\s?.+/.test(text);
}

function containsCityAreaName(text = '') {
    return text.match(/^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|이태원|홍대|삼각지|문래|성수|거제)[동]? /);
}

function readVenueNameReview() {
    return fs.existsSync(venueNameReviewPath) ? JSON.parse(fs.readFileSync(venueNameReviewPath, 'utf8')) : {};
}

function reviewVenueNames(venues, review, upcomingFeatures) {
    const { pins } = buildTargets(venues);
    const pinKey = (id, korean, lng, lat) => JSON.stringify([id, korean, lng, lat]);
    const upcoming = upcomingFeatures && new Set(upcomingFeatures.map(({ properties, geometry }) =>
        pinKey(properties.kopisFacilityId, properties.name_ko, ...geometry.coordinates)));
    const pinsById = indexIds(pins, 'nameReviewId');
    const venuesById = indexIds(venues.flatMap(venue => [venue, ...(venue.stages || [])]), 'kopis_id');
    const byId = new Map();
    let applied = 0;
    for (const [id, entry] of Object.entries(review)) {
        const english = entry.english?.trim();
        const instagram = entry.instagram?.trim();
        if (!english && !instagram) continue;
        const pin = pinsById.get(id);
        const target = venuesById.get(id);
        const nameConflict = english && target?.name && target.name !== target.name_ko && target.name !== english;
        const instagramConflict = instagram && target?.instagram && target.instagram !== instagram;
        const invalidInstagram = instagram && !/^https?:\/\/(?:www\.)?instagram\.com\/[\w.]+\/?(?:[?#][^\s]*)?$/i.test(instagram);
        if (!pin || !target || pin.name_ko !== entry.korean || nameConflict || instagramConflict || invalidInstagram) {
            byId.set(id, entry);
            continue;
        }
        if (english) pin.name = target.name = english;
        if (instagram) target.instagram = instagram;
        applied++;
    }
    for (const pin of pins) {
        if (!pin.nameReviewId || byId.has(pin.nameReviewId)) continue;
        if (upcoming && !upcoming.has(pinKey(pin.kopisFacilityId, pin.name_ko, pin.lng, pin.lat))) continue;
        const label = venueDisplayName(pin.name_ko, pin.name);
        if (!label.nameRomanized) continue;
        byId.set(pin.nameReviewId, {
            korean: pin.name_ko,
            address: pin.address_ko,
            suggested: label.name,
            english: ''
        });
    }
    const rows = Object.fromEntries([...byId].sort(([, a], [, b]) =>
        (a.address || '').localeCompare(b.address || '', 'ko') || a.korean.localeCompare(b.korean, 'ko')));
    return { rows, applied };
}

function convertVenuesToGeoJSON(venues) {
    const review = readVenueNameReview();
    return {
        type: "FeatureCollection",
        features: venues.map(venue => ({
            type: "Feature",
            geometry: {
                type: "Point",
                coordinates: [venue.lng, venue.lat]
            },
            properties: {
                name_ko: venue.name_ko,
                ...(venue.kopisFacilityId
                    ? venueDisplayName(venue.name_ko, review[venue.nameReviewId]?.english?.trim() || venue.name)
                    : { name: venue.name || venue.name_ko }),
                address_ko: venue.address_ko,
                address: venue.address,
                address_jibun: venue.address_jibun,
                website: venue.website,
                phone: venue.phone,
                seats: venue.seats,
                kopisFacilityId: venue.kopisFacilityId,
                instagram: venue.instagram,
                kakaoMaps: venue.kakaoMaps,
                googleMaps: venue.googleMaps,
                naverMaps: venue.naverMaps,
                ra_id: venue.ra_id,
                events: [] // ← you'll attach matched events here later
            }
        }))
    };
}

async function matchEventsToVenues(events) {
    const venues = getVenueList();
    const { pins, stages, facilities } = buildTargets(venues);
    const targets = [...facilities, ...stages.filter(stage => stage.alias.length || stage.ra_id || stage.mapName)];
    const fuzzyTargets = targets.filter(target => !target.kopis_imported);
    const fuseIndex = buildFuseIndex(fuzzyTargets);
    const exactNames = new Map();
    for (const target of targets) {
        for (const name of new Set([target.name_ko, target.name, ...(target.alias || [])].map(normalize).filter(Boolean))) {
            if (!exactNames.has(name)) exactNames.set(name, []);
            exactNames.get(name).push(target);
        }
    }
    const raVenues = indexIds([...facilities, ...stages], 'ra_id');
    const undrVenues = indexIds([...facilities, ...stages], 'undr_id');
    const undrHandles = indexIds(facilities, 'undr_handle');
    const showdeeOverrides = indexIds([...facilities, ...stages], 'showdee_event_ids');
    const kopisFacilities = indexIds(facilities, 'kopis_id');
    const kopisStages = indexIds(stages, 'kopis_id');
    const geojson = convertVenuesToGeoJSON(pins);

    const records = events.map(event => {
        function resolved(target) {
            return { event: { ...event }, venueIndex: target.venueIndex, pinIndex: target.pinIndex, stage: target.stageName, stageIndex: target.stageIndex };
        }
        function unresolved(unmatchedReason) {
            return { event: { ...event, unmatchedReason } };
        }
        if (event.source === 'kopis') {
            const stage = kopisStages.get(event.kopisStageId);
            const facility = kopisFacilities.get(event.kopisFacilityId);
            if (stage && (!facility || facility.venueIndex === stage.venueIndex)) return resolved(stage);
            if (!stage && facility) return resolved(facility);
            return unresolved('KOPIS venue ID is unmapped or ambiguous');
        }
        if (event.source === 'undr') {
            if (!event.undrVenueId && event.undrLocationId === 'main') {
                const match = undrHandles.get(event.undrVenueHandle || event.location);
                if (match) return resolved(match);
            }
            if (!event.undrVenueId || !event.undrLocationId) {
                return unresolved('undr.live venue or location ID is missing');
            }
            if (event.branchUnspecified) return { event: { ...event }, area: true };
            const match = undrVenues.get(event.undrVenueId + ':' + event.undrLocationId);
            if (!match) return unresolved('undr.live venue and location ID pair is unmapped or ambiguous');
            const record = resolved(match);
            delete record.event.venueAddress;
            delete record.event.venueCoordinates;
            return record;
        }
        if (event.ra_id) {
            const match = raVenues.get(String(event.ra_id));
            return match ? resolved(match) : unresolved('RA venue ID is unmapped or ambiguous');
        }
        const location = event.location || '';
        if (event.source === 'showdee') {
            const override = showdeeOverrides.get(String(event.showdeeId));
            if (override) return resolved(override);
            if (/(?:인근|일대)\s*$/.test(location)) {
                const startTime = /T00:00(?::00(?:\.\d+)?)?(?:[+-]|Z|$)/.test(event.startTime) ? undefined : event.startTime;
                return { event: { ...event, startTime }, area: true };
            }
            const regionPrefix = containsCityAreaName(location)?.[0] || '';
            const query = normalize(location.slice(regionPrefix.length).replace(/[Cc]lub/, '클럽'));
            const exact = exactNames.get(normalize(location)) || exactNames.get(query);
            if (exact?.length === 1) return resolved(exact[0]);
            if (exact?.length > 1) {
                const facility = exact.find(target => !target.stageName);
                if (facility && exact.every(target => target.venueIndex === facility.venueIndex)) return resolved(facility);
                return unresolved('ambiguous venue name');
            }

            let result = query ? fuseIndex.search(query, { limit: 1 }) : [];
            if (!result.length && query) result = fuseIndex.search(hangul.disassemble(query), { limit: 1 });
            if (result.length) {
                const match = fuzzyTargets[result[0].item.id];
                const candidateAddress = match.address_ko || facilities[match.venueIndex].address_ko;
                if (event.region === 'hongdae' && candidateAddress && !/마포구/.test(candidateAddress)) {
                    return unresolved('Showdee region conflicts with fuzzy match');
                }
                const hallNumber = location.match(/(\d+)\s*홀/);
                if (hallNumber) {
                    const candidateNames = [match.name_ko, match.name, ...(match.alias || [])];
                    const hallPattern = new RegExp('(?:^|\\D)' + hallNumber[1] + '\\s*홀');
                    if (!candidateNames.some(name => hallPattern.test(name || ''))) return unresolved('hall number differs');
                }
                return resolved(match);
            }
            return unresolved(isLikelyKoreanAddress(location) ? 'address' : 'unknown');
        }
        if (event.source === 'ra') {
            if (location.includes('TBA')) return unresolved('TBA');
            const [result] = fuseIndex.search(location.toLowerCase().normalize().replace(/ /g, ''), { limit: 1 });
            return result ? resolved(fuzzyTargets[result.item.id]) : unresolved('no match');
        }
        return unresolved('unknown event source');
    });
    const kept = mergeEventDuplicates(records);
    const unmatched = [];
    const areaEvents = [];
    for (const { event, pinIndex, stage, area } of kept) {
        if (area) {
            areaEvents.push(event);
        } else if (pinIndex === undefined) {
            unmatched.push(event);
        } else {
            geojson.features[pinIndex].properties.events.push(stage ? { ...event, stage } : event);
        }
    }
    return { geojson, areaEvents, unmatched, duplicateCount: records.length - kept.length };
}

module.exports = { matchEventsToVenues, reviewVenueNames };
