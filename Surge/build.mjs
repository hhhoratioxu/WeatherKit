// This build never writes the shared templates, src, or any standard release asset.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import alias from "@rollup/plugin-alias";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import terser from "@rollup/plugin-terser";
import { walk } from "estree-walker";
import { rollup } from "rollup";
import { adapt, replaceOnce } from "./compile.mjs";

export const version = "4.1.1-surge.pre.3";
const pinned = "b090f2e29d0b712e9890c7f5ecf7d0ec874ac47d53e31cd6083a88d847f642f9";
const original = "https://github.com/NSRingo/WeatherKit/releases/download/v4.1.1/";
const release = "https://github.com/hhhoratioxu/WeatherKit/releases/download/v" + version + "/";
const filename = "iRingo.WeatherKit.sgmodule";
const dist = "dist/surge";
const upstream = process.argv[2] ? await readFile(process.argv[2]) : Buffer.from(await (await fetch(original + filename)).arrayBuffer());
assert.equal(createHash("sha256").update(upstream).digest("hex"), pinned, "Base module changed; review the new arguments and rules before rebasing.");
const moduleText = upstream
    .toString()
    .replace(/^#!name = .*/m, "#!name = WeatherKit (Surge PRE)")
    .replace(/^#!desc = /m, "#!desc = Surge 独立预览版 · 默认优先使用偏好面板或 BoxJs。请勿与其他 WeatherKit 模块同时启用。\\n")
    .replace(/^#!version = .*/m, "#!version = " + version)
    .replace(/^#!date = .*\n/m, "")
    .replaceAll(original + "request.bundle.js", release + "request.surge.bundle.js")
    .replaceAll(original + "response.bundle.js", release + "response.surge.bundle.js");
assert.equal(moduleText.split(release).length, 7);
const argumentLines = text => text.split("\n").filter(line => line.startsWith("#!arguments"));
assert.deepEqual(argumentLines(moduleText), argumentLines(upstream.toString()), "Keep upstream defaults and argument descriptions");
assert.ok(moduleText.includes('Storage:"PersistentStore"'));

// Export the original provider logic only inside this Rollup graph. Remove upstream
// diagnostics at the call site, before they can stringify settings and payloads.
const surgeOnly = target => ({
    name: "surge-only",
    transform(code, id) {
        if (id.includes("/Surge/src/") || !/\.[cm]?js$/.test(id)) return;
        code = adapt(code, id, target, input => this.parse(input));
        if (id.endsWith("/src/process/Response.mjs")) {
            // Provider fallbacks carry a logo and URL even after a failed fetch.
            code = replaceOnce(code, "if (newWeatherAlerts?.metadata) {", "if (newWeatherAlerts?.metadata && newWeatherAlerts.alerts?.length) {");
            code += "\nexport { InjectAirQuality, InjectCurrentWeather, InjectForecastNextHour, InjectWeatherAlerts };\n";
        }
        if (id.endsWith("/@nsnanocat/util/getStorage.mjs")) {
            // WebView hosts may keep an immutable, unparsed local $argument.
            const signature = "function getStorage(key, names, database) {";
            assert.ok(code.includes(signature));
            // Use normalized input. The upstream merger already gives persisted
            // settings priority when Storage is absent or empty.
            code = code.replace(signature, signature + "\nconst $argument = globalThis.$argument;");
        }
        if (id.endsWith("/@nsnanocat/flatbuffer-root/src/FlatBufferRootProcessor.mjs")) {
            // Only the final assembly knows all arena lengths. Keep the codecs and
            // their builders unchanged. Fail on a dependency layout change.
            const anchor = "const builder = new Builder();\n\t\tconst arenaOffsets = new Map();";
            assert.equal(code.split(anchor).length, 2);
            // A product can fail even when another compiles. Only log names
            // that were compiled AND included in the returned response.
            code = replaceOnce(code, "encode(byteBuffer = undefined, patch = {})", "encode(byteBuffer = undefined, patch = {}, compiledNames)");
            code = replaceOnce(code, "compiled.set(field.id, { bytes, tablePosition });", "compiled.set(field.id, { bytes, tablePosition }); compiledNames?.add(name);");
            code = replaceOnce(code, "const builder = new Builder();\n\t\t\t\tconst tableOffset", "const builder = new Builder(productCapacity(name, data));\n\t\t\t\tconst tableOffset");
            code = "import { rootCapacity, productCapacity } from " + JSON.stringify(resolve("Surge/src/capacity.mjs")) + ";\n" + code.replace(anchor, anchor.replace("new Builder()", "new Builder(rootCapacity(dictionary, schemaSlotCount))"));
        }
        if (!/\b[Cc]onsole\b/.test(code)) return code;
        const ranges = [];
        walk(this.parse(code), {
            enter(node) {
                const call = node.type === "CallExpression" && node.callee;
                if (call?.type !== "MemberExpression" || !["Console", "console"].includes(call.object.name)) return;
                if (!["log", "info", "debug", "warn", "error", "trace", "dir", "table"].includes(call.property.name)) return;
                ranges.push([node.start, node.end]);
                this.skip();
            },
        });
        for (const [start, end] of ranges.reverse()) code = code.slice(0, start) + "(void 0)" + code.slice(end);
        return code;
    },
});
await mkdir(dist, { recursive: true });
for (const target of ["request", "response"]) {
    const bundle = await rollup({
        input: "Surge/src/" + target + ".mjs",
        plugins: [surgeOnly(target), alias({ entries: [{ find: "@nsringo/weatherkit", replacement: resolve("node_modules/@nsringo/weatherkit/dist/index.js") }] }), nodeResolve(), terser({ compress: { passes: 2 } })],
    });
    try {
        await bundle.write({
            file: dist + "/" + target + ".surge.bundle.js",
            format: "iife",
            intro: 'if(typeof $argument!=="undefined") globalThis.$argument=$argument;',
            banner: "/*! WeatherKit Surge PRE " + version + " | iRingo / hhhoratioxu | Apache-2.0 */",
        });
    } finally {
        await bundle.close();
    }
}
await writeFile(dist + "/" + filename, moduleText);
console.log("Built Surge PRE " + version);
