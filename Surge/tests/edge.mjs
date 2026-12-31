import { argument, decode, fixture } from "./fixtures.mjs";

const WeatherKit = (await import("../../src/class/WeatherKit.mjs")).default;
const alg = "AirQuality.Calculate.Algorithm";
const draft = "WAQI_InstantCast_CN_25_DRAFT";

function setBody(f, body) {
    const data = f.format === "json" ? Buffer.from(JSON.stringify(body)) : Buffer.from(WeatherKit.getProcessor(f.format).encode(undefined, body));
    f.bytes = data.toString("base64");
    f.headers["Content-Length"] = String(data.length);
}

// Use the same fixed time, Apple payloads and offline providers on every host.
export function edge(format, scenario) {
    const options = { LogLevel: "INFO" };
    const original = fixture("json", "mixed");
    const { currentWeather, airQuality } = decode(original, original.bytes);
    const metadata = { ...airQuality.metadata };
    let f;
    if (scenario.startsWith("aq-")) {
        options[alg] = scenario === "aq-us" ? "WAQI_InstantCast_US" : scenario === "aq-eu" ? "EU_EAQI" : scenario === "aq-typo" ? "WK_PRIVATE_BAD" : draft;
        f = fixture(format, "aq", options);
        airQuality.pollutants[0].amount = scenario === "aq-positive" ? 1 : 0;
        setBody(f, { airQuality });
    } else if (scenario.startsWith("shared-")) {
        f = fixture(format, "mixed");
        const body = { currentWeather, airQuality };
        if (scenario !== "shared-full") airQuality.pollutants = [];
        if (scenario.startsWith("shared-three")) {
            const realtime = JSON.parse(f.providers.realtime);
            realtime.result.alert = { status: "ok", content: [{ code: "0501", pubtimestamp: f.time / 1000, title: "测试气象台发布大风蓝色预警", description: "测试大风预警" }] };
            f.providers.realtime = JSON.stringify(realtime);
            options["WeatherAlerts.Provider"] = "ColorfulClouds";
            body.weatherAlerts = { metadata: { ...metadata, providerName: "国家预警信息发布中心" }, alerts: [] };
        }
        if (scenario.endsWith("-offline")) f.offline = true;
        if (scenario === "shared-partial") {
            body.forecastHourly = decode(original, original.bytes).forecastHourly;
            f.providers.realtime = undefined;
        }
        f.names = Object.keys(body);
        options.DataSets = f.names.join(",");
        f.url = f.url.replace(/dataSets=[^&]+/, "dataSets=" + options.DataSets);
        f.argument = argument(options);
        setBody(f, body);
    } else {
        if (scenario.startsWith("q-")) options["NextHour.Provider"] = "QWeather";
        if (scenario === "apple-only") options["NextHour.Provider"] = "WeatherKit";
        if (scenario === "disabled") options.DataSets = "airQuality";
        if (scenario === "bad-source") options["NextHour.Provider"] = "WK_PRIVATE_BAD";
        f = fixture(format, "missing", options);
        const sec = f.time / 1000;
        const c = JSON.parse(f.providers.minutely);
        const series = c.result.minutely.precipitation_2h;
        if (scenario === "stale") c.server_time -= 10800;
        if (scenario === "no-time") c.server_time = undefined;
        if (scenario === "empty") series.length = 0;
        if (scenario === "nulls") series.fill(null);
        if (scenario === "negative") series[3] = -1;
        if (scenario === "dry") series.fill(0);
        if (scenario === "probability") c.result.minutely.probability[0] = 3;
        if (scenario === "bad-tail") series[90] = null;
        if (scenario === "http-error") f.httpStatus = 503;
        if (scenario === "invalid-body") f.providers.minutely = "{";
        else f.providers.minutely = JSON.stringify(c);
        if (scenario.startsWith("q-")) {
            const t = f.time - (scenario === "q-stale" ? 10800000 : 0);
            const minutely = Array.from({ length: 24 }, (_, i) => ({ fxTime: new Date(t + i * 300000).toISOString(), precip: "0.1", type: "rain" }));
            if (scenario === "q-invalid") minutely[0].precip = "0.1junk";
            if (scenario === "q-gap") minutely[2].fxTime = minutely[1].fxTime;
            f.providers["5m"] = JSON.stringify({ code: "200", updateTime: new Date(t).toISOString(), minutely, summary: "阵雨" });
            if (scenario === "q-outside") f.url = f.url.replace("country=CN", "country=US");
        }
        if (["unavailable", "unavailable-offline", "apple-only", "disabled", "apple-dry", "apple-empty", "unavailable-stale"].includes(scenario)) {
            metadata.temporarilyUnavailable = !scenario.startsWith("apple-") || scenario === "apple-only";
            const minutes = scenario === "apple-dry" ? Array.from({ length: 60 }, (_, i) => ({ startTime: sec + i * 60, precipitationIntensity: 0, precipitationChance: 0 })) : [];
            setBody(f, { forecastNextHour: { metadata, minutes, summary: [] } });
            f.offline = scenario === "unavailable-offline";
            if (scenario === "unavailable-stale") f.providers.minutely = edge(format, "stale").providers.minutely;
        }
    }
    f.name = format + "-edge-" + scenario;
    return f;
}

