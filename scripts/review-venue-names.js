const fs = require('node:fs');
const path = require('node:path');
const { reviewVenueNames } = require('./venuematcher');

const reviewPath = path.join(__dirname, 'venue-name-review.json');
const registryPath = path.join(__dirname, 'venues.json');
const originalRegistry = fs.readFileSync(registryPath, 'utf8');
const venues = JSON.parse(originalRegistry);
const review = fs.existsSync(reviewPath) ? JSON.parse(fs.readFileSync(reviewPath)) : {};
let upcomingFeatures;
if (!process.argv.includes('--all')) {
    const snapshot = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data.json')));
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
    upcomingFeatures = snapshot.geo.features.filter(({ properties }) =>
        properties.events.some(event => event.date >= today));
}
const { rows, applied } = reviewVenueNames(venues, review, upcomingFeatures);
if (applied) {
    const trailingNewline = originalRegistry.endsWith('\n') ? '\n' : '';
    fs.writeFileSync(registryPath, JSON.stringify(venues, null, 2) + trailingNewline);
}
fs.writeFileSync(reviewPath, JSON.stringify(rows, null, 2) + '\n');
console.log('Applied ' + applied + ' venue reviews and saved ' + Object.keys(rows).length + ' rows for review.');
