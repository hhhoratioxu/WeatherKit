import test from "node:test";
import assert from "node:assert/strict";
import { decode, defaults, fixture, moduleText, suite } from "./fixtures.mjs";
import { run } from "./node.mjs";
import { mergeSeries } from "../src/forecast.mjs";

test("module uses six pinned Surge hooks; no new MITM hosts or global WeatherKit hooks", () => {
    const hooks = moduleText.split("\n").filter(s => s.includes("WeatherKit.api."));
    assert.equal(hooks.length, 6);
    assert.equal(hooks.filter(x => x.includes("binary-body-mode=1")).length, 2);
    for (const hook of hooks) {
        const type = hook.includes("type=http-request") ? "request" : "response";
        const version = moduleText.match(/#!version = (.+)/)[1];
        assert.ok(hook.includes("https://github.com/hhhoratioxu/WeatherKit/releases/download/v" + version + "/" + type + ".surge.bundle.js,"));
        assert.ok(hook.includes('Storage="{{{Storage}}}"'));
    }
    assert.equal(defaults.Storage, "PersistentStore");
    assert.match(moduleText, /默认使用 PersistentStore/);
    assert.doesNotMatch(moduleText, /默认优先使用模块参数/);
    assert.equal(defaults.LogLevel, "WARN");
    assert.match(moduleText, /^hostname = %APPEND% weatherkit\.apple\.com, nsringo\.github\.io$/m);
});

test("only the matching rows change; keep Apple's nested fields and object identity elsewhere", () => {
    const apple = [{ forecastStart: 1 }, { forecastStart: 5, daytimeForecast: { keep: 1 } }, { forecastStart: 8 }];
    const before = structuredClone(apple);
    const result = mergeSeries(apple, [{ forecastStart: 2 }, { forecastStart: 5, daytimeForecast: { temperature: 23 } }]);
    assert.equal(result[0], apple[0]);
    assert.equal(result[2], apple[2]);
    assert.deepEqual(result[1].daytimeForecast, { keep: 1, temperature: 23 });
    assert.deepEqual(apple, before);
    assert.equal(mergeSeries(apple, [{ forecastStart: 6 }]), undefined);
    assert.equal(mergeSeries(apple, []), undefined);
});

for (const f of suite()) {
    test(f.name, async () => {
        const out = await run(f);
        assert.equal(out.emptyProviderKey, false);
        assert.equal(out.writes, 0);
        assert.equal(out.notices, 0);
        assert.doesNotMatch(out.logs, /WK_PRIVATE|31\.25|121\.5|RangeError|TypeError|https?:/);
        if (f.request) {
            assert.equal(out.status, 200);
            if (f.name === "request-legend") assert.ok(out.bytes.length > 100);
            else assert.deepEqual(out.calls, ["unavailable"]);
            return;
        }
        const type = f.name.split("-").at(-1);
        const unchanged = /^(empty|invalid)-/.test(f.name) || (!f.name.startsWith("aq-") && ["offset", "disabled", "outside", "existing", "offline"].includes(type));
        assert.equal(out.passthrough, unchanged);
        if (unchanged) {
            assert.equal(out.bytes, f.mode === "absent" ? "" : f.bytes);
            assert.deepEqual(out.headers, f.headers);
            assert.deepEqual(out.calls, ["offset", "offline"].includes(type) ? ["daily", "hourly"] : []);
            if (f.name.startsWith("empty-")) assert.equal(out.logs, "");
            return;
        }
        assert.deepEqual(out.headers, {
            "Content-Type": f.headers["Content-Type"],
            "x-keep": "yes",
            "Cache-Control": "no-store",
        });
        const value = decode(f, out.bytes);
        if (f.name === "availability") {
            assert.ok(value.includes("custom") && value.includes("forecastHourly"));
            return;
        }
        if (f.format === "json") {
            assert.deepEqual(value.unknownRoot, { keep: true });
            assert.deepEqual(value.forecastPeriodic, { series: [] });
            if (f.mode !== "text") assert.equal(out.wire, "Uint8Array");
        }
        if (f.names.includes("airQuality")) {
            const scale = f.saved ? ({ Argument: "EPA_NowCast", database: "EU.EAQI" }[type] ?? "UBA") : "EPA_NowCast";
            assert.equal(value.airQuality.scale, scale);
            if (scale === "EPA_NowCast") assert.equal(value.airQuality.index, 66);
        }
        if (f.names.includes("currentWeather")) assert.equal(value.currentWeather.temperature, 27);
        if (f.names.includes("forecastNextHour")) {
            assert.ok(value.forecastNextHour.minutes.length > 0);
            assert.deepEqual(out.calls, ["minutely"]);
        }
        if (["match", "mixed"].includes(type)) {
            assert.equal(value.forecastHourly.hours.length, 96);
            assert.equal(value.forecastDaily.days.length, 11);
            assert.equal(value.forecastHourly.hours[0].temperature, 26);
            assert.equal(value.forecastDaily.days[0].temperatureMax, 30);
            assert.deepEqual(out.calls, type === "match" ? ["daily", "hourly"] : ["daily", "hourly", "realtime"]);
        }
    });
}

for (const level of ["ALL", "DEBUG", "INFO", "WARN", "ERROR", "OFF"]) {
    test("allowlisted diagnostics at " + level, async () => {
        const f = { ...fixture("json", "aq", { LogLevel: level, Storage: "Argument" }), saved: true };
        for (const request of [false, true]) {
            const value = await run({ ...f, request }, true);
            assert.doesNotMatch(value.logs, /WK_PRIVATE|31\.25|121\.5|\bToken\b|https?:/);
            if (request || ["WARN", "ERROR", "OFF"].includes(level)) assert.equal(value.logs, "");
            else assert.match(value.logs, /空气质量 · 美国标准/);
        }
    });
}
for (const f of suite().filter(f => f.name.startsWith("stored-json-"))) {
    test("WebView local argument binding · " + f.name, async () => {
        const result = await run(f, true);
        const expected = f.name.endsWith("-Argument") ? "EPA_NowCast" : f.name.endsWith("-database") ? "EU.EAQI" : "UBA";
        assert.equal(decode(f, result.bytes).airQuality.scale, expected);
    });
}
test("treat malformed input, errors, partial content, and HEAD as pass-through", async () => {
    const f = fixture("json", "aq");
    for (const extra of [{ status: 304 }, { status: 206 }, { status: 503 }, { method: "HEAD" }, { bytes: "" }, { bytes: "W10=" }, { headers: { "Content-Type": "text/html" } }, { url: f.url.replace("weatherkit.apple.com", "example.org") }]) {
        const result = await run({ ...f, ...extra });
        assert.ok(result.passthrough);
        assert.deepEqual(result.calls, []);
    }
});
test("one provider failure does not discard other products", async () => {
    const f = fixture("v3", "mixed");
    delete f.providers.hourly;
    const result = await run(f);
    const output = decode(f, result.bytes);
    assert.equal(output.airQuality.scale, "EPA_NowCast");
    assert.equal(output.forecastHourly.hours[0].temperature, 20);
    assert.equal(output.forecastDaily.days[0].temperatureMax, 30);
});
