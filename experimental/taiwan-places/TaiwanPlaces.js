// Local Surge experiment. Only an observed Taipei city PDPlace may be changed.
// Unknown framing, unrelated geod calls and cached Weather cities stay untouched.
(() => {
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
    // Exact field paths in a city PDPlace. Never replace all text in the payload.
    function city(data, list) {
        const decoder = new TextDecoder("utf-8", { fatal: true });
        const labels = new Map([
            ["Taibei", "Taipei"],
            ["Taiwan Taibei", "Taipei"],
            ["Taiwan China", "Taiwan"],
            ["Taibei,Taiwan,China", "Taipei,Taiwan"],
            ["台湾省", "台湾"],
            ["台灣省", "台灣"],
            ["臺灣省", "臺灣"],
            ["中国台湾省", "台湾"],
            ["中國台灣省", "台灣"],
            ["中國臺灣省", "臺灣"],
        ]);
        const address = {
            1: new Map([
                ["China", "Taiwan"],
                ["中国", "台湾"],
                ["中國", "臺灣"],
            ]),
            2: new Map([["CN", "TW"]]),
            3: labels,
            6: labels,
        };
        const formatted = { 11: labels, 15: address };
        const info = { 1: labels, 2: formatted, 3: labels, 5: address, 100: { 1: labels, 3: labels, 4: labels, 6: labels, 7: labels, 8: labels, 9: labels } };
        const shape = { 4: { 8: { 1: { 10: { 3: labels }, 11: { 3: labels } }, 2: { 1: "point", 4: { 1: new Map([["Asia/Shanghai", "Asia/Taipei"]]) } }, 5: { 1: { 3: formatted }, 2: { 3: labels }, 3: { 3: address } }, 30: { 1: labels, 5: labels }, 31: { 1: { 101: info } } } }, 201: { 2: { 2: { 1: labels } } } };
        const markers = [];
        const change = (input, items, rule, path) =>
            rewrite(input, items, field => {
                const spec = rule[field.num];
                if (!spec || field.type !== 2) return;
                const p = path + "." + field.num,
                    value = field.value;
                if (spec === "point") {
                    const point = fields(value);
                    if (point.length !== 2 || point[0].num !== 1 || point[1].num !== 2 || point.some(f => f.type !== 1)) throw RangeError();
                    const [lat, lon] = point.map(({ value: b }) => new DataView(b.buffer, b.byteOffset, 8).getFloat64(0, true));
                    if (!(lat > 24.95 && lat < 25.22 && lon > 121.44 && lon < 121.68)) throw RangeError();
                    markers.push("point");
                    return;
                }
                if (!(spec instanceof Map)) return change(value, fields(value), spec, p);
                if (value.length > 100) return;
                const name = decoder.decode(value);
                if (p === ".4.8.1.10.3" && ["Taibei", "台北", "台北市", "臺北", "臺北市"].includes(name)) markers.push("name");
                if (p === ".4.8.5.1.3.15.2" && name === "CN") markers.push("code");
                if (p === ".4.8.5.1.3.15.3" && ["Taiwan", "台湾", "台灣", "臺灣", "台湾省", "台灣省", "臺灣省"].includes(name)) markers.push("region");
                return spec.has(name) ? encode(spec.get(name)) : undefined;
            });
        const result = change(data, list, shape, "");
        return markers.sort().join(",") === "code,name,point,region" ? result : data;
    }
    function visit(data, depth = 0) {
        if (data.length < 64 || depth > 4) return data;
        let list;
        try {
            list = fields(data);
        } catch {
            return data;
        }
        if (list.filter(f => f.num === 4 && f.type === 2).length >= 3) {
            try {
                const next = city(data, list);
                if (next !== data) return next;
            } catch {
                return data;
            }
        }
        return rewrite(data, list, f => (f.type === 2 && f.value.length >= 64 ? visit(f.value, depth + 1) : undefined));
    }
    function run() {
        const req = $request;
        if (!/^https:\/\/dispatcher\.is\.autonavi\.com\/dispatcher(?:\?|$)/.test(req.url) || req.method !== "POST" || typeof req.id !== "string" || !req.id || req.id.length > 128) return;
        if (typeof $response === "undefined") {
            if (weatherCaller(bytes(req.body))) pair(req.id, true);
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
