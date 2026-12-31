import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { edgeCases, requestCases } from "./edge.mjs";
import { decode, fixture } from "./fixtures.mjs";
import { run } from "./node.mjs";

for (const f of edgeCases()) {
    test(f.name, async () => {
        const name = f.name.split("-edge-")[1];
        const out = await run(f, true);
        assert.equal(out.writes + out.notices, 0);
        assert.doesNotMatch(out.logs, /WK_PRIVATE|31\.25|121\.5|https?:|TypeError|RangeError/);
        const keep = () => {
            assert.equal(out.passthrough, true);
            assert.equal(out.bytes === f.bytes, true);
            assert.deepEqual(out.headers, f.headers);
            assert.doesNotMatch(out.logs, /已使用|已更新/);
        };
        const body = decode(f, out.bytes);
        if (name === "aq-typo" || name === "bad-source") {
            keep();
            assert.match(out.logs, /无效|不支持/);
            assert.deepEqual(out.calls, []);
        } else if (name.startsWith("aq-")) {
            const aq = body.airQuality;
            assert.equal(aq.index, name === "aq-positive" ? 2 : 0);
            assert.equal(aq.categoryIndex, 1);
            assert.equal(aq.scale, name === "aq-us" ? "EPA_NowCast" : name === "aq-eu" ? "EU.EAQI" : "HJ6332012");
            assert.match(out.logs, /模块参数/);
        } else if (name.startsWith("shared-")) {
            const partial = name === "shared-partial";
            assert.deepEqual(out.calls, partial ? ["hourly", "unavailable"] : ["realtime"]);
            if (name.endsWith("-offline")) return keep();
            if (partial) {
                assert.equal(body.forecastHourly.hours[0].temperature, 26);
                assert.equal(body.airQuality.index, 40);
                assert.equal(body.currentWeather?.temperature, decode(f, f.bytes).currentWeather?.temperature);
            } else {
                assert.equal(body.currentWeather.temperature, 27);
                assert.equal(body.airQuality.index, name === "shared-full" ? 20 : 24);
            }
        } else {
            const skip = ["apple-only", "disabled", "apple-dry", "apple-empty", "q-outside"].includes(name);
            assert.deepEqual(out.calls, skip ? [] : [name.startsWith("q-") ? "5m" : "minutely"]);
            if (["fresh", "dry", "unavailable", "bad-tail", "q-ok"].includes(name)) {
                const value = body.forecastNextHour;
                assert.equal(out.passthrough, false);
                assert.equal(value.minutes.length, 85);
                assert.equal(value.metadata.temporarilyUnavailable, false);
                assert.ok(value.minutes.at(-1).startTime * 1000 > f.time);
                assert.ok(value.minutes.every(m => Number.isFinite(m.precipitationIntensity) && m.precipitationIntensity >= 0));
                assert.equal(value.minutes[0].precipitationIntensity === 0, name === "dry");
                assert.match(out.logs, name === "q-ok" ? /已使用和风/ : /已使用彩云/);
            } else {
                keep();
                if (name.endsWith("stale")) assert.match(out.logs, /过期/);
            }
        }
    });
}

for (const [storage, origin] of [
    ["Argument", "模块参数"],
    ["PersistentStore", "偏好面板"],
    ["database", "内置默认"],
]) {
    test("effective AQ source " + storage, async () => {
        const f = fixture("json", "aq", { Storage: storage, LogLevel: "INFO" });
        f.saved = true;
        const out = await run(f, true);
        // database mode uses the built-in WARN log level.
        if (storage === "database") assert.equal(out.logs, "");
        else assert.ok(out.logs.includes(origin), out.logs);
    });
}

test("report mismatched time without naming a provider as applied", async () => {
    const out = await run(fixture("v3", "offset", { LogLevel: "INFO" }));
    assert.match(out.logs, /时间不匹配/);
    assert.doesNotMatch(out.logs, /已使用/);
});

for (const f of requestCases()) {
    test(f.name, async () => {
        const out = await run(f, true);
        const result = decode(f, out.bytes);
        assert.equal(out.status, 200);
        assert.doesNotMatch(out.logs, /WK_PRIVATE|https?:|31\.25|121\.5/);
        if (f.name.startsWith("legend-")) assert.equal(result.name, f.name.slice(7));
        else {
            assert.equal(result.length, 1);
            assert.match(JSON.stringify(result[0]), /大风/);
            assert.equal(out.calls.length, 1);
        }
    });
}

for (const version of ["v2", "v3"]) {
    test(version + " only announces compiled products", async () => {
        const f = fixture(version, "match", { LogLevel: "INFO" });
        const payload = JSON.parse(f.providers.hourly);
        payload.result.hourly.temperature[1].value = "invalid";
        f.providers.hourly = JSON.stringify(payload);
        const out = await run(f, true);
        const body = decode(f, out.bytes);
        assert.equal(body.forecastHourly.hours[1].temperature, 20);
        assert.equal(body.forecastDaily.days[0].temperatureMax, 30);
        assert.match(out.logs, /小时预报 · 编码失败，沿用 Apple/);
        assert.match(out.logs, /每日预报 · 已使用彩云天气/);
        assert.doesNotMatch(out.logs, /小时预报 · 已使用/);
    });
}

test("invalid whitespace credential warns without affecting empty default tokens", async () => {
    const out = await run(fixture("json", "current", { "API.ColorfulClouds.Token": "  ", LogLevel: "INFO" }));
    assert.equal(out.passthrough, true);
    assert.deepEqual(out.calls, []);
    assert.match(out.logs, /缺少数据源凭据/);
});

test("realtime sharing does not survive a new script invocation", async () => {
    const f = edgeCases().find(item => item.name === "json-edge-shared-three");
    const results = await Promise.all([run(f), run({ ...f, offline: true })]);
    for (const r of results) assert.deepEqual(r.calls, ["realtime"]);
    assert.equal(results[0].passthrough, false);
    assert.equal(results[1].passthrough, true);
});

test("WK3 AQ rewrite preserves the full original arena with eight opaque roots", async () => {
    const f = fixture("v3", "aq", { "AirQuality.Calculate.Algorithm": "EU_EAQI" });
    const input = readFileSync("tests/fixtures/wk3-aq.synthetic.bin");
    f.argument += '&AirQuality.Current.Index.Replace="EPA_NowCast"';
    f.bytes = input.toString("base64");
    f.headers["Content-Length"] = String(input.length);
    const out = await run(f, true);
    assert.equal(out.passthrough, false);
    assert.equal(decode(f, out.bytes).airQuality.scale, "EU.EAQI");
    assert.equal(decode(f, out.bytes).airQuality.index, 17);
    assert.ok(Buffer.from(out.bytes, "base64").includes(input));
});
