// Normalize only the horizon retained by the upstream minute/summary codecs.
// A missing or malformed measurement must never be converted into dry weather.
const limit = 85;

export function cloudMinutes(series, probabilities, startTime) {
    if (!Array.isArray(series) || !series.length || !Array.isArray(probabilities) || !Number.isFinite(startTime)) return;
    const rows = new Array(Math.min(limit, series.length));
    for (let i = 0; i < rows.length; i++) {
        const intensity = series[i];
        const p = probabilities[Math.floor(i / 30)];
        if (!Number.isFinite(intensity) || intensity < 0 || !Number.isFinite(p) || p < 0 || p > 1) return;
        rows[i] = {
            perceivedPrecipitationIntensity: 0,
            precipitationChance: Math.round(p * 100),
            precipitationIntensity: intensity,
            startTime: startTime + i * 60,
        };
    }
    return rows;
}

export function qWeatherMinutes(series, startTime) {
    if (!Array.isArray(series) || !series.length || !Number.isFinite(startTime)) return;
    const rows = new Array(Math.min(limit, series.length * 5));
    for (let i = 0; i < rows.length; i += 5) {
        const entry = series[i / 5];
        const time = Date.parse(entry?.fxTime) / 1000;
        const amount = entry?.precip;
        if (!Number.isFinite(time) || (i && time !== rows[i - 1].startTime + 60)) return;
        if (typeof amount !== "number" && !(typeof amount === "string" && /^\d+(?:\.\d+)?$/.test(amount))) return;
        const intensity = Number(amount) * 12;
        if (!Number.isFinite(intensity) || intensity < 0) return;
        for (let j = 0; j < 5 && i + j < rows.length; j++) {
            rows[i + j] = {
                perceivedPrecipitationIntensity: 0,
                precipitationChance: 0,
                precipitationIntensity: intensity,
                startTime: time + j * 60,
            };
        }
    }
    return rows;
}

export function validWindow(product, now) {
    const rows = product?.minutes;
    const meta = product?.metadata;
    if (!rows?.length || !meta || meta.temporarilyUnavailable || !Number.isFinite(meta.reportedTime) || meta.reportedTime <= 0) return false;
    const last = rows[rows.length - 1].startTime;
    return Number.isFinite(last) && last + 60 > now && product.forecastEnd > now && meta.expireTime > now;
}
