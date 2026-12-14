import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { WK3 } from "@nsringo/weatherkit";
import { ByteBuffer } from "flatbuffers";
import WeatherKit3 from "../src/class/WeatherKit3.mjs";

const weatherURL = "https://weatherkit.apple.com/api/v3/weather/en-US/31.25/121.5?country=CN&dataSets=airQuality";
const airQuality = {
    metadata: { providerName: "Synthetic", readTime: 1796990400, temporarilyUnavailable: false },
    scale: "HJ6332012.2604",
    index: 40,
    categoryIndex: 1,
    previousDayComparison: "SAME",
    pollutants: [{ pollutantType: "PM2_5", amount: 17, units: "MICROGRAMS_PER_CUBIC_METER" }],
};

function replay(bundle, { argument, storage, request, response, loon = false, lexicalOnly = false }) {
    const requests = [];
    const source = readFileSync(bundle, "utf8");
    // Surge iOS WebView captures the incoming argument in a local binding.
    // Its global property starts with the same value but can be replaced independently.
    return new Promise(resolve => {
        runInNewContext(loon ? source : `(($argument) => {\n${source}\n})(incoming);`, {
            URL,
            TextDecoder,
            TextEncoder,
            Uint8Array,
            ArrayBuffer,
            console: { log() {} },
            ...(loon ? { $loon: {} } : { $environment: { "surge-version": "test" } }),
            $script: { startTime: 1796990400 },
            incoming: argument,
            ...(lexicalOnly ? {} : { $argument: argument }),
            $request: request,
            $response: response,
            $persistentStore: { read: () => storage, write: () => assert.fail("unexpected fixture storage write") },
            $httpClient: {
                get: (options, callback) => {
                    requests.push(new URL(options.url).hostname);
                    callback("offline fixture", { status: 503 }, "");
                },
            },
            $done: output => resolve({ output, requests }),
        });
    });
}

const argument = storage => `DataSets="airQuality,currentWeather"&AirQuality.Calculate.Algorithm="WAQI_InstantCast_US"&Storage="${storage}"&LogLevel="OFF"`;
const storedAlgorithm = JSON.stringify({ WeatherKit: { Settings: JSON.stringify({ AirQuality: { Calculate: { Algorithm: "UBA" } } }) } });
const weatherRequest = { method: "GET", url: weatherURL, headers: {} };
const jsonResponse = () => ({ status: 200, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ airQuality }) });
const binaryResponse = () => ({
    status: 200,
    headers: { "Content-Type": "application/vnd.apple.flatbuffer;messageType=WK3.Weather" },
    bodyBytes: WeatherKit3.encode(undefined, { airQuality }),
});
const replayOptions = bundle => ({ timeout: 5000, skip: !existsSync(bundle) && "dist bundle not built" });

