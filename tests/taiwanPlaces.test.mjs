import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../experimental/taiwan-places/TaiwanPlaces.js", import.meta.url), "utf8");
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
function harness() {
    let data = "",
        time = 1000;
    const request = { method: "POST", url: "https://dispatcher.is.autonavi.com/dispatcher?fixture", id: "one" };
    const execute = (req, res) => {
        const results = [];
        runInNewContext(
            source,
            {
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
test("Taipei experiment pairs one Weather request and preserves unknown fields, alternate cities and binary lengths", () => {
    const h = harness();
    unchanged(h.start());
    assert.deepEqual(JSON.parse(h.stored()), [["one", 1000]]);
    const other = place({ lat: 31.23 });
    const out = h.end(msg(3, msg(6, other), msg(6, place())));
    assert.deepEqual(Buffer.from(out.body), msg(3, msg(6, other), msg(6, place({ title: "Taipei", country: "TW", zone: "Asia/Taipei", suffix: "Taiwan" }))));
    assert.deepEqual({ ...out.headers }, { "Cache-Control": "no-store", "X-Unknown": "preserved" });
    unchanged(h.end());
    assert.equal(h.stored(), "[]");
});
test("Taipei experiment ignores unrelated domains, non-Weather requests, mismatched IDs and bad storage", () => {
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
test("Taipei experiment leaves alternate city records, signed responses and unsupported envelopes alone", () => {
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
test("Taipei experiment keeps the Chinese city name and removes the exact province suffix", () => {
    const h = harness();
    h.start();
    const out = h.end(place({ title: "台北市", suffix: "中国台湾省" }));
    assert.deepEqual(Buffer.from(out.body), place({ title: "台北市", country: "TW", zone: "Asia/Taipei", suffix: "台湾" }));
});

// The Taipei city record repeats the formatted locality in the address component
// and in two representations. Metadata strings outside those fields stay opaque.
test("Taipei weather footer normalizes all three observed address labels without changing attribution", () => {
    const city = (title, suffix, zone, country, region) => {
        const component = (id, ...children) => msg(4, msg(8, msg(id, ...children)));
        const address = msg(15, msg(1, region), msg(2, country), msg(3, "Taiwan"), msg(6, title));
        const formatted = Buffer.concat([msg(11, title), msg(11, suffix), address]);
        return Buffer.concat([
            component(1, msg(10, msg(3, title))),
            component(2, msg(1, dbl(1, 25.04), dbl(2, 121.56)), msg(4, msg(1, zone))),
            component(5, msg(1, msg(3, formatted))),
            component(31, msg(1, msg(101, msg(1, title), msg(2, formatted), msg(100, msg(1, title), msg(9, suffix))))),
            msg(91, "中央氣象署 + Apple Weather"),
            msg(92, "Taiwan China"),
        ]);
    };
    const input = city("Taibei", "Taiwan China", "Asia/Shanghai", "CN", "China");
    const expected = city("Taipei", "Taiwan", "Asia/Taipei", "TW", "Taiwan");
    const h = harness();
    unchanged(h.start());
    assert.deepEqual(Buffer.from(h.end(msg(3, input)).body), msg(3, expected));
    unchanged(h.start());
    unchanged(h.end(msg(3, expected)));
    unchanged(h.start({ body: msg(1, "com.apple.Maps") }));
    unchanged(h.end(msg(3, input)));
});
