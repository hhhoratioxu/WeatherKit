import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test, beforeEach, afterEach } from "node:test";
import vm from "node:vm";
import { ByteBuffer } from "flatbuffers";
import { cwaTown } from "../src/function/cwaTown.mjs";

globalThis.$environment = { "surge-version": "test" };
globalThis.$persistentStore = { read: () => null, write: () => true };
globalThis.$argument = {};
const [{ Response }, { Response: dev }, { default: WK2 }, { default: WK3 }, { parseCWA }] = await Promise.all([import("../src/process/Response.mjs"), import("../src/process/Response.dev.mjs"), import("../src/class/WeatherKit2.mjs"), import("../src/class/WeatherKit3.mjs"), import("../src/function/cwaWeather.mjs")]);
const realNow = Date.now;
const now = Date.parse("2026-12-14T15:15:00+08:00") / 1000;
const hour = now - 900;
const day = hour - 15 * 3600;
const meta = { temporarilyUnavailable: false, providerName: "Apple", readTime: now, sourceType: "MODELED" };
const sets = "currentWeather,forecastHourly,forecastDaily,airQuality,locationInfo,weatherAlerts";
const req = (ds = sets, v = "v3") => ({ method: "GET", url: "https://weatherkit.apple.com/api/" + v + "/weather/en-GB/25.04/121.56?timezone=Asia/Shanghai&country=CN&dataSets=" + ds, headers: { "X-Sentinel": "local", Accept: "application/vnd.apple.flatbuffer" } });
const root = () => ({
    currentWeather: { metadata: meta, temperature: 10, temperatureApparent: 12, humidity: 50, windSpeed: 21, asOf: hour },
    forecastHourly: {
        metadata: meta,
        hours: [
            { forecastStart: hour, temperature: 11, precipitationChance: 40 },
            { forecastStart: hour + 3600, temperature: 12 },
            { forecastStart: hour + 7200, temperature: 16 },
        ],
    },
    forecastDaily: {
        metadata: meta,
        days: [
            { forecastStart: day, temperatureMax: 21, temperatureMin: 14, temperatureMinTime: hour },
            { forecastStart: day + 86400, temperatureMax: 22, temperatureMin: 13 },
        ],
    },
    locationInfo: { metadata: meta, primaryName: "Taibei", secondaryName: "Taiwan China", countryCode: "CN", timeZone: "Asia/Shanghai" },
});
const current = "var GT_Time = {'C':'12/14<br>(一)<br>14:30'};\nvar GT = {\n'6300200':{'C_T':'19','C_AT':'20','RH':'86','Rain':'0.0'}};";
const stamp = "// Updated: 2026/12/14 15:01:02\n";
const hourly = stamp + "var Time_3hr = {'C':['15 12/14<br>(一)','16 12/14<br>(一)']};\nvar TempArray_3hr = {\n'6300200':{'C':{'T':[20,19],'AT':[22,20]},'Wx':{'C':[['07','陰'],['01','晴']]}}};";
const daily = stamp + "var Time_Week = {'C':['12/14<br>(一)<br>白天','12/14<br>(一)<br>晚上']};\nvar TempArray_Week = {\n'6300200':{'C':{'T':{'H':[20,null],'L':[null,17]}}}};";
const feed = url => (url.includes("GT/") ? current : url.includes("3hr/") ? hourly : daily);
let calls, handler;
beforeEach(() => {
    Date.now = () => now * 1000;
    calls = [];
    globalThis.$argument = { Storage: "Argument", Weather: { Mode: "Replace", Taiwan: "CWA" }, LogLevel: "OFF" };
    handler = (req, cb) => cb(null, { status: 200, headers: {} }, feed(req.url));
    globalThis.$httpClient = {
        get: (r, cb) => {
            calls.push(r);
            handler(r, cb);
        },
    };
    globalThis.$request = req();
});
afterEach(() => {
    Date.now = realNow;
});
test("CWA 7-digit offline district codes including both leading-zero counties", () => {
    for (const [lat, lon, expected] of [
        [25.04, 121.56, "6300200"],
        [25.04, 121.51, "6300500"],
        [24.1477, 120.6736, "6600500"],
        [22.9997, 120.227, "6703400"],
        [22.6273, 120.3014, "6400600"],
        [23.991, 121.601, "1001501"],
        [24.434, 118.32, "0902001"],
        [23.568, 119.566, "1001601"],
        [26.15, 119.93, "0900701"],
        [31.23, 121.47],
        [24.48, 118.09],
        [23.9, 119.8],
    ])
        assert.equal(cwaTown(lat, lon), expected, String(lat));
});
for (const [label, codec] of [
    ["JSON", null],
    ["WK2", WK2],
    ["WK3", WK3],
]) {
    const run = async (fn, src = root(), ds = sets, status = 200) => {
        const input = { status, headers: { "Content-Type": codec ? "application/vnd.apple.flatbuffer" : "application/json", ETag: "apple", "X-Keep": "yes" }, body: codec ? codec.encode(undefined, src) : new TextEncoder().encode(JSON.stringify(src)) };
        const request = req(ds, codec === WK2 ? "v2" : "v3");
        const out = await fn(request, input);
        return { input, out, read: () => (codec ? codec.decode(new ByteBuffer(out.body), Object.keys(src)) : JSON.parse(typeof out.body === "string" ? out.body : new TextDecoder().decode(out.body))) };
    };
    test(label + " CWA merges matching current/hour/day, preserving other fields and unknown times", async () => {
        for (const fn of [Response, dev]) {
            const { out, read } = await run(fn);
            const r = read();
            assert.equal(r.currentWeather.temperature, 19);
            assert.equal(r.currentWeather.temperatureApparent, 20);
            assert.equal(r.currentWeather.humidity, 86);
            assert.equal(r.currentWeather.windSpeed, 21);
            assert.equal(r.forecastHourly.hours[0].temperature, 20);
            assert.equal(r.forecastHourly.hours[0].precipitationChance, 40);
            assert.deepEqual(r.forecastHourly.hours[0].conditionCode, codec === WK3 ? ["CLOUDY"] : "CLOUDY");
            assert.equal(r.forecastHourly.hours[2].temperature, 16);
            assert.equal(r.forecastDaily.days[0].temperatureMin, 17);
            assert.equal(r.forecastDaily.days[0].temperatureMax, 20);
            assert.equal(r.forecastDaily.days[1].temperatureMax, 22);
            assert.equal(r.locationInfo.primaryName, "Taipei");
            for (const name of ["currentWeather", "forecastDaily", "forecastHourly"]) {
                assert.match(r[name].metadata.providerName, /中央氣象署.*Apple/);
                assert.match(r[name].metadata.attributionUrl, /TID=6300200$/);
            }
            assert.equal(out.headers.ETag, undefined);
            assert.equal(out.headers["X-Keep"], "yes");
            assert.equal(out.headers["Cache-Control"], "no-store");
        }
        assert.equal(calls.length, 6);
        for (const call of calls) {
            assert.match(call.url, /^https:\/\/www\.cwa\.gov\.tw\/Data\/js\/(?:GT\/TableData_GT_T_|3hr\/ChartData_3hr_T_|week\/ChartData_Week_T_)63\.js\?T=2026121415-1$/);
            assert.equal(call.timeout, 3);
            assert.equal(call["auto-redirect"], false);
            assert.equal(call.headers["X-Sentinel"], undefined);
        }
    });
    test(label + " CWA transport errors, malformed, stale and no matching town retain exact Apple bytes", async () => {
        for (const mock of [(r, cb) => cb("offline"), (r, cb) => cb(null, { status: 304 }, feed(r.url)), (r, cb) => cb(null, { status: 200 }, "<html>"), (r, cb) => cb(null, { status: 200 }, feed(r.url).replace("6300200", "6300700")), (r, cb) => cb(null, { status: 200 }, feed(r.url).replaceAll("12/14", "12/11"))]) {
            handler = mock;
            const { input, out } = await run(Response, root(), "currentWeather,forecastHourly,forecastDaily");
            assert.equal(input, out);
            assert.equal(out.headers.ETag, "apple");
        }
        assert.equal(calls.length, 15);
    });
    test(label + " CWA product failure does not reattribute or discard healthy siblings", async () => {
        handler = (r, cb) => (r.url.includes("GT/") ? cb("timeout") : cb(null, { status: 200 }, feed(r.url)));
        const r = (await run(Response)).read();
        assert.equal(r.currentWeather.temperature, 10);
        assert.equal(r.currentWeather.metadata.providerName, "Apple");
        assert.equal(r.forecastHourly.hours[0].temperature, 20);
    });
    test(label + " opt-outs, 304, disjoint data sets, missing rows and per-product Apple selection make no CWA calls", async () => {
        for (const opts of [{ Taiwan: "Local" }, { Mode: "Apple" }, { Mode: "AppleFirst" }, { CurrentProvider: "WeatherKit" }]) {
            $argument.Weather = { Mode: "Replace", Taiwan: "CWA", ...opts };
            const { input, out } = await run(Response, root(), "currentWeather");
            assert.equal(input, out);
        }
        $argument.Weather = { Mode: "Replace", Taiwan: "CWA" };
        await run(Response, root(), sets, 304);
        await run(Response, root(), "airQuality,weatherAlerts");
        await run(Response, { currentWeather: root().currentWeather }, "forecastDaily");
        $argument.DataSets = ["airQuality"];
        await run(Response, root(), "currentWeather");
        assert.equal(calls.length, 0);
    });
}
test("CWA parser rejects unsafe numbers, stale timestamps, incomplete rows and executable input", () => {
    for (const src of [
        current.slice(0, -2),
        current + "var GT = {};",
        current.replace("var GT = {", "var GT = {'6300200':{},"),
        current.replace("'19'", "''"),
        current.replace("'86'", "'110'"),
        current.replace("14:30", "12:00"),
        current.replace("14:30", "16:25"),
        current.replace("14:30", "14:61"),
        current.replace("'19'", "(globalThis.badCWA=1)"),
        current + " ".repeat(256 * 1024),
    ])
        assert.equal(parseCWA("currentWeather", "6300200", src, now), undefined);
    assert.equal(globalThis.badCWA, undefined);
    for (const src of [hourly.replace("2026", "2025"), hourly.replace("15:01", "19:01"), hourly.replace("16 12/14", "15 12/14"), hourly.replace("[20,19]", "[20]")]) assert.equal(parseCWA("forecastHourly", "6300200", src, now), undefined);
    assert.equal(parseCWA("forecastDaily", "6300200", daily.replace("[null,17]", "[null,30]"), now), undefined);
});
test("CWA New Year rollover, sparse hours, zero temperatures and nulls", () => {
    const date = Date.parse("2026-12-31T23:30:00+08:00") / 1000;
    const src = hourly.replace("12/14 15:01", "12/31 23:01").replace("15 12/14", "23 12/31").replace("16 12/14", "02 01/01").replace("[20,19]", "[null,0]");
    const parsed = parseCWA("forecastHourly", "6300200", src, date);
    assert.equal(parsed.size, 1);
    assert.equal(parsed.get(date + 9000).temperature, 0);
});
test("compiled Surge scripts do not depend on reassigning host-provided request or response bindings", { skip: !existsSync(new URL("../dist/request.bundle.js", import.meta.url)) }, async () => {
    const run = async side => {
        const code = readFileSync(new URL("../dist/" + side + ".bundle.js", import.meta.url), "utf8");
        const sandbox = {
            Date,
            URL,
            URLSearchParams,
            TextEncoder,
            TextDecoder,
            Uint8Array,
            ArrayBuffer,
            atob,
            btoa,
            $environment: globalThis.$environment,
            $persistentStore: globalThis.$persistentStore,
            $httpClient: globalThis.$httpClient,
            $script: { startTime: now },
            $argument: 'Storage="Argument"&Weather.Mode="Replace"&Weather.Taiwan="Local"&LogLevel="OFF"',
            request: req("locationInfo"),
            response: { status: 200, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locationInfo: { primaryName: "Taibei" } }) },
        };
        return new Promise(resolve => {
            sandbox.$done = resolve;
            const bindings = "const $request = request;" + (side === "response" ? "const $response=response;" : "");
            vm.runInNewContext(bindings + "\n" + code, sandbox, { timeout: 1500 });
        });
    };
    const request = await run("request");
    const response = await run("response");
    assert.equal(new URL(request.url).searchParams.get("country"), "TW");
    assert.equal(JSON.parse(response.body).locationInfo.primaryName, "Taipei");
});

test("CWA rejects a previous year's month-only observation when a file timestamp is available", async () => {
    handler = (req, cb) => cb(null, { status: 200, headers: { "last-modified": "Sun, 14 Dec 2025 07:00:00 GMT" } }, current);
    const input = { status: 200, headers: { "Content-Type": "application/json", ETag: "apple" }, body: JSON.stringify({ currentWeather: root().currentWeather }) };
    assert.equal(await Response(req("currentWeather"), input), input);
    assert.equal(calls.length, 1);
});
