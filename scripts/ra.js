/**
 * Fetch event data from RA
 */

const { fetchJson } = require('./fetch-json.js');
const endpoint = 'https://ra.co/graphql';
const headers = {
  'authority': 'ra.co',
  'accept': '*/*',
  'content-type': 'application/json',
  'origin': 'https://ra.co',
  'referer': 'https://ra.co/events/kr/all',
  'ra-content-language': 'en',
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36'
};
const query = `
  query GET_EVENT_LISTINGS(
    $filters: FilterInputDtoInput
    $filterOptions: FilterOptionsInputDtoInput
    $page: Int
    $pageSize: Int
  ) {
    eventListings(
      filters: $filters
      filterOptions: $filterOptions
      pageSize: $pageSize
      page: $page
    ) {
      data {
        listingDate
        event {
          title
          date
          startTime
          endTime
          contentUrl
          venue {
            name
            contentUrl
          }
          artists {
            name
          }
          images {
            filename
            type
          }
        }
      }
      totalResults
    }
  }
`;

function shiftDate(date, days) {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function normalizeListing({ listingDate, event }) {
  const date = listingDate.trim();
  const day = date.slice(0, 10);
  const startTime = event.startTime?.trim();
  const startDay = startTime?.slice(0, 10);
  // Multiday rows repeat the overall start time. Keep it on opening day and for overnight doors.
  const overnight = Number(startTime?.slice(11, 13)) < 6 && startDay === shiftDate(day, 1);
  const hasStart = startDay === day || overnight;
  const raId = event.venue?.contentUrl?.match(/^\/clubs\/(\d+)$/)?.[1];
  return {
    date,
    ...(hasStart && { startTime, endTime: event.endTime?.trim() }),
    eventUrl: 'https://ra.co' + event.contentUrl,
    title: event.title.trim(),
    location: event.venue?.name,
    artists: event.artists.map(artist => artist.name),
    source: 'ra',
    ...(raId && { ra_id: Number(raId) })
  };
}

async function fetchRAEvents(startDate, endDate, pageSize = 100, area = 75, maxPages = 20) {
  async function fetchRange(start, end, retried = false) {
    const rows = new Map();
    let total;
    for (let page = 1; page <= maxPages; page++) {
      const variables = {
        filters: {
          areas: { eq: area },
          listingDate: { gte: new Date(start).toISOString(), lte: new Date(end).toISOString() }
        },
        pageSize,
        page
      };
      const json = await fetchJson(endpoint, 'RA page ' + page, {
        method: 'POST', headers, body: JSON.stringify({ query, variables })
      });
      if (json.errors?.length) {
        throw new Error(`RA GraphQL request failed: ${json.errors.map(error => error.message).join('; ')}`);
      }
      const listings = json.data?.eventListings;
      if (!Array.isArray(listings?.data) || !Number.isSafeInteger(listings.totalResults) || listings.totalResults < 0) {
        throw new Error('RA returned an invalid event listings response');
      }
      const newRows = new Map();
      let overlapDay;
      for (const row of listings.data) {
        const path = row.event?.contentUrl;
        const day = row.listingDate?.slice(0, 10);
        if (!path || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < start || day > end) {
          throw new Error('RA returned an invalid listing for ' + start + ' to ' + end);
        }
        const key = path + ':' + day;
        if (rows.has(key) || newRows.has(key)) overlapDay ??= day;
        newRows.set(key, row);
      }
      total ??= listings.totalResults;
      if (overlapDay || listings.totalResults !== total ||
          listings.data.length !== Math.min(pageSize, total - rows.size)) {
        if (start === end) {
          if (retried) throw new Error('RA pagination changed while fetching ' + start);
          console.warn('RA pagination changed on ' + start + '. Retrying from page 1.');
          return fetchRange(start, end, true);
        }
        const split = overlapDay || new Date((Date.parse(start) + Date.parse(end)) / 2).toISOString().slice(0, 10);
        console.warn('RA pagination changed on page ' + page + '. Refetching around ' + split + ' in separate date ranges.');
        const verified = [];
        // Keep requests sequential and isolate the date whose rows moved between pages.
        if (start < split) verified.push(...await fetchRange(start, shiftDate(split, -1)));
        verified.push(...await fetchRange(split, split));
        if (split < end) verified.push(...await fetchRange(shiftDate(split, 1), end));
        return verified;
      }
      for (const [key, row] of newRows) rows.set(key, row);
      if (rows.size === total) return [...rows.values()];
    }
    throw new Error('RA has more than the configured page limit of ' + maxPages);
  }

  return (await fetchRange(startDate, endDate)).map(normalizeListing);
}

module.exports = { fetchRAEvents };
