import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/TaiwanPlaces.js", import.meta.url), "utf8");
const v = n => {
    const a = [];
    while (n >= 128) {
        a.push((n & 127) | 128);
        n >>>= 7;
    }
    return Buffer.from([...a, n]);
};
const msg = (id, ...data) => {
    const b = Buffer.concat(data.map(x => Buffer.from(x)));
    return Buffer.concat([v(id * 8 + 2), v(b.length), b]);
};
const dbl = (id, n) => {
    const b = Buffer.alloc(9);
    b[0] = id * 8 + 1;
    b.writeDoubleLE(n, 1);
    return b;
};
const hidden = msg(77, "Taibei", "Taiwan China", "Asia/Shanghai", Buffer.alloc(110, 89));
function place({ lat = 25.04, title = "Taibei", country = "CN", region = "Taiwan", zone = "Asia/Shanghai", suffix = "Taiwan China" } = {}) {
    const component = (id, ...fields) => msg(4, msg(8, msg(id, ...fields)));
    return Buffer.concat([component(1, msg(10, msg(3, title))), component(2, msg(1, dbl(1, lat), dbl(2, 121.56)), msg(4, msg(1, zone))), component(5, msg(1, msg(3, msg(11, suffix), msg(15, msg(2, country), msg(3, region))))), hidden]);
}
const defaults = 'Storage="Argument"&Weather.Mode="Replace"&Weather.Taiwan="Local"';
function harness(options = defaults, script = source) {
    let data = "",
        time = 1000;
    const request = { method: "POST", url: "https://dispatcher.is.autonavi.com/dispatcher?fixture", id: "one" };
    const execute = (req, res) => {
        const results = [];
        runInNewContext(
            script,
            {
                $argument: options,
                $request: req,
                $response: res,
                $done: v => results.push(v),
                Date: { now: () => time },
                Uint8Array,
                TextEncoder,
                TextDecoder,
                DataView,
                ArrayBuffer,
                $persistentStore: {
                    read: () => data,
                    write: v => {
                        data = v;
                        return true;
                    },
                },
            },
            { timeout: 800 },
        );
        assert.equal(results.length, 1);
        return results[0];
    };
    return {
        start: (opts = {}) => execute({ ...request, body: msg(1, "com.apple.weather"), ...opts }),
        end: (body = place(), req = {}, res = {}) => execute({ ...request, ...req }, { status: 200, body, headers: { ETag: "abc", "Content-Length": "1", "X-Unknown": "preserved" }, ...res }),
        expire: () => {
            time += 31000;
        },
        stored: () => data,
        corrupt: () => {
            data = "{";
        },
    };
}
const unchanged = r => assert.deepEqual(Object.keys(r), []);
test("Taipei weather label pairs one Weather request and preserves unknown fields, alternate cities and binary lengths", () => {
    const h = harness();
    unchanged(h.start());
    assert.deepEqual(JSON.parse(h.stored()), [["one", 1000]]);
    const other = place({ lat: 31.23 });
    const out = h.end(Buffer.concat([msg(10, msg(2, other)), msg(10, msg(2, place()))]));
    assert.deepEqual(Buffer.from(out.body), Buffer.concat([msg(10, msg(2, other)), msg(10, msg(2, place({ suffix: "Taiwan" })))]));
    assert.deepEqual({ ...out.headers }, { "Cache-Control": "no-store", "X-Unknown": "preserved" });
    unchanged(h.end());
    assert.equal(h.stored(), "[]");
});
test("Taipei weather label ignores unrelated domains, non-Weather requests, mismatched IDs and bad storage", () => {
    for (const opts of [{ id: "" }, { url: "https://dispatcher.is.autonavi.com/other" }, { method: "GET" }, { body: msg(3, "com.apple.Maps") }, { body: msg(3, "com.apple.weather.extra") }, { body: Buffer.alloc(65537) }]) {
        const h = harness();
        unchanged(h.start(opts));
        assert.equal(h.stored(), "");
        unchanged(h.end());
    }
    const h = harness();
    unchanged(h.end());
    h.start();
    unchanged(h.end(place(), { id: "two" }));
    h.expire();
    unchanged(h.end());
    h.corrupt();
    unchanged(h.start());
    unchanged(h.end());
});
test("Taipei weather label leaves alternate city records, signed responses and unsupported envelopes alone", () => {
    const input = place();
    for (const value of [place({ lat: 24 }), place({ title: "Other" }), place({ country: "US" }), place({ region: "Other" }), input.subarray(0, input.length - 2), Buffer.alloc(262145), Buffer.concat([Buffer.from([31, 139, 8]), input]), Buffer.alloc(512, 255)]) {
        const h = harness();
        h.start();
        unchanged(h.end(value));
    }
    for (const res of [{ status: 304 }, { headers: { Signature: "opaque" } }, { headers: { "Content-Range": "bytes 0-10" } }]) {
        const h = harness();
        h.start();
        unchanged(h.end(input, {}, res));
    }
});
test("Chinese, partial and already normalized place labels are untouched", () => {
    for (const suffix of ["中国台湾省", "中國臺灣省", "台湾省", "Taiwan", "Taiwan, China", "Taiwan China Maritime", "Weather for Taibei, Taiwan China", "China"]) {
        const h = harness();
        h.start();
        unchanged(h.end(place({ title: "台北市", suffix })));
    }
});