export const scenarios = [
    "fresh",
    "stale",
    "no-time",
    "empty",
    "nulls",
    "negative",
    "dry",
    "probability",
    "bad-tail",
    "invalid-body",
    "http-error",
    "unavailable",
    "unavailable-offline",
    "unavailable-stale",
    "apple-dry",
    "apple-empty",
    "apple-only",
    "disabled",
    "bad-source",
    "q-ok",
    "q-stale",
    "q-invalid",
    "q-gap",
    "q-outside",
    "aq-zero",
    "aq-positive",
    "aq-us",
    "aq-eu",
    "aq-typo",
    "shared-empty",
    "shared-full",
    "shared-three",
    "shared-three-offline",
    "shared-offline",
    "shared-partial",
];

export function edgeCases() {
    return ["json", "v2", "v3"].flatMap(format => scenarios.map(name => edge(format, name)));
}

export function requestCases() {
    const items = [];
    for (const scale of ["HK.AQHI", "CN.AQHI"]) {
        const f = fixture("json", "aq", { LogLevel: "INFO" });
        f.request = true;
        f.name = "legend-" + scale;
        f.url = "https://weatherkit.apple.com/api/v1/airQualityScale/zh-Hans/" + scale + ".2604";
        items.push(f);
    }
    for (const provider of ["QWeather", "QWeatherWeb", "ColorfulClouds"]) {
        const f = fixture("json", "current", { "WeatherAlerts.Provider": provider, LogLevel: "INFO" });
        f.request = true;
        f.name = "details-" + provider;
        const id = provider === "QWeatherWeb" ? "test-101010200" : "31.25,121.5";
        f.url = "https://weatherkit.apple.com/api/v1/weatherAlerts?lang=zh-CN&ids=" + id;
        const clouds = JSON.parse(f.providers.realtime);
        clouds.result.alert = {
            status: "ok",
            content: [
                {
                    code: "0501",
                    pubtimestamp: f.time / 1000,
                    adcode: "110108",
                    alertId: "test",
                    source: "测试气象台",
                    title: "测试气象台发布大风蓝色预警",
                    description: "测试大风预警",
                    location: "测试区",
                },
            ],
        };
        f.providers.realtime = JSON.stringify(clouds);
        f.providers["121.5"] = JSON.stringify({
            metadata: { attributions: ["测试气象台"] },
            alerts: [{ id: "test", areaName: "测试区", senderName: "测试气象台", issuedTime: new Date(f.time).toISOString(), eventType: { name: "大风", code: "1009" }, severity: "severe", headline: "测试气象台发布大风预警", description: "测试大风预警" }],
        });
        f.providers["test-101010200.html"] =
            '<html><body><h1 class="c-submenu__location">测试区</h1><div class="c-city-warning-events warning--orange"><h3>测试气象台发布大风橙色预警信号。</h3><p>发布日期：2026-11-14T00:00:00+08:00</p><p class="warning-events__txt">测试大风预警。</p></div><div class="c-city-warning-around"></div></body></html>';
        items.push(f);
    }
    return items;
}
