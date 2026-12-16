const { setTimeout: pause } = require('node:timers/promises');

const retryDelays = [1000, 3000];

function retryAfterMs(response) {
    const value = response?.headers.get('retry-after');
    if (/^\d+$/.test(value)) return Number(value) * 1000;
    return Math.max(0, Date.parse(value) - Date.now()) || 0;
}

async function fetchJson(url, label, options) {
    for (let attempt = 0; ; attempt++) {
        let response;
        let failure;
        try {
            response = await fetch(url, { ...options, signal: AbortSignal.timeout(20_000) });
            if (response.ok) return await response.json();
            await response.body?.cancel().catch(() => {});
            failure = new Error(label + ' returned HTTP ' + response.status);
        } catch (error) {
            failure = new Error(label + ' request failed', { cause: error });
        }

        const status = response?.status;
        const delay = Math.max(retryDelays[attempt] || 0, retryAfterMs(response));
        // An invalid JSON document is a feed error. Network and body transport failures can be retried.
        const retryable = !status || status === 408 || status === 429 || status >= 500 ||
            (response.ok && !(failure.cause instanceof SyntaxError));
        if (!retryable || attempt >= retryDelays.length || delay > 60_000) throw failure;
        console.warn(failure.message + '. Retrying in ' + Math.ceil(delay / 1000) + 's.');
        await pause(delay);
    }
}

module.exports = { fetchJson, retryAfterMs };
