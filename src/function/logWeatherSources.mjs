import { Console } from "@nsnanocat/util";

const products = {
    currentWeather: "实况",
    forecastHourly: "小时预报",
    forecastDaily: "每日预报",
};
const sources = { ColorfulClouds: "彩云天气", QWeather: "和风天气" };

export default function logWeatherSources(settings, { country, dataSets }) {
    if (!globalThis.$environment?.["surge-version"] || !["INFO", "DEBUG", "ALL"].includes(Console.logLevel)) return;
    const weather = settings.Weather;
    const source = Object.hasOwn(sources, weather?.Provider) ? sources[weather.Provider] : undefined;
    let reason;
    if (!source) reason = "设置使用 Apple 数据";
    else if (!weather.Replace?.includes(country)) reason = "当前地区未启用替换";

    return getAppliedSource => {
        for (const product of new Set(dataSets)) {
            if (!Object.hasOwn(products, product) || !settings.DataSets.includes(product)) continue;
            let applied = false;
            if (!reason && getAppliedSource) {
                try {
                    applied = getAppliedSource(product) === source;
                } catch {
                    // A missing or invalid output product has no replacement to report.
                }
            }
            const result = applied ? `已使用${source}` : `沿用 Apple · ${reason ?? "未取得可用替换"}`;
            Console.info(`[WeatherKit] ${products[product]} · ${result}`);
        }
    };
}
