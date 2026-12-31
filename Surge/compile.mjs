import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { walk } from "estree-walker";

// These adapters apply only in the Surge Rollup graph. Stop on upstream
// layout changes instead of silently emitting a partly adapted bundle.
export function replaceOnce(code, from, to) {
    assert.equal(code.split(from).length, 2, "Review Surge adapter for " + from.slice(0, 64));
    return code.replace(from, () => to);
}

// Rollup retains every method of a used class. Follow the member references
// from each entry's public surface. Keep field initializers and constructors.
function subset(code, parse, roots) {
    const methods = new Map();
    const used = new Set(["constructor", ...roots]);
    walk(parse(code), {
        enter(node) {
            if (node.type === "MethodDefinition") {
                assert.ok(!node.computed);
                methods.set(node.key.name, node);
                this.skip();
            }
        },
    });
    for (const key of roots) assert.ok(methods.has(key), "Unknown provider method " + key);
    for (const key of used) {
        const method = methods.get(key);
        if (!method) continue;
        walk(method.value, {
            enter(node) {
                if (node.type === "MemberExpression" && !node.computed) used.add(node.property.name);
            },
        });
    }
    for (const [key, method] of [...methods].reverse()) {
        if (!used.has(key)) code = code.slice(0, method.start) + code.slice(method.end);
    }
    return code;
}

const entryPoints = {
    request: {
        ColorfulClouds: ["WeatherAlert"],
        QWeather: ["WeatherAlert", "FetchWeatherAlertPage", "BuildWeatherAlertPageURL", "ParseWeatherAlertPageURL"],
        WeatherAlerts: ["Build"],
    },
    response: {
        ColorfulClouds: ["WeatherAlert", "Daily", "ForecastHourly", "CurrentWeather", "CurrentAirQuality", "YesterdayAirQuality", "Minutely"],
        QWeather: ["WeatherAlert", "WeatherAlertWeb", "GetLocationsGrid", "GetLocationInfo", "Daily", "Hourly", "WeatherNow", "CurrentAirQuality", "YesterdayAirQuality", "Minutely"],
        WeatherAlerts: ["mergeAlerts"],
    },
};

function adaptProvider(code, name) {
    const clouds = name === "ColorfulClouds";
    const method = clouds ? "RealTime" : "AirQualityCurrent";
    // Each provider instance belongs to one changes() call and one location.
    // The method has no parameters, so both successes and failures are shared.
    const signature = "async #" + method + "() {";
    code = replaceOnce(code, signature, "#" + method + "() { return this.#cache.inFlight ??= this.#loadOnce(); }\nasync #loadOnce() {");
    const start = clouds ? "minutes: body?.result?.minutely?.precipitation_2h?.map" : "minutes: body?.minutely";
    const end = "forecastNextHour.minutes.length = Math.min(85, forecastNextHour.minutes.length);";
    const a = code.indexOf(start);
    const b = code.indexOf(end);
    assert.ok(a > 0 && b > a && code.lastIndexOf(start) === a && code.lastIndexOf(end) === b);
    const make = clouds ? "cloudMinutes(body.result.minutely.precipitation_2h, body.result.minutely.probability, minuteStemp)" : "qWeatherMinutes(body.minutely, minuteStemp)";
    code = code.slice(0, a) + "minutes: " + make + ", summary: [] };\nif (!forecastNextHour.minutes) return;\n" + code.slice(b + end.length);
    if (clouds) code = replaceOnce(code, "body.result.minutely.probability = body.result.minutely.probability.map(probability => Math.round(probability * 100));", "if (!Number.isFinite(body.server_time)) return;");
    return "import { cloudMinutes, qWeatherMinutes } from " + JSON.stringify(resolve("Surge/src/minutes.mjs")) + ";\n" + code;
}

