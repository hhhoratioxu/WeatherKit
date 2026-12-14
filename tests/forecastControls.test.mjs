import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { ByteBuffer } from "flatbuffers";

globalThis.$environment = { "surge-version": "test" };
globalThis.$persistentStore = { read: () => null, write: () => true };
globalThis.$argument = { Storage: "Argument", LogLevel: "OFF" };

const [{ Response }, { Response: dev }, { default: WK2 }, { default: WK3 }, { default: Caiyun }, { default: QWeather }] = await Promise.all([
    import("../src/process/Response.mjs"),
    import("../src/process/Response.dev.mjs"),
    import("../src/class/WeatherKit2.mjs"),
    import("../src/class/WeatherKit3.mjs"),
    import("../src/class/ColorfulClouds.mjs"),
    import("../src/class/QWeather.mjs"),
]);
const now = 1800000000;
const metadata = { providerName: "Apple", readTime: now, temporarilyUnavailable: false, sourceType: "MODELED" };
const source = { ...metadata, providerName: "彩云天气" };
const apple = {
    forecastHourly: { metadata, hours: [{ forecastStart: now, temperature: 20 }] },
    forecastDaily: { metadata, days: [{ forecastStart: now, temperatureMax: 22, precipitationAmountByType: [] }] },
};
const formats = [
    ["JSON", null],
    ["WK2", WK2],
    ["WK3", WK3],
];
beforeEach(t => {
    t.mock.method(Date, "now", () => now * 1000);
    globalThis.$httpClient = { get: (_req, cb) => cb("offline", { status: 503, headers: {} }, "") };
});

async function replay(codec, { handler = Response, body = apple, datasets = Object.keys(body), weather = {}, settings = {}, query = "country=CN", locale = "zh-Hans" } = {}) {
    globalThis.$argument = { Storage: "Argument", LogLevel: "OFF", DataSets: datasets, Weather: { Replace: ["CN"], Provider: "ColorfulClouds", ...weather }, ...settings };
    globalThis.$request = { method: "GET", headers: {}, url: `https://weatherkit.apple.com/api/v${codec === WK2 ? 2 : 3}/weather/${locale}/31.25/121.5?${query}&dataSets=${datasets.join(",")}` };
    const input = codec ? codec.encode(undefined, body) : JSON.stringify({ ...body, unknownRoot: { keep: true } }, null, 2);
    const headers = { "Content-Type": codec ? "application/vnd.apple.flatbuffer" : "application/json", ETag: "original", "Cache-Control": "private" };
    const output = await handler($request, { status: 200, headers: { ...headers }, body: input.slice() });
    const result = codec ? codec.decode(new ByteBuffer(output.body), datasets) : JSON.parse(output.body);
    if (!codec) assert.equal(result.unknownRoot.keep, true);
    return {
        result,
        headers: output.headers,
        unchanged() {
            assert.deepEqual(output.headers, headers);
            assert.deepEqual(output.body, input);
        },
    };
}

for (const [name, codec] of formats) {
    test(`${name} retains Apple bytes and attribution for empty, invalid and non-overlapping provider forecasts`, async t => {
        const hourly = t.mock.method(Caiyun.prototype, "ForecastHourly");
        const daily = t.mock.method(Caiyun.prototype, "Daily");
        for (const rows of [[], [{ forecastStart: now + 1800, temperature: 26, temperatureMax: 30 }], [{ temperature: 21 }], [{ forecastStart: now }]]) {
            hourly.mock.mockImplementation(async () => ({ metadata: source, hours: rows }));
            daily.mock.mockImplementation(async () => ({ metadata: source, days: rows }));
            for (const handler of [Response, dev]) {
                const output = await replay(codec, { handler });
                assert.equal(output.result.forecastHourly.metadata.providerName, "Apple");
                assert.equal(output.result.forecastDaily.metadata.providerName, "Apple");
                output.unchanged();
            }
        }
        assert.equal(hourly.mock.callCount(), 8);
        assert.equal(daily.mock.callCount(), 8);
    });
    test(`${name} attributes only the product whose forecast actually matched`, async t => {
        t.mock.method(Caiyun.prototype, "ForecastHourly", async () => ({ metadata: source, hours: [{ forecastStart: now, temperature: 26 }] }));
        t.mock.method(Caiyun.prototype, "Daily", async () => ({ metadata: source, days: [{ forecastStart: now + 1800, temperatureMax: 30 }] }));
        const { result } = await replay(codec);
        assert.equal(result.forecastHourly.hours[0].temperature, 26);
        assert.equal(result.forecastHourly.metadata.providerName, "彩云天气");
        assert.equal(result.forecastDaily.metadata.providerName, "Apple");
        assert.equal(result.forecastDaily.days[0].temperatureMax, 22);
    });
}