// Diagnostic captures showed both of these formatted fields in a result at 10.2.
// The network result need not include the address and point from the local cache.
function display({ title = "Taibei", suffix = "Taiwan China", opaque = true } = {}) {
    const component = (id, ...children) => msg(4, msg(8, msg(id, ...children)));
    const formatted = Buffer.concat([msg(11, title), msg(11, suffix)]);
    return Buffer.concat([component(31, msg(1, msg(101, msg(1, title), msg(2, formatted), msg(100, msg(1, title), msg(9, suffix))))), ...(opaque ? [msg(91, "中央氣象署 + Apple Weather"), msg(92, "Taiwan China"), msg(93, "Taibei,Taiwan,China")] : [])]);
}
function frame(input) {
    const header = Buffer.alloc(10);
    header.writeUInt16BE(1);
    header.writeUInt32BE(37, 2);
    header.writeUInt32BE(input.length, 6);
    return Buffer.concat([header, input]);
}
const enveloped = (...places) => frame(Buffer.concat(places.map(x => msg(10, msg(2, x)))));
test("only the three formatted address labels change in a full Taipei record", () => {
    const h = harness();
    const full = suffix => Buffer.concat([place({ suffix }), display({ suffix })]);
    h.start();
    const out = h.end(full("Taiwan China"));
    assert.deepEqual(Buffer.from(out.body), full("Taiwan"));
    h.start();
    unchanged(h.end(full("Taiwan")));
    h.start({ body: msg(1, "com.apple.Maps") });
    unchanged(h.end(full("Taiwan China")));
});
test("ARPC v1 weather replies preserve original city spelling, region, time zone, nearby results and attribution", () => {
    for (const title of ["Taibei", "Taipei", "臺北市", "台北市"]) {
        const h = harness();
        const other = display({ title: "Other" });
        const input = enveloped(other, display({ title }), place({ title }));
        const expected = enveloped(other, display({ title, suffix: "Taiwan" }), place({ title, suffix: "Taiwan" }));
        h.start();
        const result = h.end(input);
        const actual = Buffer.from(result.body);
        assert.deepEqual(actual, expected);
        assert.deepEqual(actual.subarray(0, 6), input.subarray(0, 6));
        assert.equal(actual.readUInt32BE(6), actual.length - 10);
        h.start();
        unchanged(h.end(actual));
        h.start({ body: msg(1, "com.apple.Maps") });
        unchanged(h.end(input));
    }
});

test("ARPC length and protobuf lengths are rebuilt across varint boundaries", () => {
    const pack = (n, suffix) => frame(msg(10, msg(2, display({ suffix, opaque: false }), msg(90, Buffer.alloc(n, 85)))));
    for (const n of [0, 42, 60, 70, 80, 90, 100, 16290, 16304, 16315, 16335]) {
        const h = harness();
        h.start();
        const expected = pack(n, "Taiwan");
        const out = h.end(pack(n, "Taiwan China"));
        assert.deepEqual(Buffer.from(out.body), expected);
    }
});
test("misframed, compressed, unrelated or ambiguous response records pass through", () => {
    const input = enveloped(display());
    const unsupported = Buffer.from(input);
    unsupported.writeUInt16BE(2);
    const wrongSize = Buffer.from(input);
    wrongSize.writeUInt32BE(input.length, 6);
    const valid = msg(10, msg(2, display()));
    for (const body of [
        unsupported,
        wrongSize,
        input.subarray(0, -1),
        Buffer.concat([input, Buffer.from([0])]),
        frame(Buffer.concat([Buffer.from("bv41"), valid])),
        frame(msg(7, msg(2, display()))),
        frame(msg(10, msg(7, display()))),
        frame(msg(10, msg(2, display({ title: "Tainan" })))),
        frame(Buffer.concat([valid, Buffer.from([0xff])])),
        enveloped(Buffer.concat([place({ lat: 31 }), display()])),
        enveloped(Buffer.concat([place({ country: "US" }), display()])),
        enveloped(Buffer.concat([place({ title: "Other" }), display()])),
        Buffer.concat([Buffer.alloc(9), valid]),
    ]) {
        const h = harness();
        h.start();
        unchanged(h.end(body));
    }
});

