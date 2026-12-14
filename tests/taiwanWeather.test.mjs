import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test, { beforeEach } from "node:test";
import { ByteBuffer } from "flatbuffers";

globalThis.$environment = { "surge-version": "test" };
globalThis.$persistentStore = { read: () => null, write: () => true };
globalThis.$argument = {};
const [{ Request }, { Request: requestDev }, { Response }, { Response: responseDev }, { default: WK2 }, { default: WK3 }] = await Promise.all([
    import("../src/process/Request.mjs"),
    import("../src/process/Request.dev.mjs"),
    import("../src/process/Response.mjs"),
    import("../src/process/Response.dev.mjs"),
    import("../src/class/WeatherKit2.mjs"),
    import("../src/class/WeatherKit3.mjs"),
]);

const host = "https://weatherkit.apple.com/api/";
const core = "v3/weather/en-GB/25.04/121.56";
const query = "timezone=Asia/Shanghai&dataSets=currentWeather,forecastDaily,weatherAlerts&country=CN&custom=one%20two%2Bthree";
const original = { Accept: "application/vnd.apple.flatbuffer", "if-NONE-match": "stale", "If-Modified-Since": "old", "X-Other": "retained" };
const request = (path = core, queryString = query) => ({ url: host + path + "?" + queryString, method: "GET", headers: { ...original } });
let calls;
beforeEach(() => {
    calls = 0;
    globalThis.$argument = { Storage: "Argument", LogLevel: "OFF", Weather: { Mode: "Replace", Taiwan: "Local", Provider: "ColorfulClouds", Replace: ["CN"] }, AirQuality: { Regions: "CN:US" } };
    globalThis.$httpClient = {
        get: (_req, cb) => {
            calls++;
            cb("offline", { status: 503, headers: {} }, "");
        },
    };
});
test("Taipei observed availability and weather shapes route to TW and Asia/Taipei without changing other parameters", async () => {
    for (const handler of [Request, requestDev]) {
        for (const version of [2, 3]) {
            const path = core.replace("v3", "v" + version);
            const req = request(path);
            const { $request: out } = await handler(req);
            assert.equal(out.url, host + path + "?" + query.replace("CN", "TW").replace("Shanghai", "Taipei"));
            assert.deepEqual(out.headers, { Accept: original.Accept, "X-Other": "retained" });
            const again = await handler({ ...out, headers: { ...original } });
            assert.deepEqual(again.$request, { ...out, headers: original });
        }
        const r = await handler(request("v1/availability/25.04/121.56", "country=CN"));
        assert.equal(r.$request.url, host + "v1/availability/25.04/121.56?country=TW");
        assert.equal(calls, 0);
    }
});

test("include Taipei, Taichung, Tainan, Kaohsiung, Hualien, Kinmen and Penghu, including missing country", async () => {
    for (const location of ["25.04/121.56", "24.1477/120.6736", "22.9997/120.227", "22.6273/120.3014", "23.991/121.601", "24.434/118.32", "23.568/119.566"]) {
        const req = request("v3/weather/zh-Hans-CN/" + location, "dataSets=currentWeather&timezone=Asia%2FShanghai");
        const url = new URL((await Request(req)).$request.url);
        assert.equal(url.searchParams.get("country"), "TW", location);
        assert.equal(url.searchParams.get("timezone"), "Asia/Taipei", location);
        assert.ok(url.pathname.endsWith(location));
    }
});
test("preserve Shanghai, Xiamen, Fuzhou, nearby sea, malformed requests, other countries and opt-outs", async () => {
    for (const r of [
        ...["31.23/121.47", "24.4798/118.0894", "26.0745/119.2965", "23.9/119.8", "25.04/121.56/more"].map(loc => request("v3/weather/zh-Hans-CN/" + loc)),
        request(core, query + "&country=TW"),
        request(core, query + "&timezone=Asia/Taipei"),
        request(core, query.replace("CN", "JP")),
        { ...request(), method: "POST" },
        { ...request(), url: request().url.replace("weatherkit.apple.com", "weatherkit.apple.com.invalid") },
    ]) {
        const input = structuredClone(r);
        const result = await Request(input);
        assert.deepEqual(result.$request, r);
    }
    for (const weather of [{ Taiwan: "Off" }, { Taiwan: "Local", Mode: "Apple" }]) {
        $argument.Weather = weather;
        assert.deepEqual((await Request(request())).$request, request());
    }
});

