import { Console, fetch } from "@nsnanocat/util";
import { cwaTown } from "./cwaTown.mjs";

const offset = 8 * 3600;
const day = 86400;
const feeds = {
    currentWeather: ["GT/TableData_GT_T_", "GT", "CurrentProvider"],
    forecastHourly: ["3hr/ChartData_3hr_T_", "TempArray_3hr", "HourlyProvider"],
    forecastDaily: ["week/ChartData_Week_T_", "TempArray_Week", "DailyProvider"],
};

function dateAt(seconds) {
    return new Date((seconds + offset) * 1000);
}

// CWA's public town tables contain a local month/day, including at year rollover.
function timeNear(now, month, date, hour, minute = 0) {
    const year = dateAt(now).getUTCFullYear();
    let best;
    for (const y of [year, year - 1, year + 1]) {
        const ms = Date.UTC(y, month - 1, date, hour, minute);
        const d = new Date(ms);
        if (d.getUTCMonth() + 1 !== +month || d.getUTCDate() !== +date || d.getUTCHours() !== +hour || d.getUTCMinutes() !== +minute) continue;
        const candidate = ms / 1000 - offset;
        if (best == null || Math.abs(now - candidate) < Math.abs(now - best)) best = candidate;
    }
    return best;
}

// Read only one data literal from the CWA website. Never run downloaded JavaScript.
function literal(text, key, start = 0) {
    const pos = text.indexOf(key, start);
    if (pos < 0) return;
    const first = text.indexOf("{", pos + key.length);
    if (first < 0 || first - pos - key.length > 8 || text.slice(pos + key.length, first).trim()) return;
    let level = 0,
        quote = "";
    const limit = Math.min(text.length, first + 16384);
    for (let i = first; i < limit; i++) {
        const c = text[i];
        if (quote) {
            if (c === "\\") return;
            if (c === quote) quote = "";
        } else if (c === "'" || c === '"') quote = c;
        else if (c === "{") level++;
        else if (c === "}" && --level === 0) {
            const slice = text.slice(first, i + 1);
            return JSON.parse(slice.replace(/'([^'\r\n]*)'/g, (_, s) => JSON.stringify(s)));
        }
    }
}

function numeric(n, low = -65, high = 65) {
    if (typeof n === "string" && /^-?\d{1,3}(?:\.\d+)?$/.test(n)) n = Number(n);
    return Number.isFinite(n) && n >= low && n <= high ? n : undefined;
}

function current(text, data, now) {
    const match = /^(\d{2})\/(\d{2})<br>[^<]+<br>(\d{2}):(\d{2})$/.exec(literal(text, "var GT_Time =")?.C);
    if (!match) return;
    const at = timeNear(now, ...match.slice(1));
    const temperature = numeric(data.C_T),
        temperatureApparent = numeric(data.C_AT),
        humidity = numeric(data.RH, 0, 100);
    if (!(at <= now + 300 && at >= now - 5400) || temperature == null || temperatureApparent == null || humidity == null) return;
    return { temperature, temperatureApparent, humidity, asOf: at };
}

// Only use explicitly reported, unambiguous sky types. Unmapped weather stays with Apple.
function conditions(weather, vector) {
    const name = weather?.[1];
    const code =
        typeof name === "string" && /^(?:多雲|陰|陰時多雲|多雲時陰)?(?:有|短暫)?(?:陣雨|雨)$/.test(name) ? "RAIN" : { 晴: "CLEAR", 晴天: "CLEAR", 晴時多雲: "MOSTLY_CLEAR", 多雲時晴: "PARTLY_CLOUDY", 多雲: "PARTLY_CLOUDY", 多雲時陰: "MOSTLY_CLOUDY", 陰時多雲: "MOSTLY_CLOUDY", 陰: "CLOUDY", 陰天: "CLOUDY" }[name];
    if (typeof code !== "string") return {};
    return { conditionCode: vector ? [code] : code };
}

function forecast(text, data, now, daily, vector) {
    const update = /^\/\/ Updated: (\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d)/m.exec(text);
    if (!update) return;
    const stamp = timeNear(now, ...update.slice(2, 6));
    if (!(stamp <= now + 300 && stamp >= now - (daily ? 12 : 4) * 3600) || dateAt(stamp).getUTCFullYear() !== +update[1]) return;
    const labels = literal(text, daily ? "var Time_Week =" : "var Time_3hr =")?.C;
    if (!Array.isArray(labels) || !labels.length || labels.length > 96) return;
    const temperatures = data.C?.T;
    const apparent = data.C?.AT;
    const arrays = daily ? [temperatures?.H, temperatures?.L] : [temperatures, apparent];
    if (!arrays.every(a => Array.isArray(a) && a.length === labels.length)) return;
    const result = new Map();
    let last;
    for (let i = 0; i < labels.length; i++) {
        const plain = String(labels[i]).replace(/<[^>]*>/g, "");
        const parts = (daily ? /^(\d\d)\/(\d\d)\([^)]+\)(白天|晚上)$/ : /^(\d\d) (\d\d)\/(\d\d)\([^)]+\)$/).exec(plain);
        if (!parts) return;
        const time = daily ? timeNear(now, parts[1], parts[2], 0) : timeNear(now, parts[2], parts[3], parts[1]);
        if (time == null || time < now - day || time > now + 8 * day || (last != null && time < last)) return;
        const wx = Array.isArray(data.Wx?.C) && data.Wx.C.length === labels.length ? data.Wx.C[i] : undefined;
        if (daily) {
            if (parts[3] !== "白天") {
                last = time;
                continue;
            }
            if (result.has(time)) return;
            const night = String(labels[i + 1]).replace(/<[^>]*>/g, "");
            if (!night.endsWith("晚上") || night.slice(0, 5) !== plain.slice(0, 5)) continue;
            const temperatureMax = numeric(temperatures.H[i]),
                temperatureMin = numeric(temperatures.L[i + 1]);
            if (temperatureMax != null && temperatureMin != null && temperatureMax >= temperatureMin && time + day > now) result.set(time, { temperatureMax, temperatureMin });
        } else {
            if (time === last) return;
            const temperature = numeric(temperatures[i]),
                temperatureApparent = numeric(apparent[i]);
            if (temperature != null && temperatureApparent != null && time + 3600 > now) result.set(time, { temperature, temperatureApparent, ...conditions(wx, vector) });
        }
        last = time;
    }
    return result.size ? result : undefined;
}