test("Taipei hooks honor the module's Apple, Off and external storage choices and ignore unresolved arguments", () => {
    for (const value of ["", null, defaults.replace("Replace", "Apple"), defaults.replace("Local", "Off"), defaults.replace("Argument", "database"), defaults.replace("Argument", "PersistentStore"), defaults.replace("Local", "{{{Weather.Taiwan}}}")]) {
        const h = harness(value);
        unchanged(h.start());
        assert.equal(h.stored(), "");
        unchanged(h.end());
    }
    for (const value of [defaults.replace("Local", "CWA"), "Storage=Argument&Weather.Mode=AppleFirst&Weather.Taiwan=Local"]) {
        const h = harness(value);
        unchanged(h.start());
        assert.deepEqual(Buffer.from(h.end().body), place({ suffix: "Taiwan" }));
    }
});
test("an unrelated caller reusing the pending Weather ID invalidates the pair", () => {
    const h = harness();
    unchanged(h.start());
    unchanged(h.start({ body: msg(1, "com.apple.Maps") }));
    unchanged(h.end());
});
const moduleURL = new URL("../dist/iRingo.WeatherKit.sgmodule", import.meta.url);
test("the Surge release uses two narrow dispatcher hooks, a pinned asset and only three non-secret options", { skip: !existsSync(moduleURL) }, () => {
    const mod = readFileSync(moduleURL, "utf8");
    const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
    const script = readFileSync(new URL("../dist/TaiwanPlaces.js", import.meta.url), "utf8");
    const lines = mod.split(/\r?\n/);
    assert.deepEqual(
        lines.filter(line => line.startsWith("hostname = ")),
        ["hostname = %APPEND% weatherkit.apple.com, dispatcher.is.autonavi.com"],
    );
    const rules = lines.filter(line => line.includes("TaiwanPlaces.js") || line.includes("dispatcher\\.is\\."));
    assert.equal(rules.length, 2);
    const args = [];
    for (const [i, rule] of rules.entries()) {
        assert.ok(rule.includes("type=http-" + (i === 0 ? "request" : "response") + ","));
        assert.ok(rule.includes("requires-body=1, binary-body-mode=1, max-size=" + (i === 0 ? 65536 : 262144) + ", engine=webview"));
        assert.ok(rule.includes("/releases/download/v" + version + "/TaiwanPlaces.js,"));
        const match = new RegExp(rule.match(/pattern=([^,]+)/)[1]);
        const url = "https://dispatcher.is.autonavi.com/dispatcher";
        assert.ok(match.test(url) && match.test(url + "?x=1"));
        for (const other of [url + "/extra", url.replace(".com/", ".com.invalid/"), url.replace("https:", "http:"), "https://weatherkit.apple.com/dispatcher"]) assert.ok(!match.test(other));
        const options = rule.split("argument=")[1];
        const values = { Storage: "Argument", "Weather.Mode": "Replace", "Weather.Taiwan": "Local" };
        args.push(options.replace(/\{\{\{([\w.]+)\}\}\}/g, (_, key) => values[key]));
    }
    assert.deepEqual(args, [defaults, defaults]);
    const h = harness(args[0], script);
    unchanged(h.start());
    assert.deepEqual(Buffer.from(h.end().body), place({ suffix: "Taiwan" }));
    unchanged(h.start({ body: msg(1, "com.apple.Maps") }));
    unchanged(h.end());
});
test("the shared Egern transform and other clients never inherit the Surge-only place host or hooks", { skip: !existsSync(moduleURL) }, () => {
    for (const extension of ["yaml", "lpx", "snippet", "stoverride"]) {
        const module = readFileSync(new URL("../dist/iRingo.WeatherKit." + extension, import.meta.url), "utf8");
        assert.doesNotMatch(module, /dispatcher.*autonavi|Taipei\.Place\.|TaiwanPlaces\.js/i, extension);
    }
});
