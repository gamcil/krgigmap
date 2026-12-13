const fs = require('node:fs/promises');
const { requestKopis, listPerformances } = require('./kopis.js');
const venues = require('./venues.json');

const pause = () => new Promise(resolve => setTimeout(resolve, 560));
const normalized = value => (value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

async function fetchFacility(id, key) {
    const [facility] = await requestKopis('prfplc/' + id, key);
    if (facility?.mt10id !== id) throw new Error('Missing KOPIS facility detail for ' + id);
    const halls = Object.values(facility.mt13s || {}).flat().filter(hall => hall?.mt13id);
    const { mt10id, fcltynm, adres, la, lo, relateurl, telno, seatscale } = facility;
    return { mt10id, fcltynm, adres, la, lo, relateurl, telno, seatscale, halls };
}

async function saveSnapshot(destination, snapshot) {
    await fs.writeFile(destination + '.tmp', JSON.stringify(snapshot));
    await fs.rename(destination + '.tmp', destination);
}

async function collectUnmatched(report, destination, cache) {
    const events = JSON.parse(await fs.readFile(report));
    const activity = Object.fromEntries(events.filter(event => event.source === 'kopis' && /^FC\d+$/.test(event.kopisFacilityId))
        .map(event => [event.kopisFacilityId, event.kopisId]));
    const cachedFacilities = cache ? JSON.parse(await fs.readFile(cache)).facilities : {};
    const facilities = {};
    const key = process.env.KOPIS_SERVICE_KEY?.trim();
    for (const id of Object.keys(activity)) {
        const cached = cachedFacilities[id];
        if (cached?.mt10id === id && Array.isArray(cached.halls)) {
            facilities[id] = cached;
            continue;
        }
        if (!key) throw new Error('KOPIS_SERVICE_KEY is required for uncached venue ' + id);
        facilities[id] = await fetchFacility(id, key);
        await pause();
    }
    await saveSnapshot(destination, { activity, facilities, complete: true });
    console.log(Object.keys(facilities).length + ' unmatched KOPIS facilities collected');
}

async function collect(start, end, destination) {
    const key = process.env.KOPIS_SERVICE_KEY?.trim();
    if (!key) throw new Error('KOPIS_SERVICE_KEY is required');
    let snapshot;
    try {
        snapshot = JSON.parse(await fs.readFile(destination));
        if (snapshot.start !== start || snapshot.end !== end) throw new Error('The snapshot covers a different date range');
        if (snapshot.complete) return;
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        snapshot = { start, end, facilities: {} };
    }
    const save = () => saveSnapshot(destination, snapshot);

    if (!snapshot.catalog) {
        const catalog = {};
        for (let page = 1; page <= 999; page++) {
            const rows = await requestKopis('prfplc', key, { cpage: page, rows: 100 });
            if (rows.some(row => !row.mt10id) || (rows.length && rows.every(row => catalog[row.mt10id]))) {
                throw new Error('Invalid or repeated KOPIS facility page ' + page);
            }
            for (const { mt10id, fcltynm, sidonm } of rows) catalog[mt10id] = { fcltynm, sidonm, mt10id };
            if (rows.length < 100) break;
            if (page === 999) throw new Error('KOPIS facility pagination limit reached');
            await pause();
        }
        snapshot.catalog = catalog;
        await save();
    }

    if (!snapshot.activity) {
        snapshot.listings ||= await listPerformances(start, end, key);
        await save();
        const byName = new Map();
        for (const facility of Object.values(snapshot.catalog)) {
            const name = normalized(facility.fcltynm);
            if (!byName.has(name)) byName.set(name, []);
            byName.get(name).push(facility);
        }
        const activity = {};
        const ambiguous = [];
        for (const event of snapshot.listings) {
            if (/취소/.test(event.prfstate || '')) continue;
            if (event.prfpdfrom?.replaceAll('.', '-') > end || event.prfpdto?.replaceAll('.', '-') < start) continue;
            let candidates = byName.get(normalized(event.fcltynm)) || [];
            if (candidates.length > 1 && event.area) {
                const area = normalized(event.area);
                candidates = candidates.filter(facility => {
                    const region = normalized(facility.sidonm);
                    return region && (area.startsWith(region) || region.startsWith(area));
                });
            }
            if (candidates.length === 1) {
                activity[candidates[0].mt10id] = event.mt20id;
            } else {
                ambiguous.push(event);
            }
        }
        for (let index = 0; index < ambiguous.length; index += 4) {
            await Promise.all(ambiguous.slice(index, index + 4).map(async event => {
                const [detail] = await requestKopis('pblprfr/' + event.mt20id, key);
                if (detail?.mt20id !== event.mt20id || !/^FC\d+$/.test(detail.mt10id)) {
                    throw new Error('Missing KOPIS facility for ' + event.mt20id);
                }
                activity[detail.mt10id] = event.mt20id;
            }));
            await pause();
        }
        snapshot.activity = activity;
        await save();
    }

    const names = new Set(venues.flatMap(venue => [venue.name, venue.name_ko, ...(venue.alias || [])])
        .map(normalized).filter(name => name.length >= 3));
    const registered = venues.flatMap(venue => venue.kopis_id || []);
    const relevant = new Set([...Object.keys(snapshot.activity), ...registered,
        ...Object.values(snapshot.catalog).filter(f => names.has(normalized(f.fcltynm))).map(f => f.mt10id)]);
    const pending = [...relevant].filter(id => !snapshot.facilities[id]);
    for (let index = 0; index < pending.length; index += 4) {
        await Promise.all(pending.slice(index, index + 4).map(async id => {
            snapshot.facilities[id] = await fetchFacility(id, key);
        }));
        if (index % 48 === 0) await save();
        await pause();
    }
    snapshot.complete = true;
    await save();
    console.log(Object.keys(snapshot.activity).length + ' active KOPIS facilities; snapshot saved to ' + destination);
}

if (require.main === module) {
    const [start, end, destination] = process.argv.slice(2);
    const fail = error => {
        console.error(error.message);
        process.exitCode = 1;
    };
    const date = /^\d{4}-\d{2}-\d{2}$/;
    if (start === '--unmatched' && end && destination) {
        collectUnmatched(end, destination, process.argv[5]).catch(fail);
    } else if (date.test(start) && date.test(end) && start <= end && destination) {
        collect(start, end, destination).catch(fail);
    } else {
        fail(new Error('Usage: node scripts/collect-kopis-venues.js START END SNAPSHOT\n'
            + '   or: node scripts/collect-kopis-venues.js --unmatched REPORT SNAPSHOT [CACHE]'));
    }
}
