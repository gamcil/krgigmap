const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchRAEvents } = require('./ra');

const start = '2026-12-17';
const end = '2026-12-19';
const middle = '2026-12-18';

function listing(id, day, startTime = day + 'T20:00:00.000') {
  return {
    listingDate: day + 'T00:00:00.000',
    event: { title: id, contentUrl: '/events/' + id, startTime, artists: [] }
  };
}

function response(data, totalResults) {
  return Response.json({ data: { eventListings: { data, totalResults } } });
}

test('overlapping RA pages recover missing listings by refetching the affected day', async t => {
  const opening = listing('opening', start);
  const first = listing('first', middle);
  const second = listing('second', middle);
  const closing = listing('closing', end);
  const requests = t.mock.method(globalThis, 'fetch', (_url, options) => {
    const { filters, page } = JSON.parse(options.body).variables;
    const from = filters.listingDate.gte.slice(0, 10);
    const to = filters.listingDate.lte.slice(0, 10);
    if (from !== to) return response(page === 1 ? [opening, first] : [first, closing], 4);
    if (from === start) return response([opening], 1);
    if (from === middle) return response([first, second], 2);
    return response([closing], 1);
  });

  const events = await fetchRAEvents(start, end, 2);
  assert.deepEqual(events.map(event => event.title), ['opening', 'first', 'second', 'closing']);
  assert.equal(requests.mock.callCount(), 5);
});

test('RA retains recurring listing days and keeps only applicable door times', async t => {
  const opening = listing('series', start);
  const nextDay = listing('series', middle, opening.event.startTime);
  const overnight = listing('overnight', middle, '2026-12-19T01:00:00.000');
  t.mock.method(globalThis, 'fetch', () => response([opening, nextDay, overnight], 3));

  const events = await fetchRAEvents(start, end);
  assert.deepEqual(events.map(event => event.date.slice(0, 10)), [start, middle, middle]);
  assert.deepEqual(events.map(event => event.startTime), [opening.event.startTime, undefined, overnight.event.startTime]);
});

test('RA retries a single day and fails rather than publishing an incomplete page set', async t => {
  const requests = t.mock.method(globalThis, 'fetch', () => response([listing('repeated', start)], 2));
  await assert.rejects(fetchRAEvents(start, start, 1), /RA pagination changed/);
  assert.equal(requests.mock.callCount(), 4);
});
