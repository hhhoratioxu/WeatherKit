import { ByteBuffer } from "flatbuffers";
import WeatherKit2 from "../class/WeatherKit2.mjs";
import WeatherKit3 from "../class/WeatherKit3.mjs";
import { commuteZone, notifyCommute } from "./commuteRain.mjs";
import { selectedCWA, cwaChanges } from "./cwaWeather.mjs";
import { localPlace } from "./taiwanWeather.mjs";

export function withoutValidators(headers) {
    const clean = { ...headers };
    for (const key of Object.keys(clean)) {
        if (["content-length", "content-encoding", "etag", "last-modified", "content-md5", "digest", "cache-control"].includes(key.toLowerCase())) delete clean[key];
    }
    clean["Cache-Control"] = "no-store";
    return clean;
}

// The native data for these coordinates must never pass through CN provider replacement.
// A saved location or an unsupported product is opaque to this script.
export async function localTaiwanResponse(response, parameters, format, settings) {
    if (response.status !== 200) return response;
    const wanted = selectedCWA(parameters, settings);
    const place = parameters.dataSets.includes("locationInfo");
    const minute = parameters.dataSets.includes("forecastNextHour") && settings.DataSets?.includes("forecastNextHour") && ["All", "Heavy"].includes(settings.NextHour?.Commute) && commuteZone(settings.NextHour.CommuteArea, parameters);
    if (!place && !minute && !wanted.length) return response;
    try {
        let root, bytes, codec;
        if (format === "application/vnd.apple.flatbuffer") {
            const source = response.bodyBytes ?? response.body;
            if (!source?.byteLength || source.byteLength > 4 * 1024 * 1024) return response;
            bytes = new ByteBuffer(source instanceof Uint8Array ? source : new Uint8Array(source));
            codec = parameters.version === "v2" ? WeatherKit2 : WeatherKit3;
            const names = [...wanted];
            if (place) names.push("locationInfo");
            if (minute) names.push("forecastNextHour");
            const { json, failures } = codec.decodeWithReport(bytes, names);
            if (failures.length) return response;
            root = json;
        } else if (["application/json", "text/json"].includes(format)) {
            const source = response.bodyBytes ?? response.body;
            if (source?.byteLength > 4 * 1024 * 1024) return response;
            const text = typeof source === "string" ? source : new TextDecoder("utf-8", { fatal: true }).decode(source);
            if (typeof text !== "string" || text.length > 4 * 1024 * 1024) return response;
            root = JSON.parse(text);
        } else return response;
        if (!root || typeof root !== "object" || Array.isArray(root)) return response;
        let output = response;
        const changes = wanted.length ? await cwaChanges(parameters, wanted, root, codec === WeatherKit3) : {};
        if (place) {
            const locationInfo = localPlace(root.locationInfo);
            if (locationInfo !== root.locationInfo) changes.locationInfo = locationInfo;
        }
        if (Object.keys(changes).length) {
            const body = codec ? codec.encode(bytes, changes) : JSON.stringify({ ...root, ...changes });
            output = { ...response, body, bodyBytes: undefined, headers: withoutValidators(response.headers) };
        }
        if (minute) notifyCommute(settings.NextHour, parameters, parameters.dataSets, () => root.forecastNextHour);
        return output;
    } catch {
        return response;
    }
}