export function parseCWA(name, tid, text, now, vector = false) {
    if (typeof text !== "string" || text.length > 256 * 1024 || !/^\d{7}$/.test(tid)) return;
    try {
        const table = "var " + feeds[name][1] + " =";
        const at = text.indexOf(table);
        if (at < 0) return;
        const start = at + table.length;
        const key = "'" + tid + "':";
        const index = text.indexOf(key, start);
        // Accept one complete final map, never a row from a later statement.
        if (index < 0 || index !== text.lastIndexOf(key) || text.indexOf(table, start) >= 0 || text.slice(start).trimStart()[0] !== "{" || text.indexOf(";", start) !== text.trimEnd().length - 1 || !text.trimEnd().endsWith("};")) return;
        const row = literal(text, key, index);
        if (!row) return;
        return name === "currentWeather" ? current(text, row, now) : forecast(text, row, now, name === "forecastDaily", vector);
    } catch {
        return;
    }
}

export function selectedCWA(parameters, settings) {
    if (settings.Weather?.Mode !== "Replace" || String(settings.Weather.Taiwan).trim().toLowerCase() !== "cwa") return [];
    return Object.keys(feeds).filter(k => parameters.dataSets.includes(k) && settings.DataSets?.includes(k) && settings.Weather[feeds[k][2]] !== "WeatherKit");
}

function merge(name, product, fresh, tid) {
    if (!fresh) return;
    let updated;
    if (name === "currentWeather") {
        updated = { ...product, ...fresh };
    } else {
        const key = name === "forecastDaily" ? "days" : "hours";
        const rows = product[key];
        let merged;
        for (let i = 0; i < rows.length; i++) {
            const change = fresh.get(rows[i]?.forecastStart);
            if (!change) continue;
            merged ??= rows.slice();
            merged[i] = { ...rows[i], ...change };
            if (key === "days") {
                delete merged[i].temperatureMaxTime;
                delete merged[i].temperatureMinTime;
            }
        }
        if (!merged) return;
        updated = { ...product, [key]: merged };
    }
    updated.metadata = { ...product.metadata, providerName: "中央氣象署 + Apple Weather", attributionUrl: "https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=" + tid };
    delete updated.metadata.providerLogo;
    return updated;
}

export async function cwaChanges(parameters, names, root, vector) {
    const changes = {};
    const wanted = names.filter(name => {
        const p = root[name];
        if (!p?.metadata || p.metadata.temporarilyUnavailable || typeof p.metadata !== "object" || Array.isArray(p.metadata)) return false;
        if (name === "currentWeather") return Number.isFinite(p.temperature);
        const rows = name === "forecastDaily" ? p.days : p.hours;
        return Array.isArray(rows) && rows.length > 0 && rows.length <= 512 && rows.some(r => Number.isFinite(r?.forecastStart));
    });
    if (!wanted.length) return changes;
    const tid = cwaTown(parameters.latitude, parameters.longitude);
    if (!tid) return changes;
    const county = tid[0] === "6" ? tid.slice(0, 2) : tid.slice(0, 5);
    const now = Math.floor(Date.now() / 1000);
    const date = dateAt(now).toISOString();
    const bucket = date.slice(0, 13).replace(/[-T]/g, "") + "-" + date[14];
    await Promise.all(
        wanted.map(async name => {
            try {
                const url = "https://www.cwa.gov.tw/Data/js/" + feeds[name][0] + county + ".js?T=" + bucket;
                const response = await fetch({ url, method: "GET", timeout: 3, redirection: false, headers: { Accept: "application/javascript" } });
                if (response?.status !== 200) return;
                // The observation table itself omits the year. Honor a supplied file timestamp too.
                const modified = response.headers?.["Last-Modified"] ?? response.headers?.["last-modified"];
                if (name === "currentWeather" && modified != null) {
                    const fileTime = Date.parse(modified) / 1000;
                    if (!(fileTime >= now - 5400 && fileTime <= now + 300)) return;
                }
                const fresh = parseCWA(name, tid, response.body, now, vector);
                const product = merge(name, root[name], fresh, tid);
                if (product) changes[name] = product;
            } catch {
                // Each product independently retains Apple on timeout or transport errors.
            } finally {
                Console.info("台湾天气", name, changes[name] ? "已合入中央气象署数据" : "保留 Apple");
            }
        }),
    );
    return changes;
}
