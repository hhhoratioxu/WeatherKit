import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { ByteBuffer } from "flatbuffers";

globalThis.$environment = { "surge-version": "test" };
globalThis.$argument = {};
const [{ rainEvent, inCommuteWindow, notifyCommute }, { Response }, { Response: dev }, { default: WK2 }, { default: WK3 }] = await Promise.all([
    import("../src/function/commuteRain.mjs"),
    import("../src/process/Response.mjs"),
    import("../src/process/Response.dev.mjs"),
    import("../src/class/WeatherKit2.mjs"),
    import("../src/class/WeatherKit3.mjs"),
]);

const now = 1800000000;
const area = { latitude: "31.25321", longitude: "121.53647" };
const enabled = { Commute: "All", CommuteArea: "All" };
const items = ["forecastNextHour"];
const notices = [];
const store = new Map();
let calls;
beforeEach(t => {
    t.mock.method(Date, "now", () => now * 1000);
    notices.length = 0;
    calls = 0;
    store.clear();
    globalThis.$persistentStore = {
        read: key => store.get(key) ?? null,
        write: (s, key) => {
            store.set(key, s);
            return true;
        },
    };
    globalThis.$notification = { post: (...args) => notices.push(args) };
    globalThis.$httpClient = {
        get: (_req, cb) => {
            calls++;
            cb(
                null,
                { status: 200, headers: {} },
                JSON.stringify({
                    status: "ok",
                    server_time: now,
                    location: [31.25, 121.5],
                    result: {
                        minutely: {
                            status: "ok",
                            description: "未来一小时有小雨",
                            probability: [0.8, 0.8, 0, 0],
                            precipitation_2h: Array.from({ length: 120 }, (_, i) => (i >= 4 && i < 20 ? 1.5 : 0)),
                        },
                    },
                }),
            );
        },
    };
});

function rain(values = [0, 0, 1, 1, 0], type = "RAIN") {
    return {
        metadata: { providerName: "Apple", sourceType: "MODELED", readTime: now, expireTime: now + 600, temporarilyUnavailable: false },
        forecastStart: now,
        forecastEnd: now + values.length * 60,
        condition: [],
        minutes: values.map((value, i) => ({ startTime: now + i * 60, precipitationIntensity: value, perceivedPrecipitationIntensity: value, precipitationChance: 80 })),
        summary: [{ startTime: now, endTime: 0, condition: type, precipitationChance: 80, precipitationIntensity: 1 }],
    };
}

test("daily commute windows include start, exclude end, support midnight and pause on invalid input", () => {
    const date = (h, m = 0) => new Date(2026, 11, 14, h, m);
    const windows = "07:00-09:00|17:00-19:00";
    assert.ok(inCommuteWindow(windows, date(7)));
    assert.ok(!inCommuteWindow(windows, date(9)));
    assert.ok(inCommuteWindow(windows, date(18, 59)));
    assert.ok(inCommuteWindow("22:30-00:45", date(0, 15)));
    assert.ok(!inCommuteWindow("22:30-00:45", date(12)));
    assert.ok(inCommuteWindow("", date(12)));
    for (const invalid of ["x", "07:00-07:00", "06:00-10:00|25:00-26:00", "24:00-12:00"]) assert.ok(!inCommuteWindow(invalid, date(7)));
});

