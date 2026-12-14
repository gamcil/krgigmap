const test = require('node:test');
const assert = require('node:assert/strict');
const { matchEventsToArtists } = require('./artistmatcher');

test('the published n@di alias resolves to 나디', async () => {
    const result = await matchEventsToArtists([{ artists: ['n@di'] }]);
    assert.deepEqual(result.matchedEvents[0].artists, [0]);
    assert.equal(result.matchedArtists[0].name, '나디');
    assert.equal(result.matchedArtists[0].instagram, 'https://www.instagram.com/n_adi1124/');
    assert.deepEqual(result.artistReview, []);
});

test('the imported Homecomings tour credit resolves to the band', async () => {
    const result = await matchEventsToArtists([{ artists: ['Homecomings 내한'] }]);
    assert.deepEqual(result.matchedEvents[0].artists, [0]);
    assert.equal(result.matchedArtists[0].name, 'Homecomings');
    assert.equal(result.matchedArtists[0].country, 'JP');
    assert.deepEqual(result.artistReview, []);
});

test('similar names and punctuation variants stay as credits until approved', async () => {
    const eventUrl = 'https://example.com/event';
    const events = [{ artists: ['n@di', '  LANDINGGEAR  '], eventUrl }];
    const result = await matchEventsToArtists(events, [{ name_ko: '랜딩기어', name_en: 'Landinggear' }]);
    assert.deepEqual(result.matchedEvents[0].artists, ['n@di', 0]);
    assert.deepEqual(result.artistReview, [{
        credit: 'n@di', reason: 'no exact match', eventUrls: [eventUrl],
        suggestions: [{ name_ko: '랜딩기어', name_en: 'Landinggear', instagram: undefined }]
    }]);
});

test('a shared exact alias stays unlinked and lists both artists in review', async () => {
    const result = await matchEventsToArtists([{ artists: ['Same Name'] }], [
        { name_ko: '첫 번째', alias: ['Same Name'] },
        { name_ko: '두 번째', alias: ['same name'] }
    ]);
    assert.deepEqual(result.matchedEvents[0].artists, ['Same Name']);
    assert.deepEqual(result.matchedArtists, []);
    assert.equal(result.artistReview[0].reason, 'ambiguous exact match');
    assert.deepEqual(result.artistReview[0].suggestions.map(artist => artist.name_ko), ['첫 번째', '두 번째']);
});
