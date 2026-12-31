import AirQuality from "../../src/class/AirQuality.mjs";
import ColorfulClouds from "../../src/class/ColorfulClouds.mjs";
import QWeather from "../../src/class/QWeather.mjs";
import WAQI from "../../src/class/WAQI.mjs";
import { InjectAirQuality, InjectCurrentWeather, InjectForecastNextHour, InjectWeatherAlerts } from "../../src/process/Response.mjs";
import { forecast } from "./forecast.mjs";
import { info, settingWarning, warn } from "./log.mjs";
import { validWindow } from "./minutes.mjs";

const forecasts = new Set(["currentWeather", "forecastDaily", "forecastHourly"]);

export function selected(parameters, { Settings, Configs }, supported) {
    const wanted = new Set();
    for (const key of parameters.dataSets) {
        if (!Settings.DataSets.includes(key)) continue;
        const name = Configs.DataSets[key] ?? key;
        if (!supported.includes(name)) continue;
        const provider = forecasts.has(name) ? Settings.Weather?.Provider : name === "weatherAlerts" ? Settings.WeatherAlerts?.Provider : name === "forecastNextHour" ? Settings.NextHour?.Provider : undefined;
        if (provider === "WeatherKit") {
            info(name, "沿用 Apple");
            continue;
        }
        if (name !== "airQuality" && !["ColorfulClouds", "QWeather"].includes(provider) && !(name === "weatherAlerts" && provider === "QWeatherWeb")) {
            settingWarning(name, "数据源无效，沿用 Apple");
            continue;
        }
        if (forecasts.has(name) && !Settings.Weather?.Replace?.includes(parameters.country)) {
            info(name, "沿用 Apple · 当前地区未启用替换");
            continue;
        }
        wanted.add(name);
    }
    return [...wanted];
}

function providers(parameters, settings, defaults) {
    const api = settings.API;
    let clouds, qweather, waqi;
    function token(value, fallback) {
        const key = value || fallback;
        if (typeof key === "string" && key.trim()) return key;
        throw credentialError;
    }
    return {
        country: parameters.country,
        version: parameters.version,
        get colorfulClouds() {
            clouds ??= new ColorfulClouds(parameters, token(api?.ColorfulClouds?.Token, defaults.colorfulClouds));
            return clouds;
        },
        get qWeather() {
            qweather ??= new QWeather(parameters, token(api?.QWeather?.Token, defaults.qWeather), api?.QWeather?.Host);
            return qweather;
        },
        get waqi() {
            waqi ??= new WAQI(parameters, api?.WAQI?.Token);
            return waqi;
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

const credentialError = Symbol();
function calculate(old, settings) {
    const current = settings.AirQuality?.Current;
    return current?.Index?.Provider === "Calculate" && (!old?.pollutants?.length || current.Index.Replace?.some(scale => AirQuality.ScaleMatches(old.scale, scale)));
}

async function update(name, old, { Settings, Caches }, env, outcome) {
    switch (name) {
        case "airQuality": {
            const algorithm = Settings.AirQuality?.Calculate?.Algorithm;
            const current = Settings.AirQuality?.Current;
            if (calculate(old, Settings) && algorithm !== "None" && !Object.hasOwn(AirQuality.Config.Scales, algorithm)) {
                settingWarning(name, "算法无效，沿用 Apple");
                return;
            }
            if (!old?.pollutants?.length && !["ColorfulClouds", "QWeather"].includes(current?.Pollutants?.Provider)) {
                settingWarning(name, "污染物数据源无效，沿用 Apple");
                return;
            }
            return InjectAirQuality(copy(old), Settings, Caches, env);
        }
        case "currentWeather":
            return InjectCurrentWeather(old, Settings, env);
        case "forecastDaily":
        case "forecastHourly":
            return forecast(old, name === "forecastDaily", Settings.Weather.Provider, env, outcome);
        case "forecastNextHour": {
            // An empty but available Apple object may represent dry weather.
            if (old != null && old.metadata?.temporarilyUnavailable !== true) return old;
            const next = await InjectForecastNextHour(undefined, Settings, env);
            if (validWindow(next, Date.now() / 1000)) return next;
            outcome.reason = next?.minutes?.length ? "预报已过期或时间无效，沿用 Apple" : "数据不可用，沿用 Apple";
            return;
        }
        case "weatherAlerts":
            return InjectWeatherAlerts(copy(old), Settings, env);
    }
}

function summary(name, value, old, { Settings, Configs }) {
    if (name === "airQuality") {
        const standard = {
            EPA_NowCast: "美国标准",
            "EU.EAQI": "欧盟标准",
            HJ6332012: "中国标准",
            UBA: "德国标准",
        };
        const result = Object.hasOwn(standard, value.scale) ? standard[value.scale] : "已更新";
        const local = calculate(old, Settings) && Settings.AirQuality.Calculate.Algorithm !== "None";
        return local ? result + " · " + Configs.algorithmOrigin : result;
    }
    const source = name === "weatherAlerts" ? Settings.WeatherAlerts?.Provider : name === "forecastNextHour" ? Settings.NextHour?.Provider : Settings.Weather?.Provider;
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
                const outcome = {};
                const result = await update(name, original, context, env, outcome);
                if (result?.metadata && result.metadata.temporarilyUnavailable !== true && !same(original, result)) {
                    patch[name] = result;
                } else info(name, outcome.reason ?? "沿用 Apple");
            } catch (error) {
                if (error === credentialError) settingWarning(name, "缺少数据源凭据，沿用 Apple");
                else warn();
            }
        }),
    );
    return patch;
}

// Delay success messages until serialization has completed. A binary response
// may contain a mixture of successfully compiled products and original slots.
export function report(patch, body, context, compiled) {
    for (const name of Object.keys(patch)) {
        if (compiled && !compiled.has(name)) info(name, "编码失败，沿用 Apple");
        else info(name, summary(name, patch[name], body[name], context));
    }
}
