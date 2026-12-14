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