const qSource = { ...metadata, providerName: "和风天气" };
const current = { metadata, temperature: 0 };
const datasets = ["currentWeather", "forecastHourly", "forecastDaily"];
function mockSources(t) {
    return [
        t.mock.method(Caiyun.prototype, "CurrentWeather", async () => ({ metadata: source, temperature: 15 })),
        t.mock.method(Caiyun.prototype, "ForecastHourly", async () => ({ metadata: source, hours: [{ forecastStart: now, temperature: 16 }] })),
        t.mock.method(Caiyun.prototype, "Daily", async () => ({ metadata: source, days: [{ forecastStart: now, temperatureMax: 17 }] })),
        t.mock.method(QWeather.prototype, "WeatherNow", async () => ({ metadata: qSource, temperature: 25 })),
        t.mock.method(QWeather.prototype, "Hourly", async () => ({ metadata: qSource, hours: [{ forecastStart: now, temperature: 26 }] })),
        t.mock.method(QWeather.prototype, "Daily", async () => ({ metadata: qSource, days: [{ forecastStart: now, temperatureMax: 27 }] })),
    ];
}
const counts = providers => providers.map(f => f.mock.callCount());
for (const [name, codec] of formats) {
    test(`${name} routes each weather product independently and respects region and URL filters`, async t => {
        const providers = mockSources(t);
        const weather = { CurrentProvider: "QWeather", HourlyProvider: "Inherit", DailyProvider: "WeatherKit" };
        const { result } = await replay(codec, { datasets, weather });
        assert.deepEqual(counts(providers), [0, 1, 0, 1, 0, 0]);
        assert.equal(result.currentWeather.temperature, 25);
        assert.equal(result.forecastHourly.hours[0].temperature, 16);
        assert.equal(result.forecastDaily.days[0].temperatureMax, 22);
        (await replay(codec, { datasets, weather, query: "country=GB" })).unchanged();
        (await replay(codec, { datasets: ["forecastHourly"], weather: { HourlyProvider: "WeatherKit", DailyProvider: "QWeather" } })).unchanged();
        assert.deepEqual(counts(providers), [0, 1, 0, 1, 0, 0]);
    });
    test(`${name} AppleFirst keeps valid zero-degree and full Apple forecasts, fills missing products`, async t => {
        const providers = mockSources(t);
        const weather = { Mode: "AppleFirst", HourlyProvider: "QWeather" };
        (await replay(codec, { weather, body: { ...apple, currentWeather: current } })).unchanged();
        assert.deepEqual(counts(providers), [0, 0, 0, 0, 0, 0]);
        const input = { forecastDaily: { metadata: { ...metadata, temporarilyUnavailable: true }, days: [] } };
        const { result } = await replay(codec, { weather, body: input, datasets });
        assert.deepEqual(counts(providers), [1, 0, 1, 0, 1, 0]);
        assert.equal(result.currentWeather.temperature, 15);
        assert.equal(result.forecastHourly.hours[0].temperature, 26);
        assert.equal(result.forecastDaily.days[0].temperatureMax, 17);
        assert.equal(result.forecastDaily.metadata.temporarilyUnavailable, false);
    });
    test(`${name} AppleFirst fills only empty rows and rejects empty or failed providers`, async t => {
        const providers = mockSources(t);
        const weather = { Mode: "AppleFirst" };
        const input = { ...apple, forecastHourly: { metadata, hours: [] } };
        const good = await replay(codec, { weather, body: input });
        assert.equal(good.result.forecastHourly.hours[0].temperature, 16);
        providers[1].mock.mockImplementation(async () => ({ metadata: source, hours: [] }));
        (await replay(codec, { weather, body: input })).unchanged();
        providers[1].mock.mockImplementation(async () => {
            throw new Error("offline");
        });
        (await replay(codec, { weather, body: input })).unchanged();
        assert.deepEqual(counts(providers), [0, 3, 0, 0, 0, 0]);
    });
    test(`${name} Apple mode leaves all bytes intact even with per-product overrides`, async t => {
        const providers = mockSources(t);
        const minutely = t.mock.method(Caiyun.prototype, "Minutely", async () => undefined);
        (await replay(codec, { weather: { Mode: "Apple", DailyProvider: "QWeather" }, datasets: [...datasets, "forecastNextHour"] })).unchanged();
        assert.equal(minutely.mock.callCount(), 0);
        assert.deepEqual(counts(providers), [0, 0, 0, 0, 0, 0]);
    });
}
test("AppleFirst preserves healthy Apple AQI zero and empty warnings without supplier requests", async t => {
    const aq = t.mock.method(Caiyun.prototype, "CurrentAirQuality", async () => undefined);
    const alerts = t.mock.method(QWeather.prototype, "WeatherAlertWeb", async () => undefined);
    (await replay(null, { weather: { Mode: "AppleFirst" }, body: { airQuality: { metadata, index: 0, scale: "HJ6332012" }, weatherAlerts: { metadata, alerts: [] } } })).unchanged();
    assert.equal(aq.mock.callCount() + alerts.mock.callCount(), 0);
});
test("Apple mode passes through availability and detail requests", async () => {
    globalThis.$argument = { Storage: "Argument", LogLevel: "OFF", Weather: { Mode: "Apple" } };
    const request = { method: "GET", url: "https://weatherkit.apple.com/api/v1/weatherAlerts?ids=31.25,121.5&country=CN", headers: {} };
    for (const file of ["Request", "Request.dev"]) {
        const { Request } = await import(`../src/process/${file}.mjs`);
        assert.deepEqual(await Request(structuredClone(request)), { $request: request, $response: undefined });
    }
    const input = { status: 200, headers: { "Content-Type": "application/json" }, body: "{  }" };
    const out = await Response({ ...request, url: "https://weatherkit.apple.com/api/v1/availability/zh-Hans/31.25/121.5" }, structuredClone(input));
    assert.deepEqual(out, input);
});

