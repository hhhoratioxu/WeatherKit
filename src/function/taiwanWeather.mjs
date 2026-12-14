import { $app } from "@nsnanocat/util";
import coast from "./taiwanCoast.mjs";

// Only the location being viewed counts. Never use the user's locale, IP or device region.
export function inTaiwan(latitude, longitude) {
    if (!(latitude >= 21 && latitude < 27 && longitude >= 118 && longitude < 123)) return false;
    const x = (longitude - 118) * 10000;
    const y = (latitude - 21) * 10000;
    for (const [left, bottom, right, top, ring] of coast) {
        if (x < left || x > right || y < bottom || y > top) continue;
        let inside = false;
        let a = ring.at(-1);
        for (const b of ring) {
            const ay = a & 65535;
            const by = b & 65535;
            if (ay > y !== by > y && x < (a >>> 16) + (((b >>> 16) - (a >>> 16)) * (y - ay)) / (by - ay)) inside = !inside;
            a = b;
        }
        if (inside) return true;
    }
    return false;
}

export function taiwanMode(settings) {
    if (!["Surge", "Egern"].includes($app) || settings?.Mode === "Apple") return;
    const choice = String(settings?.Taiwan ?? "")
        .trim()
        .toLowerCase();
    if (choice === "cwa" || choice === "local") return choice;
}

// An unsafe query cannot be rewritten, but still must not fall through to CN providers.
export function taiwanLocation(url, request, settings) {
    if (!taiwanMode(settings) || url.hostname !== "weatherkit.apple.com" || url.protocol !== "https:" || url.port || url.username || url.password) return false;
    const pair = /^\/api\/(?:v[23]\/weather\/[a-zA-Z0-9_-]+|v1\/availability)\/(2[1-6](?:\.\d+)?)\/(11[89](?:\.\d+)?|12[0-2](?:\.\d+)?)\/?$/.exec(url.pathname);
    return !!pair && inTaiwan(Number(pair[1]), Number(pair[2]));
}

export function safeTaiwanQuery(url, request) {
    if (request.method?.toUpperCase() !== "GET" || url.pathname.endsWith("/") || url.pathname.includes("_")) return false;
    const countries = url.searchParams.getAll("country");
    const zones = url.searchParams.getAll("timezone");
    if (countries.length > 1 || zones.length > 1) return false;
    if (countries.length && !/^(CN|TW)$/i.test(countries[0])) return false;
    if (zones.length && !["Asia/Shanghai", "Asia/Taipei"].includes(zones[0])) return false;
    return !url.searchParams.has("signature") && url.searchParams.getAll("dataSets").length <= 1;
}

// Keep the exact wire representation of other query parameters (including dataSets and clientMetadata).
export function taiwanRequest(request, url) {
    const [before, fragment] = request.url.split(/#(.*)/s);
    const i = before.indexOf("?");
    const parts = i < 0 || i === before.length - 1 ? [] : before.slice(i + 1).split("&");
    const change = (key, value) => {
        const old = url.searchParams.get(key);
        if (old === value) return;
        if (old === null) parts.push(key + "=" + value);
        else {
            const n = parts.findIndex(field => decodeURIComponent(field.split("=")[0]) === key);
            if (n < 0) throw new Error("Ambiguous weather parameter");
            parts[n] = key + "=" + (parts[n].includes("%2F") || parts[n].includes("%2f") ? encodeURIComponent(value) : value);
        }
    };
    try {
        change("country", "TW");
        if (url.pathname.includes("/weather/") || url.searchParams.has("timezone")) change("timezone", "Asia/Taipei");
    } catch {
        return request;
    }
    const next = (i < 0 ? before : before.slice(0, i)) + "?" + parts.join("&") + (fragment === undefined ? "" : "#" + fragment);
    if (next === request.url) return request;
    const headers = { ...request.headers };
    for (const key of Object.keys(headers)) if (/^if-(?:none-match|modified-since)$/i.test(key)) delete headers[key];
    return { ...request, url: next, headers };
}

function localName(name) {
    return name
        .replace(/(^|[，,、\s(（])(?:中国|中國)?(台湾|台灣|臺灣)省/gu, "$1$2")
        .replace(/(^|[，,、\s(（])(?:中国|中國)(台湾|台灣|臺灣)(?=$|[，,、\s)）])/gu, "$1$2")
        .replace(/\bTaiwan,?\s+(?:Province,?\s+)?(?:of\s+)?China\b/gi, "Taiwan")
        .replace(/\bTaibei\b/g, "Taipei");
}

// Location labels only. Never invent a place, a provider, or a warning.
export function localPlace(location) {
    if (!location || typeof location !== "object" || Array.isArray(location)) return location;
    let result = location;
    for (const key of ["primaryName", "preciseName", "secondaryName", "timeZone", "countryCode"]) {
        const original = location[key];
        if (typeof original !== "string") continue;
        const next = key === "countryCode" ? (original === "CN" ? "TW" : original) : key === "timeZone" ? (original === "Asia/Shanghai" ? "Asia/Taipei" : original) : localName(original);
        if (next === original) continue;
        if (result === location) result = { ...location };
        result[key] = next;
    }
    return result;
}
