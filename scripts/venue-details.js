const { romanize } = require('@romanize/korean');

const venueTypes = {
    킨텍스: 'KINTEX',
    코엑스: 'COEX',
    문화예술회관: 'Culture and Arts Center',
    문화예술의전당: 'Culture and Arts Center',
    예술의전당: 'Arts Center',
    예술극장: 'Arts Theater',
    문화회관: 'Cultural Center',
    문화센터: 'Cultural Center',
    시민회관: 'Civic Center',
    야외공연장: 'Outdoor Stage',
    컨벤션센터: 'Convention Center',
    라이브하우스: 'Live House',
    콘서트홀: 'Concert Hall',
    오페라하우스: 'Opera House',
    스카이돔: 'Sky Dome',
    라이브홀: 'Live Hall',
    아트센터: 'Art Center',
    아트스페이스: 'Art Space',
    아트홀: 'Art Hall',
    시민극장: 'Civic Theater',
    대극장: 'Main Theater',
    소극장: 'Small Theater',
    극장: 'Theater',
    공연장: 'Performance Hall',
    재즈클럽: 'Jazz Club',
    전시장: 'Exhibition Hall',
    체육관: 'Gymnasium',
    대강당: 'Main Auditorium',
    강당: 'Auditorium',
    도서관: 'Library',
    카페: 'Cafe',
    공원: 'Park',
    광장: 'Plaza'
};
const venueTypePattern = new RegExp('(' + Object.keys(venueTypes).join('|') + ')', 'g');
const hangul = /[가-힣]/;

function venueDisplayName(korean, curatedName) {
    if (curatedName && curatedName !== korean) return { name: curatedName };
    if (!korean || !hangul.test(korean)) return { name: korean };
    const source = korean.replace(/\s*\((?:구[.\s]|이전).*$/i, '').trim();
    const supplied = source.match(/\(([\p{Script=Latin}\d &.,+’'_-]+)\)\s*$/u)?.[1]?.trim();
    if (supplied && (supplied.match(/\p{Script=Latin}/gu) || []).length >= 3) return { name: supplied };

    const label = source.replace(/제\s*(\d+)\s*전시장/g, ' Exhibition Center $1 ');
    const name = label.split(venueTypePattern).map(part => {
        if (Object.hasOwn(venueTypes, part)) return venueTypes[part];
        return part.trim().replace(/[가-힣]+/g, word => {
            const latin = romanize(word);
            return latin.charAt(0).toUpperCase() + latin.slice(1);
        });
    }).filter(Boolean).join(' ').replace(/\s+([),\]])/g, '$1');
    return { name: name || korean, nameRomanized: true };
}

function kopisVenueDetails(facility) {
    const candidateWebsite = facility.relateurl?.trim();
    const website = /^https?:\/\/[^/\s.]+(?:\.[^/\s.]+)+/i.test(candidateWebsite || '')
        ? candidateWebsite : undefined;
    const candidatePhone = facility.telno?.split(/[,/·]/, 1)[0].trim();
    const phone = /^\+?[\d\s().-]+$/.test(candidatePhone || '') && candidatePhone.replace(/\D/g, '').length >= 7
        ? candidatePhone : undefined;
    const seats = Number(facility.seatscale?.replaceAll(',', '').trim());
    return {
        ...(website ? { website } : {}),
        ...(phone ? { phone } : {}),
        ...(Number.isInteger(seats) && seats > 0 ? { seats } : {})
    };
}

module.exports = { venueDisplayName, kopisVenueDetails };
