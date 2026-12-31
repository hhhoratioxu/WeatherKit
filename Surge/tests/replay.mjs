// This function runs unchanged in a Node vm, Surge and WKWebView. Only the
// artifact, the transport for the result and the input fixture are supplied.
function replay(f, finish) {
    const RealDate = Date;
    const bytes = Uint8Array.from(atob(f.bytes), c => c.charCodeAt(0));
    let input = bytes;
    if (f.mode === "text") input = new TextDecoder().decode(bytes);
    if (f.mode === "absent") input = undefined;
    if (f.mode === "arrayBuffer") input = bytes.buffer;
    if (f.mode === "offset") {
        const padded = new Uint8Array(bytes.length + 6);
        padded.set(bytes, 3);
        input = padded.subarray(3, -3);
    }
    globalThis.Date = class extends RealDate {
        constructor(...args) {
            super(...(args.length ? args : [f.time]));
        }
        static now() {
            return f.time;
        }
    };
    let start,
        iteration = 0;
    const run = () => {
        const calls = [];
        let writes = 0,
            notices = 0,
            emptyProviderKey = false;
        const $persistentStore = {
            read: key =>
                key === "iRingo" && f.saved
                    ? JSON.stringify({
                          WeatherKit: {
                              Settings: JSON.stringify({
                                  AirQuality: { Calculate: { Algorithm: "UBA" } },
                                  API: { WAQI: { Token: "WK_PRIVATE_STORE" } },
                              }),
                          },
                      })
                    : null,
            write: () => {
                writes++;
                return true;
            },
        };
        const $notification = { post: () => notices++ };
        const $httpClient = {
            get(options, callback) {
                const url = new URL(typeof options === "string" ? options : options.url);
                if (url.hostname.endsWith(".caiyunapp.com") && !url.pathname.split("/")[2]) emptyProviderKey = true;
                const name = url.pathname.split("/").at(-1);
                calls.push(Object.hasOwn(f.providers, name) ? name : "unavailable");
                const body = f.providers[name];
                queueMicrotask(() => (f.offline || !body ? callback("fixture offline", { status: 503, headers: {} }, "") : callback(null, { status: f.httpStatus ?? 200, headers: name.endsWith(".html") ? { "Content-Type": "text/html" } : {} }, body)));
            },
        };
        // biome-ignore lint/style/useConst: the inserted upstream bundle reassigns this host binding.
        let $request = { method: f.method ?? "GET", url: f.url, headers: { Accept: "application/vnd.apple.flatbuffer" } };
        // biome-ignore lint/style/useConst: the inserted upstream bundle reassigns this host binding.
        let $response = { status: f.status, headers: { ...f.headers } };
        if (input !== undefined) $response[f.mode === "bodyBytes" ? "bodyBytes" : "body"] = input;
        const provided = { $persistentStore, $httpClient, $notification, $request, $response, $done };
        Object.assign(globalThis, provided);
        globalThis.$argument = f.argument;
        let done = false;
        function $done(value = {}) {
            if (done) throw Error("Duplicate completion");
            done = true;
            if (++iteration < (f.repeat ?? 1)) return queueMicrotask(run);
            const end = RealDate.now();
            const out = value.response ?? value;
            const body = out.body ?? out.bodyBytes ?? (f.request ? "" : (input ?? ""));
            const data = typeof body === "string" ? new TextEncoder().encode(body) : body instanceof Uint8Array ? body : new Uint8Array(body);
            let raw = "";
            for (let i = 0; i < data.length; i += 8192) raw += String.fromCharCode(...data.subarray(i, i + 8192));
            const result = {
                name: f.name,
                start,
                end,
                iteration,
                calls: calls.sort(),
                writes,
                notices,
                emptyProviderKey,
                passthrough: Object.keys(value).length === 0,
                headers: out.headers ?? f.headers,
                status: out.status ?? f.status,
                url: out.url,
                bytes: btoa(raw),
                wire: body?.constructor?.name,
            };
            globalThis.Date = RealDate;
            const send = () => finish({ body: JSON.stringify(result) });
            if (f.repeat) setTimeout(send, 80);
            else send();
        }
        (() => {
            /*INSERT*/
        })();
    };
    function begin() {
        start = RealDate.now();
        run();
    }
    if (f.repeat) setTimeout(begin, 240);
    else begin();
}
export function script(fixture, artifact) {
    return "(" + replay.toString().replace("/*INSERT*/", () => artifact) + ")(" + JSON.stringify(fixture) + ",$done);";
}