// Codec.encode uses the schema and the generic FlatBuffers builder. Only
// TimePeriod needs static struct helpers. The root processor also looks
// up Weather.add<Field> dynamically. Keep both complete root classes and
// every instance accessor for
// decoding and root field discovery, including reserved and unknown products.
// Re-audit dynamic access whenever the pinned dependency changes.
function slimTables(code, parse) {
    assert.equal(createHash("sha256").update(code).digest("hex"), "9075d1ed14bb0a090c828aeaa517933b6bd427b9a2276d8335567b1bc6b0b229");
    const remove = [];
    const accessed = new Set();
    let roots = 0;
    walk(parse(code), {
        enter(node) {
            if (node.type === "ClassBody" && node.body.some(m => m.static && m.key.name === "startWeather")) {
                roots++;
                this.skip();
            } else if (node.type === "MethodDefinition" && node.static && !["sizeOf", "createTimePeriod"].includes(node.key.name)) {
                assert.match(node.key.name, /^(getRootAs|getSizePrefixedRootAs|start|add|end|create|finish)[A-Z]/);
                remove.push(node);
                this.skip();
            } else if (node.type === "MemberExpression" && !node.computed) accessed.add(node.property.name);
        },
    });
    assert.ok(roots >= 1 && remove.length > 1100);
    const chunks = [];
    let cursor = 0;
    for (const node of remove) {
        assert.ok(!accessed.has(node.key.name));
        chunks.push(code.slice(cursor, node.start));
        cursor = node.end;
    }
    chunks.push(code.slice(cursor));
    return chunks.join("");
}

export function adapt(code, id, target, parse) {
    if (id.endsWith("/@nsringo/weatherkit/dist/index.js")) return slimTables(code, parse);
    const name = id.match(/\/src\/class\/(\w+)\.mjs$/)?.[1];
    const roots = entryPoints[target][name];
    if (roots) {
        code = subset(code, parse, roots);
        if (name !== "WeatherAlerts") {
            if (target === "request") {
                // The alert paths use none of the forecast/air-quality codecs.
                code = code.replace(/^import (?:ForecastNextHour|AirQuality|Weather) from .+;$/gm, "");
                assert.doesNotMatch(code, /\b(?:ForecastNextHour|AirQuality|Weather)\s*\./);
            } else code = adaptProvider(code, name);
        }
    }
    if (name === "AirQuality") {
        const zero = "{ categoryIndex: 1, indexes: [1, 50] }";
        assert.equal(code.split(zero).length, 3);
        code = code.replaceAll(zero, "{ categoryIndex: 1, indexes: [0, 50] }");
    }
    if (id.endsWith("/@nsnanocat/util/getStorage.mjs")) {
        const point = "switch ($argument.Storage) {";
        code = replaceOnce(
            code,
            point,
            `const saved = PersistentStore?.WeatherKit?.Settings?.AirQuality?.Calculate?.Algorithm;
        const moduleValue = $argument?.AirQuality?.Calculate?.Algorithm;
        const preferModule = ["Argument", "$argument"].includes($argument.Storage);
        Root.Configs.algorithmOrigin = $argument.Storage === "database" ? "内置默认" :
            saved !== undefined && (!preferModule || moduleValue === undefined) ? "偏好面板或 BoxJs" :
            moduleValue !== undefined ? "模块参数" : "内置默认";
        ` + point,
        );
    }
    if (id.endsWith("/@nsnanocat/util/polyfill/fetch.mjs") && target === "response") {
        // Never parse an error body as if it were a successful provider response.
        const point = "response.ok = /^2\\d\\d$/.test(response.status);";
        code = replaceOnce(code, point, point + '\nif (!response.ok) return reject(new Error("HTTP"));');
    }
    if (name === "WeatherKit") {
        for (const v of [2, 3]) {
            const init = 'createProcessor("WeatherKit' + v + '", WK' + v + ")";
            code = replaceOnce(code, "const wk" + v + " = " + init + ";", "let wk" + v + ";");
            code = replaceOnce(code, "return wk" + v + ";", "return wk" + v + " ??= " + init + ";");
        }
    }
    return code;
}