const metadata = { providerName: "Apple", sourceType: "MODELED", temporarilyUnavailable: false, readTime: 1800000000 };
const locationInfo = { metadata, primaryName: "Taibei", preciseName: "台北市，中国台湾省", secondaryName: "Taiwan China", countryCode: "CN", timeZone: "Asia/Shanghai" };
for (const [name, codec] of [
    ["WK3 JSON", null],
    ["WK2", WK2],
    ["WK3", WK3],
]) {
    const run = async (handler, root, sets, opts = {}) => {
        const req = request(core.replace("v3", codec === WK2 ? "v2" : "v3"), "timezone=Asia/Taipei&country=" + (opts.country ?? "TW") + "&dataSets=" + sets);
        globalThis.$request = req;
        const input = codec ? codec.encode(undefined, root) : JSON.stringify({ ...root, unrelated: "Taiwan China" }, null, 2);
        const headers = { "Content-Type": codec ? "application/vnd.apple.flatbuffer" : "application/json", ETag: "test", "Content-Length": String(input.length) };
        const out = await handler(req, { status: opts.status ?? 200, headers: { ...headers }, body: input.slice() });
        return { out, headers, input, parse: () => (codec ? codec.decode(new ByteBuffer(out.body), Object.keys(root)) : JSON.parse(out.body)) };
    };
    test(name + " keeps local weather, air quality, minutes and official alert data even if the host forwards the original CN URL", async () => {
        const body = { currentWeather: { metadata, temperature: 18.5 }, forecastHourly: { metadata, hours: [{ forecastStart: 1800000000, temperature: 20 }] } };
        for (const country of ["TW", "CN"]) {
            for (const handler of [Response, responseDev]) {
                const { input, out, headers } = await run(handler, body, "currentWeather,forecastHourly,forecastNextHour,weatherAlerts,airQuality", { country });
                assert.deepEqual(out.body, input);
                assert.deepEqual(out.headers, headers);
                assert.equal(calls, 0);
            }
        }
    });
    test(name + " only corrects existing location fields, preserving weather and unrelated text", async () => {
        const body = { locationInfo, currentWeather: { metadata, temperature: 18.5 } };
        for (const handler of [Response, responseDev]) {
            const { out, parse } = await run(handler, body, "currentWeather,locationInfo");
            const result = parse();
            assert.equal(result.locationInfo.countryCode, "TW");
            assert.equal(result.locationInfo.timeZone, "Asia/Taipei");
            assert.equal(result.locationInfo.primaryName, "Taipei");
            assert.equal(result.locationInfo.preciseName, "台北市，台湾");
            if (codec !== WK2) assert.equal(result.locationInfo.secondaryName, "Taiwan");
            if (!codec) assert.equal(result.unrelated, "Taiwan China");
            assert.equal(result.currentWeather.temperature, 18.5);
            assert.equal(out.headers.ETag, undefined);
            assert.equal(out.headers["Cache-Control"], "no-store");
        }
    });
    test(name + " leaves unrequested, missing, already correct and 304 data unchanged", async () => {
        for (const [root, selected, status] of [
            [{ locationInfo }, "currentWeather", 200],
            [{ locationInfo }, "locationInfo", 304],
            [{ locationInfo: { ...locationInfo, preciseName: "台北", primaryName: "台北市", secondaryName: "台湾", countryCode: "TW", timeZone: "Asia/Taipei" } }, "locationInfo", 200],
            [{ currentWeather: { metadata, temperature: 22 } }, "locationInfo,currentWeather", 200],
        ]) {
            const { input, out, headers } = await run(Response, root, selected, { status });
            assert.deepEqual(out.body, input);
            assert.deepEqual(out.headers, headers);
        }
    });
}

