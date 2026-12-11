const fs = require('node:fs');
const path = require('node:path');
const { kopisVenueDetails } = require('./venue-details.js');

function normalized(value) {
    return (value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function nameKeys(...values) {
    return new Set(values.flatMap(value => {
        if (!value) return [];
        const leading = value.split(/\s*[\[(]/, 1)[0];
        return [normalized(value), normalized(leading)].filter(name => name.length >= 3);
    }));
}

const shortProvinceNames = {
    서울특별시: '서울', 서울시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주',
    대전광역시: '대전', 울산광역시: '울산', 세종특별자치시: '세종', 경기도: '경기', 강원특별자치도: '강원', 강원도: '강원',
    충청북도: '충북', 충청남도: '충남', 전북특별자치도: '전북', 전라북도: '전북', 전라남도: '전남',
    경상북도: '경북', 경상남도: '경남', 제주특별자치도: '제주'
};

function roadAddress(value) {
    const text = (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ')
        .replace(/^\S+/, province => shortProvinceNames[province] || province);
    return text.match(/^(.+?(?:대로|로|길)\s+\d+(?:-\d+)?)(?=\D|$)/)?.[1];
}

function distance(a, b) {
    if (![a.lat, a.lng, b.lat, b.lng].every(Number.isFinite)) return Infinity;
    return Math.hypot((a.lat - b.lat) * 111195,
        (a.lng - b.lng) * 111195 * Math.cos((a.lat + b.lat) * Math.PI / 360));
}

function mapIds(venue) {
    return [
        venue.kakaoMaps?.match(/place\.map\.kakao\.com\/(\d+)/)?.[1],
        venue.naverMaps?.match(/\/place\/(\d+)/)?.[1]
    ].map((id, source) => id && source + ':' + id).filter(Boolean);
}

function ids(value) {
    return Array.isArray(value) ? value : value ? [value] : [];
}

function union(...values) {
    return [...new Set(values.flatMap(ids).filter(Boolean))];
}

function addId(venue, field, value) {
    const all = union(venue[field], value);
    if (all.length) venue[field] = all.length === 1 ? all[0] : all;
}

function mergeDuplicate(target, duplicate) {
    for (const [key, value] of Object.entries(duplicate)) {
        if (target[key] == null || target[key] === '') target[key] = value;
    }
    target.alias = union(target.alias, duplicate.alias, duplicate.name_ko, duplicate.name)
        .filter(name => name !== target.name_ko && name !== target.name);
    addId(target, 'ra_id', duplicate.ra_id);
    addId(target, 'kopis_id', duplicate.kopis_id);
}

function choose(candidates) {
    if (candidates.length <= 1) return { venue: candidates[0], duplicates: [] };
    const [first, ...rest] = candidates;
    const commonIds = mapIds(first).filter(id => rest.every(candidate => mapIds(candidate).includes(id)));
    if (!commonIds.length) return { duplicates: [], ambiguous: true };
    return { venue: first, duplicates: rest };
}

function reconcileVenues(input, snapshot) {
    if (!snapshot.complete || !snapshot.activity || !snapshot.facilities) {
        throw new Error('A completed KOPIS facility and activity snapshot is required');
    }
    const venues = structuredClone(input);
    const removed = new Set();
    const conflicts = [];
    const skipped = [];
    const stats = { linked: 0, added: 0, mergedDuplicates: 0, preservedStagePins: 0 };
    const names = new Map();
    const roads = new Map();
    for (const venue of venues) {
        for (const key of nameKeys(venue.name_ko, venue.name, ...(venue.alias || []))) {
            if (!names.has(key)) names.set(key, new Set());
            names.get(key).add(venue);
        }
        const road = roadAddress(venue.address_ko);
        if (!road) continue;
        if (!roads.has(road)) roads.set(road, []);
        roads.get(road).push(venue);
    }
    function getCandidates(keys, point, road) {
        return [...new Set([...keys].flatMap(key => [...(names.get(key) || [])]))]
            .filter(venue => !removed.has(venue) &&
                ((road && road === roadAddress(venue.address_ko)) || distance(point, venue) <= 125));
    }
    const existingIds = new Map();
    const existingStageIds = new Map();
    function remember(venue) {
        for (const id of ids(venue.kopis_id)) existingIds.set(id, venue);
        for (const stage of venue.stages || []) {
            for (const id of ids(stage.kopis_id)) existingStageIds.set(id, { venue, stage });
        }
    }
    venues.forEach(remember);
    const incoming = Object.entries(snapshot.facilities).sort(([a], [b]) => a.localeCompare(b));
    for (const [id, facility] of incoming) {
        if (facility.error) {
            if (snapshot.activity[id]) skipped.push({ id, reason: 'facility detail failed' });
            continue;
        }
        const label = facility.fcltynm?.trim();
        const address = facility.adres?.trim();
        const point = { lat: Number(facility.la), lng: Number(facility.lo) };
        const road = roadAddress(address);
        const hallRows = (facility.halls || []).filter(hall => hall.mt13id && hall.prfplcnm?.trim());
        const facilityKeys = nameKeys(label);
        const baseName = hallRows.reduce((name, hall) => {
            const hallName = hall.prfplcnm.trim();
            return name?.endsWith(' ' + hallName) ? name.slice(0, -hallName.length).trim() : name;
        }, label);
        const facilityOptions = getCandidates(facilityKeys, point, road);
        // Permit a shortened name at the same road address when KOPIS includes former names.
        if (!facilityOptions.length && road) {
            const lead = normalized(label?.split(/\s*\((?:구[.\s]|이전)/)[0]);
            const words = new Set((label || '').split(/\s*\((?:구[.\s]|이전)/)[0].split(/\s+/).map(normalized));
            const roadOptions = (roads.get(road) || []).filter(venue => !removed.has(venue) &&
                [normalized(venue.name_ko), normalized(venue.name)].some(key =>
                    (key.length >= 3 && lead.endsWith(key)) || (key.length >= 2 && words.has(key))));
            facilityOptions.push(...roadOptions);
        }
        const stages = hallRows.map(row => {
            const name = row.prfplcnm.trim();
            const preferred = existingStageIds.get(row.mt13id);
            const combined = nameKeys(label + ' ' + name, baseName + ' ' + name);
            const keys = new Set([...combined, ...nameKeys(name)]);
            const options = hallRows.length > 1 ? getCandidates(keys, point, road) : [];
            if (hallRows.length > 1 && !options.length && /\d+\s*홀/.test(name) && road) {
                const street = road.replace(/\s+\d+(?:-\d+)?$/, '');
                for (const venue of [...new Set([...combined].flatMap(key => [...(names.get(key) || [])]))]) {
                    const venueStreet = roadAddress(venue.address_ko)?.replace(/\s+\d+(?:-\d+)?$/, '');
                    if (!removed.has(venue) && venueStreet === street && distance(point, venue) <= 650) options.push(venue);
                }
            }
            return { id: row.mt13id, name, preferred, options, seats: kopisVenueDetails(row).seats };
        });
        const claims = new Map();
        for (const stage of stages) {
            for (const venue of stage.options) claims.set(venue, (claims.get(venue) || 0) + 1);
        }
        for (const stage of stages) {
            stage.choice = choose(stage.options.filter(venue => claims.get(venue) === 1));
        }
        const stagedVenues = new Set(stages.flatMap(stage => stage.choice.venue ? [stage.choice.venue, ...stage.choice.duplicates] : []));
        const parent = choose(facilityOptions.filter(venue => !stagedVenues.has(venue)));
        const retained = existingIds.get(id) || stages.find(stage => stage.preferred)?.preferred.venue;
        let venue = retained || parent.venue;
        if (!venue && (parent.ambiguous || stages.some(stage => stage.choice.ambiguous))) {
            conflicts.push({ id, name: label, address, reason: 'multiple candidate venues' });
            continue;
        }
        const active = Boolean(snapshot.activity[id]);
        if (!venue && !stagedVenues.size && !active) continue;
        if (!venue) {
            const namesAtOtherLocations = [...facilityKeys].flatMap(key => [...(names.get(key) || [])])
                .filter(candidate => !removed.has(candidate));
            const exactLabelElsewhere = namesAtOtherLocations.some(candidate => normalized(candidate.name_ko) === normalized(label));
            if (!stagedVenues.size && exactLabelElsewhere && !(roads.get(road) || []).length) {
                conflicts.push({ id, name: label, address, reason: 'name matches a different location' });
                continue;
            }
            if (!label || /폐관|폐업/.test(label) || !address || point.lat < 33 || point.lat > 39.5 || point.lng < 124 || point.lng > 132 ||
                !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
                skipped.push({ id, name: label, reason: 'closed or missing usable address or coordinates' });
                continue;
            }
            venue = {
                name_ko: baseName,
                address_ko: address,
                ...point,
                kopis_imported: !stagedVenues.size
            };
            venues.push(venue);
            if (!stagedVenues.size) stats.added++;
            if (road) roads.set(road, [...(roads.get(road) || []), venue]);
            for (const key of nameKeys(label, baseName)) {
                if (!names.has(key)) names.set(key, new Set());
                names.get(key).add(venue);
            }
        } else if (!retained) {
            stats.linked++;
        }
        for (const duplicate of parent.venue === venue ? parent.duplicates : []) {
            mergeDuplicate(venue, duplicate);
            removed.add(duplicate);
            stats.mergedDuplicates++;
        }
        if (stagedVenues.size && !retained && !parent.venue) stats.linked++;
        addId(venue, 'kopis_id', id);
        for (const [field, value] of Object.entries(kopisVenueDetails(facility))) {
            if (!venue[field]) venue[field] = value;
        }
        venue.stages ||= [];
        for (const stage of stages) {
            if (stage.preferred && stage.preferred.venue !== venue) continue;
            const existing = stage.preferred?.stage ||
                venue.stages.find(entry => normalized(entry.name_ko) === normalized(stage.name));
            const target = existing || { name_ko: stage.name };
            addId(target, 'kopis_id', stage.id);
            if (stage.seats && !target.seats) target.seats = stage.seats;
            const legacy = stage.choice.venue;
            if (legacy && legacy !== venue && !removed.has(legacy) && !legacy.kopis_id && !legacy.stages?.length && !target.mapName) {
                const copy = { ...legacy };
                delete copy.kopis_id;
                delete copy.stages;
                mergeDuplicate(copy, target);
                for (const duplicate of stage.choice.duplicates) {
                    mergeDuplicate(copy, duplicate);
                    removed.add(duplicate);
                    stats.mergedDuplicates++;
                }
                Object.assign(target, copy, { mapName: legacy.name_ko || legacy.name, name_ko: stage.name });
                removed.add(legacy);
                stats.preservedStagePins++;
            }
            if (/\d+\s*홀/.test(stage.name)) target.alias = union(target.alias, label + ' ' + stage.name, baseName + ' ' + stage.name);
            if (!existing) venue.stages.push(target);
        }
        if (venue.stages.length === 0) delete venue.stages;
        remember(venue);
    }
    return { venues: venues.filter(venue => !removed.has(venue)), stats, conflicts, skipped };
}

if (require.main === module) {
    const [snapshotFile, destination, reportFile] = process.argv.slice(2);
    if (!snapshotFile || !destination) {
        throw new Error('Usage: node scripts/import-kopis-venues.js SNAPSHOT OUTPUT [REPORT]');
    }
    const registry = path.join(__dirname, 'venues.json');
    const { venues, ...report } = reconcileVenues(JSON.parse(fs.readFileSync(registry)), JSON.parse(fs.readFileSync(snapshotFile)));
    const temporary = destination + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(venues, null, 2) + '\n');
    fs.renameSync(temporary, destination);
    if (reportFile) fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report.stats));
    console.log(report.conflicts.length + ' ambiguous facilities; ' + report.skipped.length + ' skipped facilities');
}

module.exports = { reconcileVenues };
