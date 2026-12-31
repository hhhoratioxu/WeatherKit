import { Console } from "@nsnanocat/util";

// Log only fixed labels chosen by the script. URLs, arguments, errors, raw
// provider names and response bodies must never reach the console.
const labels = {
    currentWeather: "实况",
    forecastDaily: "每日预报",
    forecastHourly: "小时预报",
    forecastNextHour: "分钟降水",
    airQuality: "空气质量",
    weatherAlerts: "天气预警",
};
export function info(name, message) {
    if (["INFO", "DEBUG", "ALL"].includes(Console.logLevel)) console.log("WeatherKit · " + labels[name] + " · " + message);
}
export function warn() {
    if (!["OFF", "ERROR"].includes(Console.logLevel)) console.log("WeatherKit · 数据不可用，沿用 Apple");
}
export function failure() {
    if (Console.logLevel !== "OFF") console.log("WeatherKit · 处理失败，保留原始数据");
    $done({});
}

export function settingWarning(name, reason) {
    if (!["OFF", "ERROR"].includes(Console.logLevel)) console.log("WeatherKit · " + labels[name] + " · " + reason);
}
