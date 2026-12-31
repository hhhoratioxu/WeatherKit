import { ByteBuffer } from "flatbuffers";
import WeatherKit from "../../src/class/WeatherKit.mjs";
import database from "../../src/function/database.mjs";
import mergeAvailability from "../../src/function/mergeWeatherKitAvailability.mjs";
import parseWeatherKitURL from "../../src/function/parseWeatherKitURL.mjs";
import setENV from "../../src/function/setENV.mjs";
import { failure } from "./log.mjs";
import { changes, report, same, selected } from "./products.mjs";

const stale = /^(?:content-length|content-encoding|etag|last-modified|content-md5|digest|content-digest|repr-digest|cache-control|expires|age)$/i;
const jsonLimit = 4 * 1024 * 1024;

function changed(response, body) {
    const headers = { ...response.headers };
    for (const field of Object.keys(headers)) if (stale.test(field)) delete headers[field];
    headers["Cache-Control"] = "no-store";
    return { headers, body };
}

function bytes(raw) {
    if (raw instanceof Uint8Array) return raw;
    if (ArrayBuffer.isView(raw)) return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
}

async function processResponse(request, response) {
    if (response?.status !== 200 || request.method === "HEAD") return {};
    const raw = response.bodyBytes ?? response.body;
    const binary = typeof raw !== "string";
    const input = binary ? bytes(raw) : raw;
    if (!input?.length) return {};
    const url = new URL(request.url);
    if (url.hostname !== "weatherkit.apple.com") return {};
    const header = Object.keys(response.headers ?? {}).find(key => key.toLowerCase() === "content-type");
    const type = response.headers?.[header]?.split(";", 1)[0].trim().toLowerCase();
    const json = type === "application/json" || type === "text/json";
    const availability = json && url.pathname.startsWith("/api/v1/availability/");
    if (!availability && (json ? !url.pathname.startsWith("/api/v3/weather/") : type !== "application/vnd.apple.flatbuffer" || !/^\/api\/v[23]\/weather\//.test(url.pathname) || !binary)) return {};
    if (json && input.length > jsonLimit) return {};

    const defaults = database.WeatherKit.Settings;
    // The shared settings merger writes into nested objects. Save the two
    // upstream fallback strings before a blank module token can overwrite them.
    const fallback = { colorfulClouds: defaults.API.ColorfulClouds.Token, qWeather: defaults.API.QWeather.Token };
    const context = setENV("iRingo", "WeatherKit", database);
    const parameters = parseWeatherKitURL(url);
    const names = availability ? [] : selected(parameters, context, defaults.DataSets);
    if (!availability && !names.length) return {};

    let body, buffer, processor, failures;
    if (json) {
        body = JSON.parse(binary ? new TextDecoder("utf-8", { fatal: true }).decode(input) : input);
        if (availability) {
            const capabilities = mergeAvailability(body, context.Configs.Availability?.v2);
            if (same(body, capabilities)) return {};
            const text = JSON.stringify(capabilities);
            return changed(response, binary ? new TextEncoder().encode(text) : text);
        }
        if (!body || typeof body !== "object" || Array.isArray(body)) return {};
    } else {
        buffer = new ByteBuffer(input);
        processor = WeatherKit.getProcessor(parameters.version);
        ({ json: body, failures } = processor.decodeWithReport(buffer, names));
    }
    const patch = await changes(
        body,
        names,
        failures,
        {
            ...parameters,
            format: json ? "json" : "flatbuffer",
            weatherKitLanguage: body.weatherAlerts?.metadata?.language,
        },
        context,
        fallback,
    );
    if (!Object.keys(patch).length) return {};
    if (!json) {
        const compiled = new Set();
        const output = processor.encode(buffer, patch, compiled);
        report(patch, body, context, compiled);
        // An unsuccessful compile returns a view of the original arena.
        if (output.buffer === input.buffer && output.byteOffset === input.byteOffset && output.byteLength === input.byteLength) return {};
        return changed(response, output);
    }
    const original = { airQuality: body.airQuality };
    const text = JSON.stringify(Object.assign(body, patch));
    report(patch, original, context);
    return changed(response, binary ? new TextEncoder().encode(text) : text);
}

// Empty completion preserves the original wire response, including its validators.
processResponse($request, $response).then(result => $done(result), failure);