test("start, end, heavy priority, heavy-only and 30-minute boundary", () => {
    for (const [values, kind, minutes] of [
        [[0, 0, 1, 1, 0], "start", 2],
        [[1, 1, 0, 0], "end", 2],
        [[0, 1, 3, 0], "heavy", 2],
        [[3, 1, 1], "heavy", 0],
        [[...Array(30).fill(0), 1], "start", 30],
    ]) {
        const forecast = rain(values);
        const event = rainEvent(forecast, now, "All");
        assert.equal(event.kind, kind);
        assert.equal(event.at, now + 60 * minutes);
        assert.equal(rainEvent(forecast, now, "Heavy")?.kind, kind === "heavy" ? "heavy" : undefined);
        assert.equal(rainEvent(forecast, now, "Off"), undefined);
    }
});
test("ignore dry, unlabeled, mixed, snow, stale, malformed, gapped, late and unending forecasts", () => {
    const native = rain();
    for (const data of [
        undefined,
        {},
        rain([0, 0]),
        rain([1, 1, 1]),
        rain([...Array(31).fill(0), 1]),
        rain([0, 1], "SNOW"),
        rain([0, 1], ["RAIN", "HAIL"]),
        rain([0, null, 1]),
        rain([0, -1, 1]),
        { ...native, summary: [] },
        { ...native, metadata: { temporarilyUnavailable: true } },
        { ...native, metadata: { expireTime: now } },
        { ...native, minutes: native.minutes.slice(1) },
        { ...native, minutes: [native.minutes[0], ...native.minutes.slice(2)] },
    ])
        assert.equal(rainEvent(data, now, "All"), undefined);
    assert.equal(rainEvent(native, now + 500, "All"), undefined);
});
test("do not notify twice for a shifted forecast in the same grid, allow an escalation and a later stop", () => {
    const send = (values, coords = area) => notifyCommute(enabled, coords, items, () => rain(values));
    send([0, 0, 1, 1, 0]);
    send([0, 1, 1, 0], { ...area, latitude: "31.25325" });
    assert.equal(notices.length, 1);
    send([0, 1, 3, 0]);
    send([0, 1, 3, 0]);
    send([1, 1, 0]);
    send([1, 0, 0]);
    assert.deepEqual(
        notices.map(a => a[2]),
        ["约 2 分钟后预计开始下雨。", "约 2 分钟后预计有强降雨。", "约 2 分钟后预计降雨结束。"],
    );
    for (let i = 0; i < 20; i++) send([0, 1, 0], { ...area, latitude: String(40 + i) });
    const stored = store.get("WeatherKit.Commute.v1");
    assert.equal(JSON.parse(stored).length, 16);
    assert.equal(stored.includes("121.53647"), false);
});
test("disabled, out of scope and unknown coordinates skip reading the forecast", () => {
    let reads = 0;
    const read = () => {
        reads++;
        return rain();
    };
    for (const value of [undefined, {}, { Commute: "Off" }, { Commute: "false" }, { ...enabled, CommuteHours: "00:00-25:00" }]) notifyCommute(value, area, items, read);
    notifyCommute(enabled, area, [], read);
    notifyCommute(enabled, {}, items, read);
    assert.equal(reads, 0);
    assert.equal(store.size, 0);
});
test("unavailable or failing native APIs are harmless", () => {
    const send = () => notifyCommute(enabled, area, items, () => rain());
    $persistentStore.write = () => false;
    send();
    $persistentStore.read = () => {
        throw Error("unavailable");
    };
    send();
    delete globalThis.$persistentStore;
    send();
    delete globalThis.$notification;
    send();
    assert.equal(notices.length, 0);
});

for (const [kind, codec] of [
    ["JSON", null],
    ["WK2", WK2],
    ["WK3", WK3],
]) {
    async function run({ mode = "All", weather = "Replace", handler = Response, selected = items, requested = items, status = 200, unavailable = false, values, condition = "RAIN" } = {}) {
        const minute = rain(values, codec === WK3 ? [condition] : condition);
        minute.metadata.temporarilyUnavailable = unavailable;
        const body = { forecastNextHour: minute };
        const input = codec ? codec.encode(undefined, body) : JSON.stringify(body);
        globalThis.$argument = { Storage: "Argument", LogLevel: "OFF", DataSets: selected, Weather: { Mode: weather }, NextHour: { Provider: "ColorfulClouds", Commute: mode } };
        globalThis.$request = { method: "GET", headers: {}, url: `https://weatherkit.apple.com/api/v${codec === WK2 ? 2 : 3}/weather/zh-Hans/31.25/121.5?country=CN&dataSets=${requested.join(",")}` };
        const headers = { "Content-Type": codec ? "application/vnd.apple.flatbuffer" : "application/json", ETag: "original" };
        const output = await handler($request, { status, headers: { ...headers }, body: input.slice() });
        if (!unavailable) {
            assert.deepEqual(output.body, input);
            assert.deepEqual(output.headers, headers);
        }
        return codec ? codec.decode(new ByteBuffer(output.body), items) : JSON.parse(output.body);
    }
    test(`${kind} disabled, passthrough, excluded, snow and 304 leave native data untouched`, async () => {
        for (const options of [{ mode: "Off" }, { mode: "Heavy" }, { status: 304 }, { weather: "Apple" }, { selected: ["forecastPeriodic"] }, { requested: ["forecastPeriodic"] }, { condition: "SNOW" }]) await run(options);
        assert.equal(notices.length, 0);
        assert.equal(calls, 0);
        assert.equal(store.size, 0);
    });
    test(kind + " accepts the ALL spelling from a Surge text argument", async () => {
        await run({ mode: "ALL" });
        assert.equal(notices.length, 1);
    });
    test(`${kind} notify once on unchanged native data in both release and dev`, async () => {
        await run({ weather: "AppleFirst" });
        await run({ handler: dev });
        assert.deepEqual(notices, [["WeatherKit · 通勤降雨", "上海附近 · Apple", "约 2 分钟后预计开始下雨。"]]);
        assert.equal(calls, 0);
        assert.equal(store.size, 1);
    });
    test(`${kind} notify using the injected forecast, with no extra request`, async () => {
        const result = await run({ unavailable: true });
        assert.equal(result.forecastNextHour.metadata.providerName, "彩云天气");
        assert.equal(calls, 1);
        assert.deepEqual(notices, [["WeatherKit · 通勤降雨", "上海附近 · 彩云天气", "约 3 分钟后预计开始下雨。"]]);
    });
    test(`${kind} throwing notification does not change the response`, async () => {
        $notification.post = () => {
            throw Error("denied");
        };
        await run({ values: [3, 3, 0] });
        assert.equal(store.size, 1);
    });
}

