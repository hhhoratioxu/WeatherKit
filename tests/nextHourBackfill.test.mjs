import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { ByteBuffer } from "flatbuffers";

globalThis.$environment = { "surge-version": "test" };
globalThis.$persistentStore = { read: () => null, write: () => true };
globalThis.$argument = { Storage: "Argument", LogLevel: "OFF" };

const [{ Response }, { Response: ResponseDev }, { default: WeatherKit2 }, { default: WeatherKit3 }] = await Promise.all([import("../src/process/Response.mjs"), import("../src/process/Response.dev.mjs"), import("../src/class/WeatherKit2.mjs"), import("../src/class/WeatherKit3.mjs")]);

const time = 1800000000;
beforeEach(t => t.mock.method(Date, "now", () => time * 1000));
const apple = {
    metadata: { providerName: "Apple", sourceType: "MODELED", temporarilyUnavailable: true },
    minutes: [],
    summary: [],
    condition: [],
};
const caiyun = (rain = [1.5, 0]) => ({
    status: "ok",
    server_time: time,
    location: [31.25, 121.5],
    result: { minutely: { status: "ok", description: "小雨", precipitation_2h: rain, probability: [0.8, 0, 0, 0] } },
});
const isoTime = new Date(time * 1000).toISOString();
const qweather = { code: "200", updateTime: isoTime, summary: "无降水", minutely: [{ fxTime: isoTime, precip: "0" }] };

// Run the real provider parsers, intercepting only their HTTP boundary.
async function replay(codec, { handler = Response, product = apple, provider = "ColorfulClouds", payload = caiyun(), country = "CN", requested = "forecastNextHour", enabled = "forecastNextHour", status = 200 } = {}) {
    globalThis.$argument = { Storage: "Argument", LogLevel: "OFF", NextHour: { Provider: provider }, DataSets: [enabled] };
    globalThis.$request = {
        method: "GET",
        headers: {},
        url: `https://weatherkit.apple.com/api/v${codec === WeatherKit2 ? 2 : 3}/weather/zh-Hans-CN/31.25/121.5?country=${country}&dataSets=${requested}`,
    };
    const calls = [];
    globalThis.$httpClient = {
        get(request, callback) {
            calls.push(new URL(request.url).pathname.split("/").at(-1));
            if (payload === null) callback("offline", { status: 503, headers: {} }, "");
            else callback(null, { status: 200, headers: {} }, JSON.stringify(payload));
        },
    };
    const root = { forecastNextHour: product };
    const input = codec ? codec.encode(undefined, root) : JSON.stringify({ ...root, unknownRoot: { keep: true } }, null, 2);
    const headers = { "Content-Type": codec ? "application/vnd.apple.flatbuffer" : "application/json", ETag: "apple" };
    const output = await handler($request, { status, headers: { ...headers }, body: input.slice() });
    const result = codec ? codec.decode(new ByteBuffer(output.body), ["forecastNextHour"]) : JSON.parse(output.body);
    if (!codec) assert.deepEqual(result.unknownRoot, { keep: true });
    return {
        calls,
        forecast: result.forecastNextHour,
        headers: output.headers,
        unchanged: () => {
            assert.deepEqual(output.headers, headers);
            assert.deepEqual(output.body, input);
        },
    };
}

