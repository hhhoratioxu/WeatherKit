// Exercise the real Surge profile parser without loading a profile or changing modules.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { expand, moduleText } from "./fixtures.mjs";

const sc = process.env.SURGE_CLI ?? "/Applications/Surge.app/Contents/Applications/surge-cli";
const dir = mkdtempSync(join(tmpdir(), "WeatherKit-Surge-"));
try {
    const variants = [
        {},
        { Storage: "PersistentStore" },
        { Storage: "database" },
        { "AirQuality.Calculate.Algorithm": "WAQI_InstantCast_US", LogLevel: "INFO" },
        { DataSets: "forecastHourly,forecastDaily", "Weather.Provider": "QWeather" },
        { DataSets: "airQuality", LogLevel: "OFF" },
        { "WeatherAlerts.Provider": "QWeather", LogLevel: "DEBUG" },
        { "NextHour.Provider": "WeatherKit", "Weather.Provider": "WeatherKit" },
    ];
    for (const options of variants) {
        const profile =
            "[General]\n\n" +
            expand(moduleText.slice(moduleText.indexOf("[Rule]")), options)
                .replace("[Map Local]", "FINAL,DIRECT\n\n[Map Local]")
                .replace("hostname = %APPEND% ", "hostname = ");
        assert.doesNotMatch(profile, /\{\{\{/);
        const path = join(dir, "test.conf");
        writeFileSync(path, profile, { mode: 0o600 });
        execFileSync(sc, ["--check", path], { stdio: "pipe" });
    }
    console.log("Surge --check passed for " + variants.length + " isolated profiles");
} finally {
    rmSync(dir, { recursive: true, force: true });
}
