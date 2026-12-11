const fs = require('fs');
const path = require('path');
const Fuse = require('fuse.js');
const hangul = require('es-hangul');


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
        .replace(/[^가-힣a-zA-Z0-9 ]/g, '')
        .normalize("NFKD")  // decomposes hangul to jamo
        .toLowerCase()
        .replace(/([\u0041-\u007A])[\u0300-\u036f]+/g, '$1')  // latin diacritics
        .replace(/\s+/g, '')  // whitespace
        .normalize("NFC")   // recompose here for hangul.disassemble
}

function normalizeLatin(text) {
    if (!text) return '';
    return String(text)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .normalize('NFC')
        .toLowerCase()
        .replace(/[^a-z0-9가-힣]/g, '')
        .normalize('NFC');
}

function buildFuseIndex(artists) {
    return new Fuse(
        artists.map((v, i) => ({
            id: i,
            // key: `${i}_${v.name_ko}_${v.name_en}`,
            name: normalize(v.name_ko),
            name_en: normalizeLatin(v.name_en),
            aliases: v.alias?.map(a => normalize(a)) || [],
            aliases_en: v.alias?.map(normalizeLatin) || [],
            nameJamo: hangul.disassemble(normalize(v.name_ko)),
            // aliasesJamo: (v.aliases || []).map(a => hangul.disassemble(normalize(a))).join(''),
        })), {
        keys: [
            { name: 'name', weight: 1.0 },
            { name: 'nameJamo', weight: 0.8 },
            { name: 'name_en', weight: 0.5 },
            { name: 'aliases_en', weight: 0.3 },
            { name: 'aliases', weight: 0.1 },
            // { name: 'aliasesJamo', weight: 0.02 }
        ],
        ignoreLocation: true,
        threshold: 0.2,
        shouldSort: true,
        distance: 300
    });
}

function getArtistList() {
    return JSON.parse(fs.readFileSync(path.resolve(__dirname, 'artists.json')));
}


function exactNameKey(value) {
    return typeof value === 'string' ? value.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ') : '';
}

function buildExactIndex(artists) {
    const index = new Map();
    artists.forEach((artist, id) => {
        const keys = new Set([artist.name_ko, artist.name_en, ...(artist.alias || [])].map(exactNameKey).filter(Boolean));
        for (const key of keys) {
            if (!index.has(key)) index.set(key, []);
            index.get(key).push(id);
        }
    });
    return index;
}

async function matchEventsToArtists(events, artists = getArtistList()) {
    const exactIndex = buildExactIndex(artists);
    const matchedArtists = [];
    const unmatchedArtists = Object.create(null);
    const masterArtistToId = new Map();

    function publishArtist(masterArtistId) {
        if (masterArtistToId.has(masterArtistId)) return masterArtistToId.get(masterArtistId);
        const artist = artists[masterArtistId];
        const outputArtist = { name: artist.name_ko, name_en: artist.name_en, instagram: artist.instagram };
        if (Object.hasOwn(artist, 'country')) outputArtist.country = artist.country;
        const id = matchedArtists.length;
        matchedArtists.push(outputArtist);
        masterArtistToId.set(masterArtistId, id);
        return id;
    }

    const matchedEvents = events.map(event => {
        const credits = [];
        for (const credit of event.artists || []) {
            const key = exactNameKey(credit);
            if (!key) continue;
            const matches = exactIndex.get(key) || [];
            if (matches.length === 1) {
                credits.push(publishArtist(matches[0]));
            } else {
                const links = unmatchedArtists[credit] ||= [];
                if (event.eventUrl && !links.includes(event.eventUrl)) links.push(event.eventUrl);
                credits.push(credit);
            }
        }
        return { ...event, artists: [...new Set(credits)] };
    });

    // Fuzzy results are review suggestions only.
    const fuzzyIndex = Object.keys(unmatchedArtists).length ? buildFuseIndex(artists) : null;
    const artistReview = Object.entries(unmatchedArtists).map(([credit, eventUrls]) => {
        const exact = exactIndex.get(exactNameKey(credit)) || [];
        const suggestions = new Set(exact);
        if (!suggestions.size) {
            for (const key of new Set([normalizeLatin(credit), normalize(credit)])) {
                if (!key) continue;
                for (const { item } of fuzzyIndex.search(key, { limit: 3 })) suggestions.add(item.id);
                if (suggestions.size >= 3) break;
            }
        }
        return {
            credit,
            reason: exact.length ? 'ambiguous exact match' : 'no exact match',
            eventUrls,
            suggestions: [...suggestions].slice(0, exact.length || 3).map(id => {
                const { name_ko, name_en, instagram } = artists[id];
                return { name_ko, name_en, instagram };
            })
        };
    }).sort((a, b) => b.eventUrls.length - a.eventUrls.length || a.credit.localeCompare(b.credit, 'ko'));

    return { matchedEvents, matchedArtists, unmatchedArtists, artistReview };
}

module.exports = { matchEventsToArtists, normalize };