for (const [name, codec] of [
    ["WK3 JSON", null],
    ["WK3 FlatBuffer", WeatherKit3],
    ["WK2 FlatBuffer", WeatherKit2],
]) {
    test(`${name} backfills Apple's unavailable next hour once with the selected provider`, async () => {
        for (const handler of [Response, ResponseDev]) {
            const rain = await replay(codec, { handler });
            assert.deepEqual(rain.calls, ["minutely"]);
            assert.equal(rain.forecast.metadata.providerName, "彩云天气");
            assert.equal(rain.forecast.metadata.temporarilyUnavailable, false);
            assert.equal(rain.forecast.minutes[0].precipitationIntensity, 1.5);
            assert.equal(rain.forecast.minutes.length, 2);
            if (!codec) {
                assert.equal(rain.headers.ETag, undefined);
                assert.equal(rain.headers["Cache-Control"], "no-store");
            }
            const dry = await replay(codec, { handler, provider: "QWeather", payload: qweather });
            assert.deepEqual(dry.calls, ["5m"]);
            assert.equal(dry.forecast.metadata.providerName, "和风天气");
            assert.equal(dry.forecast.metadata.temporarilyUnavailable, false);
            if (codec === WeatherKit3) {
                assert.equal(dry.forecast.metadata.latitude, 31.25);
                assert.equal(dry.forecast.metadata.longitude, 121.5);
            }
            assert.equal(dry.forecast.minutes.length, 5);
            assert.equal(dry.forecast.minutes[0].precipitationIntensity, 0);
        }
    });

    test(`${name} ignores expired third-party minutes even when metadata was just refreshed`, async () => {
        const oldTime = new Date((time - 3 * 3600) * 1000).toISOString();
        for (const settings of [
            { payload: { ...caiyun(), server_time: time - 3 * 3600 } },
            { provider: "QWeather", payload: { ...qweather, updateTime: oldTime, minutely: [{ fxTime: oldTime, precip: "1" }] } },
            { payload: caiyun([0.3]) }, // Last interval ends exactly at now.
        ]) {
            const result = await replay(codec, settings);
            assert.equal(result.calls.length, 1);
            result.unchanged();
        }
        const partial = await replay(codec, { payload: caiyun([0, 0.5, 0]) });
        assert.equal(partial.forecast.metadata.providerName, "彩云天气");
        assert.equal(partial.forecast.minutes[1].precipitationIntensity, 0.5);
    });

    test(`${name} preserves Apple dry forecasts, opt-out and unsupported regions without HTTP`, async () => {
        const dry = { ...apple, metadata: { ...apple.metadata, temporarilyUnavailable: false }, minutes: [{ startTime: time, precipitationIntensity: 0, precipitationChance: 0 }] };
        for (const settings of [{ product: dry }, { provider: "WeatherKit" }, { provider: "QWeather", country: "US" }]) {
            const result = await replay(codec, settings);
            assert.deepEqual(result.calls, []);
            result.unchanged();
        }
    });

    test(`${name} retains the original product if the selected provider fails or has no usable minutes`, async () => {
        for (const payload of [null, caiyun([]), caiyun([null]), caiyun([0, -1])]) {
            const result = await replay(codec, { payload });
            assert.deepEqual(result.calls, ["minutely"]);
            result.unchanged();
        }
    });
}

test("WK3 JSON requires the explicit boolean unavailable flag on existing products and respects request selection", async () => {
    for (const settings of [{ product: { minutes: [] } }, { product: { metadata: { temporarilyUnavailable: "true" } } }, { requested: "forecastPeriodic" }, { enabled: "forecastPeriodic" }, { status: 304 }]) {
        const result = await replay(null, settings);
        assert.deepEqual(result.calls, []);
        result.unchanged();
    }
});

test("WK3 JSON replaces stale minutes only after a successful response and keeps unrelated fields", async () => {
    const product = { ...apple, metadata: { ...apple.metadata, retained: true }, minutes: [{ startTime: time - 3600, precipitationIntensity: 10 }] };
    const result = await replay(null, { product });
    assert.deepEqual(result.calls, ["minutely"]);
    assert.equal(result.forecast.metadata.temporarilyUnavailable, false);
    assert.equal(result.forecast.metadata.retained, true);
    assert.equal(result.forecast.minutes[0].precipitationIntensity, 1.5);
    const offline = await replay(null, { product, payload: null });
    offline.unchanged();
});

test("WK3 JSON preserves the existing missing-product path", async () => {
    const missing = await replay(null, { product: null });
    assert.deepEqual(missing.calls, ["minutely"]);
    assert.equal(missing.forecast.metadata.providerName, "彩云天气");
});

test("WK3 JSON rejects malformed QWeather minutes and update time", async () => {
    for (const patch of [{ minutely: [{ fxTime: isoTime, precip: "bad" }] }, { minutely: [{ fxTime: "bad", precip: "0" }] }, { updateTime: "bad" }]) {
        const result = await replay(null, { provider: "QWeather", payload: { ...qweather, ...patch } });
        assert.deepEqual(result.calls, ["5m"]);
        result.unchanged();
    }
});