for (const suffix of ["", ".dev"]) {
    const responseBundle = new URL(`../dist/response${suffix}.bundle.js`, import.meta.url);
    const requestBundle = new URL(`../dist/request${suffix}.bundle.js`, import.meta.url);
    const label = suffix ? "dev" : "release";
    for (const [storageMode, saved, scale] of [
        ["Argument", null, "EPA_NowCast"],
        ["Argument", storedAlgorithm, "EPA_NowCast"],
        ["PersistentStore", storedAlgorithm, "UBA"],
        ["database", storedAlgorithm, "EU.EAQI"],
    ]) {
        test(`${label}: Surge WebView ${storageMode} with ${saved ? "saved" : "empty"} settings`, replayOptions(responseBundle), async () => {
            const { output, requests } = await replay(responseBundle, {
                argument: argument(storageMode),
                storage: saved,
                request: weatherRequest,
                response: jsonResponse(),
            });
            assert.deepEqual(requests, []);
            assert.equal(JSON.parse(output.body).airQuality.scale, scale);
        });
    }

    test(`${label}: Surge WebView reads Taiwan settings from a lexical-only binding`, replayOptions(requestBundle), async () => {
        for (const choice of ["CWA", "Off"]) {
            const { output, requests } = await replay(requestBundle, {
                argument: `Storage="Argument"&Weather.Mode="Replace"&Weather.Taiwan="${choice}"&LogLevel="OFF"`,
                lexicalOnly: true,
                request: { method: "GET", headers: {}, url: "https://weatherkit.apple.com/api/v3/weather/en-GB/25.04/121.56?country=CN&timezone=Asia/Shanghai&dataSets=currentWeather" },
                storage: null,
            });
            assert.deepEqual(requests, []);
            assert.equal(new URL(output.url).searchParams.get("country"), choice === "CWA" ? "TW" : "CN");
        }
    });

    test(`${label}: Surge WebView applies the selected AQ algorithm to WK3 FlatBuffer`, replayOptions(responseBundle), async () => {
        const { output, requests } = await replay(responseBundle, {
            argument: argument("Argument"),
            storage: null,
            request: weatherRequest,
            response: binaryResponse(),
        });
        assert.deepEqual(requests, []);
        const aq = WK3.Weather.getRootAsWeather(new ByteBuffer(output.body)).airQuality();
        assert.equal(aq.scale(), "EPA_NowCast");
        assert.match(aq.metadata().providerName(), /WAQI InstantCast/);
    });

    test(`${label}: Loon object arguments keep working`, replayOptions(responseBundle), async () => {
        const { output, requests } = await replay(responseBundle, {
            loon: true,
            argument: { Storage: "Argument", DataSets: "airQuality,currentWeather", "AirQuality.Calculate.Algorithm": "WAQI_InstantCast_US", LogLevel: "OFF" },
            storage: storedAlgorithm,
            request: weatherRequest,
            response: jsonResponse(),
        });
        assert.deepEqual(requests, []);
        assert.equal(JSON.parse(output.body).airQuality.scale, "EPA_NowCast");
    });

    test(`${label}: Surge WebView request script uses the configured alert provider`, replayOptions(requestBundle), async () => {
        const { requests } = await replay(requestBundle, {
            argument: 'Storage="Argument"&WeatherAlerts.Provider="ColorfulClouds"&LogLevel="OFF"',
            storage: JSON.stringify({ WeatherKit: { Settings: { WeatherAlerts: { Provider: "QWeatherWeb" } } } }),
            request: { method: "GET", url: "https://weatherkit.apple.com/api/v1/weatherAlerts?lang=zh-CN&country=CN&ids=31.25,121.5", headers: {} },
        });
        assert.deepEqual(requests, ["api.caiyunapp.com"]);
    });
}

for (const suffix of ["", ".dev"]) {
    const bundle = new URL(`../dist/response${suffix}.bundle.js`, import.meta.url);
    for (const loon of [false, true]) {
        test(`${suffix || "release"} ${loon ? "Loon" : "Surge"} keeps region separators, Apple mode and storage priority`, replayOptions(bundle), async () => {
            for (const [mode, storage, scale] of [
                ["Replace", "Argument", "EPA_NowCast"],
                ["Apple", "Argument", airQuality.scale],
                ["AppleFirst", "Argument", airQuality.scale],
                ["Replace", "PersistentStore", "UBA"],
            ]) {
                const params = { Storage: storage, DataSets: "airQuality", "Weather.Mode": mode, "AirQuality.Regions": "JP:Apple|CN:US|US:EU", LogLevel: "OFF" };
                const argument = loon
                    ? params
                    : Object.entries(params)
                          .map(([key, value]) => `${key}="${value}"`)
                          .join("&");
                const saved = JSON.stringify({ WeatherKit: { Settings: JSON.stringify({ AirQuality: { Regions: "CN:UBA" } }) } });
                const { output, requests } = await replay(bundle, { loon, argument, storage: saved, request: { ...weatherRequest }, response: jsonResponse() });
                assert.deepEqual(requests, []);
                assert.equal(JSON.parse(output.body).airQuality.scale, scale);
            }
        });
    }
}