test("compiled Surge request hook is narrow, supports availability and never matches Shanghai", { skip: !existsSync(new URL("../dist/iRingo.WeatherKit.sgmodule", import.meta.url)) }, () => {
    const module = readFileSync(new URL("../dist/iRingo.WeatherKit.sgmodule", import.meta.url), "utf8");
    const line = module.split("\n").find(s => s.includes("Taiwan.request = "));
    assert.ok(line);
    const pattern = new RegExp(line.match(/pattern=([^,]+)/)[1].replaceAll('"', ""));
    for (const path of [core, core.replace("v3", "v2"), "v1/availability/25.04/121.56"]) assert.match(request(path).url, pattern);
    for (const path of ["v3/weather/zh/31.23/121.47", "v1/airQualityScale/en-GB/US", "v1/weatherAlerts"]) assert.doesNotMatch(request(path).url, pattern);
    assert.ok(line.includes("type=http-request"));
    assert.ok(line.includes('Weather.Taiwan="{{{Weather.Taiwan}}}"'));
});
test("localized administrative labels with no spaces, and the English search-style title, change only in locationInfo", async () => {
    const { localPlace } = await import("../src/function/taiwanWeather.mjs");
    for (const [from, to] of [
        ["Taibei, Taiwan China", "Taipei, Taiwan"],
        ["中国台湾省台北市", "台湾台北市"],
        ["中國臺灣省臺中市", "臺灣臺中市"],
        ["Taiwan, Province of China", "Taiwan"],
        ["Taiwan, China", "Taiwan"],
        ["台北市", "台北市"],
    ]) {
        const original = { primaryName: from, metadata: { providerName: from } };
        const output = localPlace(original);
        assert.equal(output.primaryName, to);
        assert.equal(output.metadata.providerName, from);
        assert.equal(original.primaryName, from);
    }
});
test("TW malformed binary, invalid JSON bytes, overflow and partial content fall back to the original response", async () => {
    for (const [type, bodyBytes, status] of [
        ["application/vnd.apple.flatbuffer", new Uint8Array([1, 3]), 200],
        ["application/json", new Uint8Array([0xff, 0x02]), 200],
        ["application/json", new Uint8Array(4 * 1024 * 1024 + 1), 200],
        ["application/json", new TextEncoder().encode(JSON.stringify({ locationInfo })), 206],
    ]) {
        const input = { status, headers: { "Content-Type": type, ETag: "untouched" }, bodyBytes };
        const out = await Response(request(core, "country=CN&dataSets=locationInfo"), input);
        assert.equal(out, input);
        assert.equal(out.headers.ETag, "untouched");
    }
});

test("oversized TW FlatBuffer with a valid location stays byte-identical", async () => {
    const bytes = new Uint8Array(4 * 1024 * 1024 + 1);
    bytes.set(WK3.encode(undefined, { locationInfo }));
    const input = { status: 200, headers: { "Content-Type": "application/vnd.apple.flatbuffer", ETag: "untouched" }, bodyBytes: bytes };
    const out = await Response(request(core, "country=CN&dataSets=locationInfo"), input);
    assert.equal(out, input);
    assert.equal(out.headers.ETag, "untouched");
});
test("Taiwan never enters mainland provider fallback if routing cannot rewrite the query", async () => {
    for (const [path, q] of [
        [core, query + "&signature=test"],
        [core, query + "&country=CN"],
        [core, query.replace("Asia/Shanghai", "GMT%2B8")],
        [core.replace("en-GB", "en_GB"), query],
        [core + "/", query],
    ]) {
        const req = request(path, q);
        const input = { status: 200, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentWeather: { metadata, temperature: 18 } }) };
        for (const handle of [Response, responseDev]) {
            const out = await handle(req, input);
            assert.equal(out.body, input.body);
            assert.equal(calls, 0);
        }
    }
});
test("CWA also routes Taiwan weather and availability, preserves Accept and supports iOS argument case", async () => {
    for (const Taiwan of ["CWA", "cwa", "LOCAL", " local "]) {
        $argument.Weather.Taiwan = Taiwan;
        for (const path of [core, "v1/availability/25.04/121.56"]) {
            const r = await Request(request(path, "country=CN"));
            assert.equal(new URL(r.$request.url).searchParams.get("country"), "TW");
            assert.equal(r.$request.headers.Accept, original.Accept);
        }
    }
});
