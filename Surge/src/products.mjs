import { InjectAirQuality, InjectCurrentWeather, InjectForecastNextHour, InjectWeatherAlerts } from "../../src/process/Response.mjs";
import ColorfulClouds from "../../src/class/ColorfulClouds.mjs";
import QWeather from "../../src/class/QWeather.mjs";
import WAQI from "../../src/class/WAQI.mjs";
import { forecast } from "./forecast.mjs";
import { info, warn } from "./log.mjs";

const forecasts = new Set(["currentWeather", "forecastDaily", "forecastHourly"]);

export function selected(parameters, { Settings, Configs }, supported) {
    const wanted = new Set();
    for (const key of parameters.dataSets) {
        if (!Settings.DataSets.includes(key)) continue;
        const name = Configs.DataSets[key] ?? key;
        if (!supported.includes(name)) continue;
        if (forecasts.has(name)) {
            if (!Settings.Weather?.Replace?.includes(parameters.country)) {
                info(name, "沿用 Apple · 当前地区未启用替换");
                continue;
            }
            if (!["ColorfulClouds", "QWeather"].includes(Settings.Weather.Provider)) {
                info(name, "沿用 Apple");
                continue;
            }
        }
        if ((name === "weatherAlerts" && Settings.WeatherAlerts?.Provider === "WeatherKit") || (name === "forecastNextHour" && Settings.NextHour?.Provider === "WeatherKit")) {
            info(name, "沿用 Apple");
            continue;
        }
        wanted.add(name);
    }
    return [...wanted];
}

function providers(parameters, settings, defaults) {
    const api = settings.API;
    let clouds, qweather, waqi;
    return {
        country: parameters.country,
        version: parameters.version,
        get colorfulClouds() {
            return (clouds ??= new ColorfulClouds(parameters, api?.ColorfulClouds?.Token || defaults.colorfulClouds));
        },
        get qWeather() {
            return (qweather ??= new QWeather(parameters, api?.QWeather?.Token || defaults.qWeather, api?.QWeather?.Host));
        },
        get waqi() {
            return (waqi ??= new WAQI(parameters, api?.WAQI?.Token));
        },
    };
}

// Upstream mutates some AQ/alert fields. Only those products need a private copy.
function copy(value) {
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(copy);
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copy(item)]));
}

export function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a) && a.length !== b.length) return false;
    for (const key in a) if (Object.hasOwn(a, key) && !same(a[key], Object.hasOwn(b, key) ? b[key] : undefined)) return false;
    for (const key in b) if (Object.hasOwn(b, key) && b[key] !== undefined && !Object.hasOwn(a, key)) return false;
    return true;
}

function update(name, old, { Settings, Caches }, env) {
    switch (name) {
        case "airQuality":
            return InjectAirQuality(copy(old), Settings, Caches, env);
        case "currentWeather":
            return InjectCurrentWeather(old, Settings, env);
        case "forecastDaily":
        case "forecastHourly":
            return forecast(old, name === "forecastDaily", Settings.Weather.Provider, env);
        case "forecastNextHour":
            return old ?? InjectForecastNextHour(old, Settings, env);
        case "weatherAlerts":
            return InjectWeatherAlerts(copy(old), Settings, env);
    }
}

function summary(name, value, settings) {
    if (name === "airQuality") {
        switch (value.scale) {
            case "EPA_NowCast":
                return "美国标准";
            case "EU.EAQI":
                return "欧盟标准";
            case "HJ6332012":
                return "中国标准";
            default:
                return "已更新";
        }
    }
    const source = name === "weatherAlerts" ? settings.WeatherAlerts?.Provider : name === "forecastNextHour" ? settings.NextHour?.Provider : settings.Weather?.Provider;
    return source === "ColorfulClouds" ? "已使用彩云天气" : source === "QWeather" || source === "QWeatherWeb" ? "已使用和风天气" : "已更新";
}

export async function changes(body, names, failures, parameters, context, defaults) {
    const env = providers(parameters, context.Settings, defaults);
    const patch = {};
    await Promise.all(
        names.map(async name => {
            if (failures?.some(failure => failure.name === name)) return warn();
            try {
                const original = body[name];
                const result = await update(name, original, context, env);
                if (result?.metadata && result.metadata.temporarilyUnavailable !== true && !same(original, result)) {
                    patch[name] = result;
                    info(name, summary(name, result, context.Settings));
                } else info(name, "沿用 Apple");
            } catch {
                warn();
            }
        }),
    );
    return patch;
}
