import { readFileSync } from "node:fs";
import { ByteBuffer } from "flatbuffers";
globalThis.$environment = { "surge-version": "test" };
globalThis.$persistentStore = { read: () => null, write: () => true };
globalThis.$argument = { LogLevel: "OFF" };
const WeatherKit = (await import("../../src/class/WeatherKit.mjs")).default;
const filename = "dist/surge/iRingo.WeatherKit.sgmodule";
export const moduleText = readFileSync(filename, "utf8");
export const defaults = Object.fromEntries(
    Array.from(
        moduleText
            .split("#!arguments = ")[1]
            .split("\n")[0]
            .matchAll(/([\w.]+):"([^"]*)"/g),
        m => [m[1], m[2]],
    ),
);
export function expand(source, options = {}) {
    const settings = { ...defaults, ...options };
    return source.replace(/\{\{\{([\w.]+)\}\}\}/g, (_, key) => {
        if (!(key in settings)) throw Error("Unknown argument " + key);
        return settings[key];
    });
}
export function argument(options = {}) {
    const line = moduleText.split("\n").find(s => s.includes("api.v3.weather.response"));
    return expand(line.split(", argument=")[1], options);
}
export function decode(f, b64) {
    const data = Buffer.from(b64, "base64");
    if (f.format === "json") return JSON.parse(data.toString());
    return WeatherKit.getProcessor(f.format).decodeWithReport(new ByteBuffer(new Uint8Array(data)), f.names).json;
}
const firstDay = Date.parse("2026-11-14T00:00:00+08:00") / 1000;
const make = (size, value) => Array.from({ length: size }, (_, index) => (typeof value === "function" ? value(index) : value));
const hourSamples = 96;
const loc = [31.25, 121.5];
const hourly = JSON.stringify({
    status: "ok",
    location: loc,
    result: {
        server_time: firstDay,
        hourly: {
            status: "ok",
            skycon: make(hourSamples, i => ({ datetime: new Date(firstDay * 1000 + i * 3600000).toISOString(), value: "MODERATE_RAIN" })),
            apparent_temperature: make(hourSamples, { value: 30 }),
            cloudrate: make(hourSamples, { value: 0.5 }),
            humidity: make(hourSamples, { value: 0.7 }),
            precipitation: make(hourSamples, { value: 1, probability: 80 }),
            pressure: make(hourSamples, { value: 100000 }),
            temperature: make(hourSamples, { value: 26 }),
            visibility: make(hourSamples, { value: 10 }),
            wind: make(hourSamples, { direction: 135.4, speed: 3 }),
        },
    },
});
const daily = JSON.stringify({
    status: "ok",
    location: loc,
    server_time: firstDay,
    result: {
        daily: {
            status: "ok",
            skycon: make(11, i => ({ date: new Date(firstDay * 1000 + i * 86400000).toISOString(), value: "MODERATE_RAIN" })),
            skycon_08h_20h: make(11, { value: "MODERATE_RAIN" }),
            skycon_20h_32h: make(11, { value: "CLOUDY" }),
            cloudrate: make(11, { avg: 0.8 }),
            humidity: make(11, { max: 0.9, min: 0.7 }),
            visibility: make(11, { max: 20, min: 5 }),
            precipitation: make(11, { avg: 1, probability: 80 }),
            precipitation_08h_20h: make(11, { avg: 2, probability: 70 }),
            precipitation_20h_32h: make(11, { avg: 3, probability: 60 }),
            temperature: make(11, { max: 30, min: 25 }),
            temperature_08h_20h: make(11, { max: 30, min: 27 }),
            temperature_20h_32h: make(11, { max: 28, min: 25 }),
            wind: make(11, { avg: { speed: 3 }, max: { speed: 5 } }),
            wind_08h_20h: make(11, { avg: { direction: 135.4, speed: 3 }, max: { speed: 5 } }),
            wind_20h_32h: make(11, { avg: { direction: 200.6, speed: 2 }, max: { speed: 4 } }),
        },
    },
});

const realtimePayload = {
    status: "ok",
    result: {
        realtime: {
            status: "ok",
            air_quality: {
                obs_time: "2026-11-06T08:00:00+08:00",
                description: { usa: "Moderate", chn: "良" },
                aqi: { usa: 87, chn: 60 },
                pm25: 30,
                pm10: 40,
                o3: 50,
                no2: 20,
                so2: 5,
                co: 0.5,
            },
            cloudrate: 0.25,
            skycon: "CLEAR_DAY",
            humidity: 0.65,
            precipitation: { local: { intensity: 0 } },
            pressure: 101300,
            temperature: 27,
            apparent_temperature: 28,
            visibility: 10,
            wind: { direction: 90, speed: 3 },
        },
    },
    location: [31.25, 121.5],
};

