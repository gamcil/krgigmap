# krgigmap

The daily update reads Showdee, Resident Advisor, undr.live, KOPIS, and Culture Portal. KOPIS supplies popular music, classical, gugak, plays, musicals, dance, circus and magic, and cross-genre performances. The Dance filter includes both KOPIS dance categories. Music genres are enabled by default in the event browser. Venue and stage IDs keep separate performances at the same site distinct.

Set `KOPIS_SERVICE_KEY` and `CULTURE_PORTAL_SERVICE_KEY` as GitHub Actions secrets or local environment variables. The core feeds fetch concurrently and publish one merged snapshot. If any core feed fails, that snapshot is retained and the update exits with status 2. Culture Portal exhibitions and festivals refresh independently of the core feeds, and each category keeps its last published snapshot if its refresh fails. GitHub Actions publishes any successful refreshes before reporting a core feed failure.

Run the updater with npm install completed.

    node scripts/update.js

Local updates save one complete Showdee snapshot per Korean calendar date under scripts/.cache. Set SHOWDEE_SNAPSHOT to an existing snapshot to reuse it on a later day or in development. The updater also saves to that path if the file is missing.

undr.live supplies English titles alongside the Korean listings. Its events match the `undr_id` field on venues and stages in `scripts/venues.json`, using the exact `venue_id:venue_location_id` pair. A listing without a specific branch can use a booking page that identifies exactly one branch. If the feed gives no unique branch, the listing appears in Events as “Branch not specified” without a pin. Duplicate listings retain their original source and add undr.live attribution and the Jazz genre. Review unknown location pairs in `public/unmatched.json` before adding them to the registry. The [English venues](https://undr.live/api/seoul/jazz/venues.en.json) and [venue master](https://undr.live/api/seoul/jazz/venue-masters.json) feeds provide branch names, addresses, and booking links.

The map reads one flyer path per KOPIS performance from public/kopis-posters.json when a KOPIS popup opens. It loads the original image from KOPIS when the flyer is expanded. Venue popups use map links based on the address or pin when KOPIS supplies no equivalent.

The updater refreshes the KOPIS performance list on every run. It fetches details for new performances, for listings that have changed, and for IDs KOPIS reports as updated through its `afterdate` filter. When a detail request still fails after retrying, it can use saved details or previously published dates that are still within the current listing's run. Failed detail refreshes and unavailable change checks are retried on later runs. If KOPIS fails to return the full list or too many performances have no usable details, the updater leaves the published snapshot in place.

## English event titles

The daily update reuses translations from `scripts/title-translations-v1.jsonl` before starting Ollama. If titles are missing, it restores the pinned CPU runtime and model from the Actions cache and processes the full queue. Each completed lookup is saved in the translation table. Unusable model output is recorded for that title and glossary so it can be skipped on later runs. The workflow commits the table alongside the refreshed snapshot.

Run **Daily update** manually with **Benchmark 30 title translations without publishing** enabled to time the pipeline on the GitHub runner using a sample of titles from the current snapshot. The benchmark leaves the committed translations and event data alone.

To translate a local snapshot, start Ollama and run the following commands.

    ollama pull hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M
    node scripts/translate-titles.js

Use `node scripts/translate-titles.js --cache-only` after a local refresh to apply saved translations without starting Ollama. English titles appear in compact and expanded event cards and are searchable.

## Review English venue names

Fill in the `english` field in `scripts/venue-name-review.json` for names you approve. Add an `instagram` field if you have the venue's profile URL. Run `node scripts/review-venue-names.js` to move approvals into `scripts/venues.json` and refresh the queue from upcoming events in the current map snapshot. Existing curated names are skipped. Conflicts and invalid Instagram URLs stay in the review queue. Add `--all` to include venues without upcoming events. The next data update publishes the venue details on the map.

## Review artist credits

The updater links a credit when it matches exactly one Korean name, English name, or alias in scripts/artists.json after normalizing case and whitespace. Other credits stay visible as supplied. The generated public/artist-review.json lists their event links and possible matches. Verify a credit against the event before adding it as an alias in scripts/artists.json. The next daily update picks up the alias.

When multiple venues share a name, verify the Showdee listing's address and add its event ID to `showdee_event_ids` on the matching venue or stage in `scripts/venues.json`.

## Bulk venue refresh

Collect a reusable KOPIS snapshot for the preceding year of popular music activity, then generate a candidate registry.

    node scripts/collect-kopis-venues.js 2025-12-09 2026-12-08 /tmp/kopis-snapshot.json
    node scripts/import-kopis-venues.js /tmp/kopis-snapshot.json /tmp/venues-candidate.json /tmp/kopis-import-report.json

The importer uses names plus a corroborating address or nearby coordinates. It records ambiguous or unusable locations in the report and preserves existing stage pins where it can identify them. Review the candidate before replacing scripts/venues.json. A venue's kopis_id identifies the facility. Each entry in stages carries its own hall ID and can supply coordinates when a more precise pin is available.

For upcoming KOPIS events in the unmatched report, collect just their facility IDs. An optional previous snapshot can supply cached facility details.

    node scripts/collect-kopis-venues.js --unmatched public/unmatched.json /tmp/kopis-upcoming-venues.json
    node scripts/import-kopis-venues.js /tmp/kopis-upcoming-venues.json /tmp/venues-candidate.json /tmp/kopis-import-report.json
