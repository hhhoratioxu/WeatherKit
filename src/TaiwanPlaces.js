// Dedicated Surge request and response hooks. Only an observed Taipei city PDPlace may be changed.
// Unknown framing, unrelated geod calls and cached Weather cities stay untouched.
(() => {
    // Keep API credentials out of this shared-host script. If the three module
    // options are unavailable or configuration comes from elsewhere, pass through.
    const options = typeof $argument === "string" ? $argument : "";
    if (!/^Storage="?Argument"?&Weather\.Mode="?(?:Replace|AppleFirst)"?&Weather\.Taiwan="?(?:Local|CWA)"?$/i.test(options)) {
        $done({});
        return;
    }
    const key = "WeatherKit.TaipeiPlace.pending.v1";
    const encode = s => new TextEncoder().encode(s);
    const bytes = body => (body instanceof Uint8Array ? body : body instanceof ArrayBuffer ? new Uint8Array(body) : null);
    const matches = (body, needle, offset = 0) => needle.every((v, i) => body[offset + i] === v);
    function weatherCaller(body) {
        if (!body || body.length > 65536) return false;
        const marker = encode("com.apple.weather");
        for (let i = 2; i + marker.length <= body.length; i++) {
            if ((body[i - 2] & 7) === 2 && body[i - 2] >= 10 && body[i - 1] === marker.length && matches(body, marker, i)) return true;
        }
        return false;
    }
    // The HTTP response hook need not expose the original request body. Retain only
    // short-lived request IDs. A lost pairing always falls back to the original response.
    function pair(id, request) {
        const now = Date.now();
        let items = JSON.parse($persistentStore.read(key) || "[]");
        if (!Array.isArray(items) || items.length > 8) return false;
        items = items.filter(item => Array.isArray(item) && Number.isFinite(item[1]) && item[1] <= now && now - item[1] <= 30000);
        const found = items.some(([v]) => v === id);
        if (!request && !found) return false;
        items = items.filter(([v]) => v !== id);
        if (request) items.push([id, now]);
        return $persistentStore.write(JSON.stringify(items.slice(-8)), key) && found;
    }
    const lengthBytes = n => {
        const out = [];
        while (n >= 128) {
            out.push((n & 127) | 128);
            n >>>= 7;
        }
        out.push(n);
        return Uint8Array.from(out);
    };
    function join(chunks) {
        const size = chunks.reduce((n, c) => n + c.length, 0);
        if (size > 262144) throw RangeError();
        const result = new Uint8Array(size);
        let pos = 0;
        for (const chunk of chunks) {
            result.set(chunk, pos);
            pos += chunk.length;
        }
        return result;
    }
    let remaining = 18000;
    function fields(data) {
        const out = [];
        let i = 0;
        const read = (max = 5) => {
            let value = 0;
            for (let j = 0; j < max && i < data.length; j++) {
                const b = data[i++];
                if (max === 5 && j === 4 && b > 15) throw RangeError();
                if (max === 10 && j === 9 && b > 1) throw RangeError();
                if (max === 5) value += (b & 127) * 2 ** (7 * j);
                if (b < 128) return value;
            }
            throw RangeError();
        };
        while (i < data.length) {
            if (--remaining < 0) throw RangeError();
            const start = i,
                tag = read(),
                num = tag >>> 3,
                type = tag & 7,
                tagEnd = i;
            if (!num) throw RangeError();
            let length = 0;
            if (type === 0) read(10);
            else if (type === 2) length = read();
            else if (type === 1 || type === 5) length = type === 1 ? 8 : 4;
            else throw RangeError();
            if (length > data.length - i) throw RangeError();
            const value = data.subarray(i, i + length);
            i += length;
            out.push({ num, type, value, tag: data.subarray(start, tagEnd), raw: data.subarray(start, i) });
        }
        return out;
    }
    function rewrite(data, list, edit) {
        let dirty = false;
        const parts = [];
        for (const field of list) {
            const next = edit(field);
            if (!next || next === field.value) {
                parts.push(field.raw);
                continue;
            }
            if (field.type !== 2) throw RangeError();
            parts.push(field.tag, lengthBytes(next.length), next);
            dirty = true;
        }
        return dirty ? join(parts) : data;
    }
    // Match complete address components, not substrings or other fields with the same text.
    const original = encode("Taiwan China");
    const replacement = encode("Taiwan");
    const cityNames = new Set(["Taibei", "Taipei", "台北", "台北市", "臺北", "臺北市"]);
    const address = { 2: "country", 3: "region" };
    const formatted = { 11: "label", 15: address };
    const shape = {
        4: {
            8: {
                1: { 10: { 3: "name" } },
                2: { 1: "point" },
                5: { 1: { 3: formatted } },
                31: { 1: { 101: { 1: "name", 2: formatted, 5: address, 100: { 9: "label" } } } },
            },
        },
    };
    function city(data) {
        let taipei = false,
            conflict = false;
        const decoder = new TextDecoder("utf-8", { fatal: true });
        function change(input, rule) {
            return rewrite(input, fields(input), field => {
                const spec = rule[field.num];
                if (!spec) return;
                if (field.type !== 2) throw RangeError();
                const value = field.value;
                if (typeof spec === "object") return change(value, spec);
                if (spec === "label") {
                    if (value.length === original.length && matches(value, original)) return replacement;
                    return;
                }
                // The two observed search labels live in component 31.
                // Any conflicting city, point or administrative area vetoes the change.
                if (spec === "point") {
                    const point = fields(value);
                    if (point.length !== 2 || point[0].num !== 1 || point[1].num !== 2 || point.some(f => f.type !== 1)) throw RangeError();
                    const [lat, lon] = point.map(({ value: b }) => new DataView(b.buffer, b.byteOffset, 8).getFloat64(0, true));
                    if (!(lat > 24.95 && lat < 25.22 && lon > 121.44 && lon < 121.68)) conflict = true;
                    return;
                }
                if (value.length > 100) throw RangeError();
                const text = decoder.decode(value);
                if (spec === "name") {
                    if (cityNames.has(text)) taipei = true;
                    else conflict = true;
                } else if (spec === "country" && !["CN", "TW"].includes(text)) conflict = true;
                else if (spec === "region" && !["Taiwan", "台湾", "台灣", "臺灣", "台湾省", "台灣省", "臺灣省"].includes(text)) conflict = true;
            });
        }
        const changed = change(data, shape);
        return taipei && !conflict ? changed : data;
    }
    function results(data, path, i = 0) {
        if (path.length === i) return city(data);
        return rewrite(data, fields(data), f => (f.num === path[i] && f.type === 2 ? results(f.value, path, i + 1) : undefined));
    }
    function visit(body) {
        if (body[0] === 0) {
            // ARPC v1 uses big-endian version, response type and payload size.
            // Never guess offsets by scanning for something that looks like protobuf.
            const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
            if (view.getUint16(0) !== 1 || view.getUint32(6) !== body.length - 10) return body;
            const payload = body.subarray(10);
            if (matches(payload, encode("bv")) || matches(payload, [31, 139])) return body;
            const updated = results(payload, [10, 2]);
            if (updated === payload) return body;
            const out = join([body.subarray(0, 10), updated]);
            new DataView(out.buffer).setUint32(6, updated.length);
            return out;
        }
        // Local PDPlace records may be replayed without the outer search envelope.
        const root = fields(body);
        if (root.some(f => f.num === 10 && f.type === 2)) return results(body, [10, 2]);
        return root.some(f => f.num === 4 && f.type === 2) ? city(body) : body;
    }
    function run() {
        const req = $request;
        if (!/^https:\/\/dispatcher\.is\.autonavi\.com\/dispatcher(?:\?|$)/.test(req.url) || req.method !== "POST" || typeof req.id !== "string" || !req.id || req.id.length > 128) return;
        if (typeof $response === "undefined") {
            // Invalidate an old pairing if a non-Weather request reuses the ID.
            pair(req.id, weatherCaller(bytes(req.body)));
            return;
        }
        if (!pair(req.id, false) || $response.status !== 200) return;
        const body = bytes($response.body);
        if (!body || body.length > 262144 || body.length < 64) return;
        const headers = { ...$response.headers };
        if (Object.keys(headers).some(k => /^(?:signature|signature-input|content-range)$/i.test(k))) return;
        const result = visit(body);
        if (result === body || remaining < 0) return;
        for (const k of Object.keys(headers)) if (/^(?:content-length|content-encoding|etag|last-modified|cache-control|content-md5|digest|content-digest)$/i.test(k)) delete headers[k];
        headers["Cache-Control"] = "no-store";
        return { body: result, headers };
    }
    let output;
    try {
        output = run();
    } catch {}
    $done(output ?? {});
})();
