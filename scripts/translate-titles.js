const fs = require('node:fs/promises');
const path = require('node:path');

const model = process.env.TITLE_TRANSLATION_MODEL || 'hf.co/tencent/Hy-MT3-1.8B-GGUF:Q4_K_M';
const cacheFile = process.env.TITLE_TRANSLATION_TABLE || path.join(__dirname, 'title-translations-v1.jsonl');

async function translateTitle(title, glossary) {
    const terms = glossary.map(([ko, en]) => ko + ' translates to ' + en).join('\n');
    const instruction = 'Translate this Korean event title into English. Keep existing English text, artist names, dates, and places. Return only the title.';
    const text = [terms && 'Reference the following translations:\n' + terms, instruction, title]
        .filter(Boolean).join('\n\n');
    // Use Tencent's chat template directly because Ollama can misread it when importing this model.
    const prompt = '<｜hy_begin▁of▁sentence｜><｜hy_User｜>' + text + '<｜hy_Assistant｜>';
    const response = await fetch('http://127.0.0.1:11434/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model, prompt, raw: true, stream: false, keep_alive: '5m',
            options: {
                temperature: 0, num_ctx: 1024, num_predict: 100,
                stop: ['<｜hy_place▁holder▁no▁2｜>', '<｜hy_place▁holder▁no▁8｜>', '<｜hy_User｜>']
            }
        }),
        signal: AbortSignal.timeout(45_000)
    });
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || 'Ollama returned HTTP ' + response.status);
    const translation = result.response?.trim();
    const usable = result.done_reason !== 'length' && translation && !/[\r\n]/.test(translation)
        && /[a-z]/i.test(translation) && translation !== title;
    return { translation: usable ? translation : null, loadMs: (result.load_duration || 0) / 1e6 };
}

async function translateSnapshot(filename, cache, cacheOnly) {
    const original = await fs.readFile(filename, 'utf8');
    const snapshot = JSON.parse(original);
    const events = [
        ...(snapshot.geo?.features ?? snapshot.features).flatMap(feature => feature.properties.events || []),
        ...(snapshot.areaEvents || [])
    ];
    const titles = new Map();
    for (const event of events) {
        const title = event.title?.trim();
        if (!title || !/\p{Script=Hangul}/u.test(title)) continue;
        if (!titles.has(title)) titles.set(title, { events: [], glossary: new Map() });
        const group = titles.get(title);
        group.events.push(event);
        for (const id of event.artists || []) {
            const artist = typeof id === 'number' && snapshot.artists?.[id];
            if (artist?.name && artist.name_en && title.includes(artist.name)) {
                group.glossary.set(artist.name, artist.name_en);
            }
        }
    }

    const pending = [];
    let filled = 0;

    function applyTranslation(group, translation) {
        if (!translation) return;
        for (const event of group.events) {
            if (!event.title_en?.trim()) {
                event.title_en = translation;
                filled++;
            }
        }
    }

    for (const [title, group] of titles) {
        const glossary = [...group.glossary].sort(([a], [b]) => a.localeCompare(b, 'en'));
        const key = JSON.stringify([title, glossary]);
        const existing = group.events.find(event => event.title_en?.trim())?.title_en;
        if (existing || cache.has(key)) applyTranslation(group, existing || cache.get(key));
        else pending.push({ title, group, glossary, key });
    }

    let checked = 0;
    let rejected = 0;
    let modelLoadMs = 0;
    let failure;
    const started = performance.now();
    if (!cacheOnly) {
        for (const { title, group, glossary, key } of pending) {
            let result;
            try {
                result = await translateTitle(title, glossary);
            } catch (error) {
                failure = error;
                break;
            }
            const { translation, loadMs } = result;
            modelLoadMs += loadMs;
            await fs.appendFile(cacheFile, JSON.stringify([key, translation]) + '\n');
            cache.set(key, translation);
            applyTranslation(group, translation);
            if (!translation) rejected++;
            checked++;
        }
    }

    if (filled) {
        const output = filename + '.' + process.pid + '.tmp';
        try {
            await fs.writeFile(output, JSON.stringify(snapshot, null, 2));
            if (await fs.readFile(filename, 'utf8') !== original) {
                throw new Error('The snapshot changed during translation. Rerun to apply the saved titles.');
            }
            await fs.rename(output, filename);
        } finally {
            await fs.rm(output, { force: true });
        }
    }

    if (cacheOnly) {
        console.error('Reused English titles for ' + filled + ' rows. Missing ' + pending.length + ' distinct titles.');
    } else {
        console.log('Checked ' + checked + '/' + pending.length + ' missing titles in '
            + ((performance.now() - started) / 1000).toFixed(1) + 's including '
            + (modelLoadMs / 1000).toFixed(1) + 's of model load time. Added English titles to '
            + filled + ' rows. Unusable outputs: ' + rejected + '.');
    }
    if (failure) throw failure;
    return pending.length;
}

async function main(args) {
    const cacheOnly = args.includes('--cache-only');
    const filenames = args.filter(arg => arg !== '--cache-only');
    if (!filenames.length) filenames.push(path.join(__dirname, '../public/data.json'));
    const saved = await fs.readFile(cacheFile, 'utf8');
    const cache = new Map(saved.split('\n').filter(Boolean).map(line => JSON.parse(line)));
    let missing = 0;
    for (const filename of filenames) missing += await translateSnapshot(path.resolve(filename), cache, cacheOnly);
    if (cacheOnly) console.log(missing);
}

main(process.argv.slice(2)).catch(error => {
    console.error('Translation stopped. ' + error.message);
    if (error.cause) console.error(error.cause.message);
    process.exitCode = 1;
});
