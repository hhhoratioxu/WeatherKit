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

// Called only after a response is ready. The experiment must never affect the weather response.
export function notifyCommute(settings, parameters, dataSets, readForecast) {
    try {
        if ($app !== "Surge" || !["All", "Heavy"].includes(settings?.Commute) || !dataSets.includes("forecastNextHour")) return;
        if (typeof $notification?.post !== "function" || typeof $persistentStore?.write !== "function") return;
        const now = Date.now() / 1000;
        if (!inCommuteWindow(settings.CommuteHours, new Date(now * 1000))) return;
        const area = grid(parameters);
        if (area == null) return;
        const forecast = readForecast();
        const event = rainEvent(forecast, now, settings.Commute);
        if (!event) return;
        const { start, through, kind, at } = event;
        const raw = $persistentStore.read(key);
        const records = raw && raw.length < 4096 ? JSON.parse(raw) : [];
        const recent = records.filter(r => r?.through + 180 > now && r.through <= now + coverage + 60);
        if (recent.some(r => r.area === area && r.start < through + 180 && start < r.through + 180 && (r.kind === kind || (r.kind === "heavy" && kind === "start")))) return;
        recent.push({ area, start, through, kind });
        if (!$persistentStore.write(JSON.stringify(recent.slice(-16)), key)) return;
        const minutes = Math.max(0, Math.ceil((at - now) / 60));
        const title = { start: "预计开始下雨", end: "预计降雨结束", heavy: "预计有强降雨" }[kind];
        const source = forecast.metadata.providerName;
        const subtitle = ["Apple", "Apple Weather", "彩云天气", "和风天气"].includes(source) ? source : "分钟降水预报";
        $notification.post("WeatherKit · 通勤降雨", subtitle, minutes ? `约 ${minutes} 分钟后${title}。` : "当前预报有强降雨。");
    } catch {
        // A malformed slot, unavailable store or notification error must not interrupt $done.
    }
}