test("subsequent invocations inherit the actual legacy setting without retaining a previous override", async t => {
    const calls = mockSources(t);
    await replay(null, { weather: { Mode: "Apple", HourlyProvider: "QWeather" } });
    const { result } = await replay(null, { weather: { Provider: "ColorfulClouds" } });
    assert.equal(result.forecastHourly.hours[0].temperature, 16);
    assert.deepEqual(counts(calls), [0, 1, 1, 0, 0, 0]);
});

const air = { metadata, scale: "HJ6332012.2604", index: 40, categoryIndex: 1, primaryPollutant: "PM2_5", pollutants: [{ pollutantType: "PM2_5", amount: 17, units: "MICROGRAMS_PER_CUBIC_METER" }], previousDayComparison: "SAME" };
const byRegion = Regions => ({ AirQuality: { Regions, Calculate: { Algorithm: "EU_EAQI" } } });
for (const [name, codec] of formats) {
    test(`${name} calculates explicitly selected regional indices, then restores the legacy algorithm`, async () => {
        const settings = byRegion("cn:US|US:EU|HK:Apple");
        const cn = await replay(codec, { settings, body: { airQuality: air } });
        assert.equal(cn.result.airQuality.scale, "EPA_NowCast");
        assert.equal(cn.result.airQuality.index, 66);
        const us = await replay(codec, { settings, query: "country=us", body: { airQuality: { ...air, scale: "EPA_NowCast" } } });
        assert.match(us.result.airQuality.scale, /^EU\.EAQI/);
        const original = await replay(codec, { body: { airQuality: air } });
        assert.match(original.result.airQuality.scale, /^EU\.EAQI/);
        const zero = await replay(codec, { settings: byRegion("CN:WAQI_InstantCast_US"), body: { airQuality: { ...air, pollutants: [{ ...air.pollutants[0], amount: 0 }] } } });
        assert.equal(zero.result.airQuality.index, 0);
    });
    test(`${name} leaves unlisted, ambiguous, malformed and Apple AQI rules untouched, including the locale fallback`, async t => {
        const get = t.mock.method(globalThis.$httpClient, "get");
        for (const [query, rules] of [
            ["country=JP", "CN:US"],
            ["country=HK", "HK:Apple"],
            ["", "CN:US"],
            ["country=CN&country=US", "CN:US"],
            ["country=CN", "CN:US|cn:EU"],
            ["country=CN", "CN:Typo"],
            ["country=CN", "CN:constructor"],
        ]) {
            (await replay(codec, { locale: "zh-Hans-CN", query, settings: byRegion(rules), body: { airQuality: air } })).unchanged();
        }
        (await replay(codec, { weather: { Mode: "AppleFirst" }, settings: byRegion("CN:US"), body: { airQuality: air } })).unchanged();
        assert.equal(get.mock.callCount(), 0);
    });
}
test("unmatched AQI region leaves other requested datasets enabled", async t => {
    mockSources(t);
    const { result } = await replay(null, { settings: byRegion("US:US"), body: { ...apple, airQuality: air } });
    assert.deepEqual(result.airQuality, air);
    assert.equal(result.forecastHourly.hours[0].temperature, 16);
});

for (const [name, codec] of formats) {
    test(`${name} AppleFirst restores unavailable AQ with fresh pollutants or preserves the full unavailable product`, async t => {
        const input = { airQuality: { ...air, metadata: { ...metadata, temporarilyUnavailable: true }, pollutants: [] } };
        const settings = byRegion("CN:US");
        const options = { body: input, weather: { Mode: "AppleFirst" }, settings };
        const fetch = t.mock.method(Caiyun.prototype, "CurrentAirQuality", async () => ({ ...air, metadata: source }));
        const { result } = await replay(codec, options);
        assert.equal(fetch.mock.callCount(), 1);
        assert.equal(result.airQuality.metadata.temporarilyUnavailable, false);
        assert.equal(result.airQuality.scale, "EPA_NowCast");
        fetch.mock.mockImplementation(async () => ({ metadata: { temporarilyUnavailable: true } }));
        (await replay(codec, options)).unchanged();
    });
}
