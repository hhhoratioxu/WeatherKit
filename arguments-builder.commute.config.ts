import { defineConfig } from "@iringo/arguments-builder";
import { airQuality, api, calculate, dataSets, logLevel, nextHourFull, output, storage, weather, weatherAlerts } from "./arguments-builder.full.config";

export default defineConfig({
    // The default Surge transform also creates Egern. Add notification controls only to the Surge module.
    output: { surge: { path: output.surge.path } },
    args: [...dataSets, ...weather, ...weatherAlerts, ...nextHourFull, ...airQuality, ...calculate, ...api, ...storage, ...logLevel],
});
