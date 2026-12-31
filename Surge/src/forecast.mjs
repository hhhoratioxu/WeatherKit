import providerNameToLogo from "../../src/function/providerNameToLogo.mjs";

// Both providers return ordered series. Delay allocation until a slot matches,
// and never change any row owned by the original response.
export function mergeSeries(apple, updates) {
    if (!Array.isArray(apple) || !Array.isArray(updates)) return;
    let result;
    for (let i = 0, j = 0; i < apple.length && j < updates.length; ) {
        const prev = apple[i],
            next = updates[j];
        const a = prev?.forecastStart,
            b = next?.forecastStart;
        if (a == null || a < b) {
            i++;
            continue;
        }
        if (b == null || b < a) {
            j++;
            continue;
        }
        if (a === b) {
            result ??= apple.slice();
            const row = { ...prev, ...next };
            for (const field of ["daytimeForecast", "overnightForecast", "restOfDayForecast"]) {
                if (Object.hasOwn(next, field)) row[field] = { ...prev[field], ...next[field] };
            }
            result[i] = row;
            j++;
        }
        i++;
    }
    return result;
}

export async function forecast(product, daily, provider, env, outcome) {
    const key = daily ? "days" : "hours";
    const rows = product?.[key];
    if (!Array.isArray(rows) || !rows.length) return;
    const fresh = provider === "QWeather" ? await (daily ? env.qWeather.Daily() : env.qWeather.Hourly()) : await (daily ? env.colorfulClouds.Daily(rows.length, rows[0]?.forecastStart) : env.colorfulClouds.ForecastHourly(rows.length, rows[0]?.forecastStart));
    if (!fresh?.metadata || fresh.metadata.temporarilyUnavailable) return;
    const series = mergeSeries(rows, fresh[key]);
    if (!series) {
        if (fresh[key]?.length) outcome.reason = "时间不匹配，沿用 Apple";
        return;
    }
    const metadata = { ...product.metadata, ...fresh.metadata };
    metadata.providerLogo ||= providerNameToLogo(metadata.providerName, env.version);
    return { ...product, metadata, [key]: series };
}