const modulePath = suffix => new URL(`../dist/iRingo.WeatherKit.${suffix}`, import.meta.url);
test("only the Surge module exposes the opt-in controls", { skip: !existsSync(modulePath("sgmodule")) && "build module arguments first" }, () => {
    const module = readFileSync(modulePath("sgmodule"), "utf8");
    assert.match(module, /#!arguments = .*NextHour\.Commute:"Off",NextHour\.CommuteHours:"",NextHour\.CommuteArea:"Shanghai"/);
    for (const version of [2, 3]) {
        const line = module.split("\n").find(s => s.includes(`api.v${version}.weather.response`));
        assert.ok(line.includes('NextHour.Commute="{{{NextHour.Commute}}}"&NextHour.CommuteHours="{{{NextHour.CommuteHours}}}"'));
    }
    for (const suffix of ["lpx", "yaml", "snippet", "stoverride"]) {
        if (existsSync(modulePath(suffix))) assert.doesNotMatch(readFileSync(modulePath(suffix), "utf8"), /NextHour\.Commute/);
    }
});
test("Shanghai preset excludes saved locations before decoding and groups nearby requests", () => {
    const scope = { Commute: "All", CommuteArea: "Shanghai" };
    let reads = 0;
    const send = (latitude, longitude, options = scope) =>
        notifyCommute(options, { latitude, longitude }, items, () => {
            reads++;
            return rain();
        });
    send("25.04", "121.56");
    send(39.9, 116.4);
    send(31.25, 121.5, { ...scope, CommuteArea: "wrong" });
    assert.equal(reads, 0);
    send("31.23", "121.47");
    send("31.23", "121.56");
    assert.equal(notices.length, 1);
    assert.match(notices[0][1], /上海附近/);
    assert.equal(reads, 2);
});
test("custom commute radius rejects distant or malformed locations and never discloses coordinates", () => {
    const send = (zone, lat = "25.04", lon = "121.56") => notifyCommute({ Commute: "All", CommuteArea: zone }, { latitude: lat, longitude: lon }, items, () => rain());
    for (const zone of ["", "0:0:0", "25:121:2500", "25:121:NaN", "25::10", "25.04:121.56:0", "25.04:121.56:1000", "a:b:c", "91:121:5"]) send(zone);
    send("25.04:121.56:10", "31.23", "121.47");
    assert.equal(store.size, 0);
    send("25.04:121.56:10");
    assert.equal(notices.length, 1);
    assert.doesNotMatch(JSON.stringify(notices) + store.get("WeatherKit.Commute.v1"), /121\.56|25\.04/);
});
test("malformed deduplication state cannot permanently disable notifications", () => {
    for (const malformed of ["[", "null", "{}", "[null]"]) {
        store.set("WeatherKit.Commute.v1", malformed);
        notifyCommute(enabled, area, items, () => rain());
    }
    assert.equal(notices.length, 4);
});
test("a failed notification is retried on the next valid response", () => {
    const post = $notification.post;
    $notification.post = () => {
        throw Error("denied");
    };
    notifyCommute(enabled, area, items, () => rain());
    $notification.post = post;
    notifyCommute(enabled, area, items, () => rain());
    assert.equal(notices.length, 1);
});