const meta = { providerName: "Apple", sourceType: "MODELED", readTime: firstDay, expireTime: firstDay + 600, temporarilyUnavailable: false };
const airQuality = {
    metadata: meta,
    scale: "HJ6332012.2604",
    index: 40,
    categoryIndex: 1,
    previousDayComparison: "SAME",
    pollutants: [{ pollutantType: "PM2_5", amount: 17, units: "MICROGRAMS_PER_CUBIC_METER" }],
};
const currentWeather = { metadata: meta, temperature: 11, conditionCode: "CLEAR", humidity: 55 };
const row = (i, seconds, offset) => ({
    forecastStart: firstDay + i * seconds + offset,
    temperature: 20,
    humidity: 36,
    precipitationChance: 30,
    windSpeed: 12,
    windDirection: 35,
    pressure: 1021,
    visibility: 20,
    cloudCover: 50,
});
function forecasts(offset) {
    return {
        forecastHourly: { metadata: meta, hours: make(hourSamples, i => row(i, 3600, offset)) },
        forecastDaily: {
            metadata: meta,
            days: make(11, i => ({
                ...row(i, 86400, offset),
                temperatureMax: 23,
                temperatureMin: 12,
                daytimeForecast: row(i, 86400, offset),
                overnightForecast: row(i, 86400, offset + 43200),
            })),
        },
    };
}
const providers = {
    daily,
    hourly,
    realtime: JSON.stringify(realtimePayload),
    minutely: JSON.stringify({
        status: "ok",
        server_time: firstDay,
        location: loc,
        result: {
            minutely: {
                status: "ok",
                description: "阵雨",
                probability: [0.8, 0.8, 0, 0],
                precipitation_2h: make(120, i => (i < 30 ? 1.5 : 0)),
            },
        },
    }),
};
const values = {
    aq: { airQuality },
    current: { currentWeather },
    match: forecasts(0),
    offset: forecasts(1800),
    existing: { forecastNextHour: { metadata: meta, minutes: [], summary: [] } },
    missing: {},
    outside: forecasts(0),
    disabled: forecasts(0),
    offline: forecasts(0),
    mixed: { ...forecasts(0), currentWeather, airQuality },
    alert: { weatherAlerts: { metadata: meta, alerts: [] } },
};

export function fixture(format, scenario, options = {}) {
    const v = format === "v2" ? "v2" : "v3";
    const root = values[scenario];
    const names = scenario === "missing" ? ["forecastNextHour"] : Object.keys(root);
    const country = scenario === "outside" ? "US" : "CN";
    const providerNames = names.flatMap(
        k =>
            ({
                currentWeather: ["realtime"],
                forecastHourly: ["hourly"],
                forecastDaily: ["daily"],
                forecastNextHour: ["minutely"],
            })[k] ?? [],
    );
    const json = format === "json";
    const raw = json ? Buffer.from(JSON.stringify({ ...root, unknownRoot: { keep: true }, forecastPeriodic: { series: [] } })) : Buffer.from(WeatherKit.getProcessor(v).encode(undefined, root));
    return {
        name: format + "-" + scenario,
        format,
        names,
        mode: json ? "text" : "body",
        url: `https://weatherkit.apple.com/api/${v}/weather/zh-Hans/31.25/121.5?country=${country}&dataSets=${names.join(",")}&trace=WK_PRIVATE_QUERY`,
        headers: {
            "Content-Type": json ? "application/json; charset=utf-8" : "application/vnd.apple.flatbuffer;messageType=Weather",
            ETag: '"fixture"',
            "Cache-Control": "private",
            "Content-Length": String(raw.length),
            "Last-Modified": "Mon, 01 Jan 2024 00:00:00 GMT",
            "content-MD5": "old",
            Digest: "old",
            "x-keep": "yes",
        },
        argument: argument({ DataSets: scenario === "disabled" ? "airQuality" : names.join(","), "AirQuality.Calculate.Algorithm": "WAQI_InstantCast_US", "API.QWeather.Token": "WK_PRIVATE_ARG", ...options }),
        providers: Object.fromEntries(providerNames.map(key => [key, providers[key]])),
        offline: scenario === "offline",
        time: firstDay * 1000,
        status: 200,
        bytes: raw.toString("base64"),
    };
}

export function suite() {
    const all = [];
    for (const format of ["json", "v2", "v3"]) {
        for (const type of ["aq", "current", "match", "offset", "existing", "missing", "disabled", "outside", "offline", "mixed"]) {
            all.push(fixture(format, type));
        }
    }
    const aq = fixture("json", "aq");
    for (const mode of ["body", "bodyBytes", "offset", "arrayBuffer"]) all.push({ ...aq, name: "aq-" + mode, mode });
    // A saved UBA setting conflicts with WAQI_InstantCast_US in the module.
    // Exercise the actual default, old subscriptions without Storage and explicit modes.
    for (const format of ["json", "v2", "v3"]) {
        for (const mode of ["default", "missing", "blank", "Argument", "PersistentStore", "database"]) {
            const options = ["default", "missing"].includes(mode) ? {} : { Storage: mode === "blank" ? "" : mode };
            const f = fixture(format, "aq", options);
            if (mode === "missing") f.argument = f.argument.replace(/&Storage="[^"]*"/, "");
            all.push({ ...f, saved: true, name: "stored-" + format + "-" + mode });
        }
    }
    for (const status of [304, 204, 200, 503]) all.push({ ...fixture("v3", "aq"), name: "empty-" + status, status, mode: "absent" });
    all.push(
        { ...aq, name: "invalid-json", mode: "body", bytes: "/w==" },
        { ...fixture("v3", "aq"), name: "invalid-flatbuffer", bytes: "AQIDBA==" },
        { ...aq, name: "availability", url: "https://weatherkit.apple.com/api/v1/availability/en-US/31.25/121.5", bytes: Buffer.from('["custom"]').toString("base64") },
        { ...aq, name: "request-legend", request: true, url: "https://weatherkit.apple.com/api/v1/airQualityScale/en-US/HK.AQHI.2604" },
        { ...aq, name: "request-alert", request: true, url: "https://weatherkit.apple.com/api/v1/weatherAlerts?lang=zh-CN&ids=jianye-101190110", offline: true },
    );
    return all;
}
