import { $app } from "@nsnanocat/util";
import ForecastNextHour from "../class/ForecastNextHour.mjs";

const key = "WeatherKit.Commute.v1";
const lead = 30 * 60;
const coverage = 60 * 60;

export function inCommuteWindow(windows, date) {
    if (!windows) return true;
    const clock = date.getHours() * 60 + date.getMinutes();
    let active = false;
    for (const window of String(windows).split("|")) {
        const match = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.exec(window.trim());
        if (!match) return false;
        const [, h, m, endH, endM] = match.map(Number);
        const start = h * 60 + m;
        const end = endH * 60 + endM;
        if (start === end) return false;
        active ||= start < end ? clock >= start && clock < end : clock >= start || clock < end;
    }
    return active;
}

// FlatBuffers store precipitation type in the summary. Never infer rain from intensity alone.
function classify(minute, summary) {
    const { startTime, precipitationIntensity: amount, perceivedPrecipitationIntensity: perceived } = minute;
    if (!Number.isFinite(amount) || amount < 0) return;
    if (amount === 0) return "dry";
    const condition = minute.condition ?? minute.summaryCondition ?? summary?.find(s => s?.startTime <= startTime && (!s.endTime || startTime < s.endTime))?.condition;
    const types = Array.isArray(condition) ? condition : [condition];
    if (!types.length || !types.every(type => ["DRIZZLE", "RAIN", "HEAVY_RAIN"].includes(type))) return;
    if (types.includes("HEAVY_RAIN") || (Number.isFinite(perceived) && perceived > 2)) return "heavy";
    return "rain";
}

export function rainEvent(forecast, now, mode) {
    if (!["All", "Heavy"].includes(mode) || !ForecastNextHour.hasRemainingMinutes(forecast, now)) return;
    const { metadata, minutes, summary } = forecast;
    if (metadata.expireTime && (!Number.isFinite(metadata.expireTime) || metadata.expireTime <= now)) return;
    if (minutes.length > 180 || (summary != null && (!Array.isArray(summary) || summary.length > 180))) return;
    const index = minutes.findIndex(m => Number.isFinite(m?.startTime) && m.startTime <= now && m.startTime + 60 > now);
    if (index < 0) return;
    const first = minutes[index].startTime;
    let start, heavy, end;
    let through = first;
    for (let i = index; i < minutes.length && through <= now + coverage; i++) {
        const minute = minutes[i];
        if (minute?.startTime !== through) return;
        const state = classify(minute, summary);
        if (!state) return;
        if (state === "dry") {
            if (start != null) {
                end = through;
                break;
            }
        } else {
            start ??= through;
            if (state === "heavy") heavy ??= through;
        }
        through += 60;
    }
    if (start == null || start > now + lead) return;
    const span = { start, through };
    if (heavy <= now + lead) return { ...span, kind: "heavy", at: heavy };
    if (mode === "Heavy") return;
    if (start > now) return { ...span, kind: "start", at: start };
    // The last forecast minute alone does not imply an end to the rain.
    if (end <= now + lead) return { ...span, kind: "end", at: end };
}

function grid({ latitude, longitude }) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!latitude?.toString().trim() || !longitude?.toString().trim() || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return;
    const cell = (Math.round(lat * 10) + 900) * 3601 + Math.round(lon * 10) + 1800;
    return Math.imul(cell, 2654435761) >>> 0;
}

// Request coordinates describe the forecast, not the device. Group nearby stops in the same commute area.
export function commuteZone(selection, parameters) {
    const id = grid(parameters);
    if (id == null) return;
    if (selection === "All") return { area: id, label: "" };
    const shanghai = selection === "Shanghai" || selection === "上海";
    if (!shanghai && (typeof selection !== "string" || !/^-?\d{1,2}(?:\.\d+)?:-?\d{1,3}(?:\.\d+)?:\d{1,3}$/.test(selection.trim()))) return;
    const [lat, lon, radius] = shanghai ? [31.23, 121.47, 35] : selection.trim().split(":").map(Number);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || radius < 1 || radius > 100) return;
    const rad = Math.PI / 180;
    const a = Math.sin(((parameters.latitude - lat) * rad) / 2) ** 2 + Math.cos(lat * rad) * Math.cos(parameters.latitude * rad) * Math.sin(((parameters.longitude - lon) * rad) / 2) ** 2;
    if (a > Math.sin(radius / (2 * 6371)) ** 2) return;
    return { area: grid({ latitude: lat, longitude: lon }), label: shanghai ? "上海附近" : "通勤范围" };
}

function recentEvents(raw, now) {
    if (!raw || typeof raw !== "string" || raw.length > 4096) return [];
    try {
        const records = JSON.parse(raw);
        if (!Array.isArray(records)) return [];
        return records.filter(r => Number.isInteger(r?.area) && Number.isFinite(r.start) && Number.isFinite(r.through) && r.start < r.through && r.through + 180 > now && r.through <= now + coverage + 60 && ["heavy", "start", "end"].includes(r.kind)).slice(-16);
    } catch {
        return [];
    }
}

// Called only after a response is ready. The experiment must never affect the weather response.
export function notifyCommute(settings, parameters, dataSets, readForecast) {
    try {
        if ($app !== "Surge" || !["All", "Heavy"].includes(settings?.Commute) || !dataSets.includes("forecastNextHour")) return;
        if (typeof $notification?.post !== "function" || typeof $persistentStore?.write !== "function") return;
        const now = Date.now() / 1000;
        if (!inCommuteWindow(settings.CommuteHours, new Date(now * 1000))) return;
        const zone = commuteZone(settings.CommuteArea, parameters);
        if (!zone) return;
        const { area, label } = zone;
        const forecast = readForecast();
        const event = rainEvent(forecast, now, settings.Commute);
        if (!event) return;
        const { start, through, kind, at } = event;
        const recent = recentEvents($persistentStore.read(key), now);
        if (recent.some(r => r.area === area && r.start < through + 180 && start < r.through + 180 && (r.kind === kind || (r.kind === "heavy" && kind === "start")))) return;
        const reserved = JSON.stringify([...recent.slice(-15), { area, start, through, kind }]);
        if (!$persistentStore.write(reserved, key)) return;
        const minutes = Math.max(0, Math.ceil((at - now) / 60));
        const title = { start: "预计开始下雨", end: "预计降雨结束", heavy: "预计有强降雨" }[kind];
        const source = forecast.metadata.providerName;
        const subtitle = ["Apple", "Apple Weather", "彩云天气", "和风天气"].includes(source) ? source : "分钟降水预报";
        try {
            $notification.post("WeatherKit · 通勤降雨", label ? `${label} · ${subtitle}` : subtitle, minutes ? `约 ${minutes} 分钟后${title}。` : "当前预报有强降雨。");
        } catch {
            // Do not suppress a retry when the host rejected the post. Leave any newer reservation intact.
            if ($persistentStore.read(key) === reserved) $persistentStore.write(JSON.stringify(recent), key);
        }
    } catch {
        // A malformed slot, unavailable store or notification error must not interrupt $done.
    }
}
