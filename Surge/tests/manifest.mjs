import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { edge, edgeCases, requestCases } from "./edge.mjs";
import { fixture, suite } from "./fixtures.mjs";
import { script } from "./replay.mjs";

const baseline = process.argv[2];
const dir = "dist/surge-replays";
mkdirSync(dir, { recursive: true });
for (const kind of ["request", "response"]) {
    const orig = kind + ".bundle.js",
        current = kind + ".surge.bundle.js";
    copyFileSync(join(baseline, current), join(dir, orig));
    copyFileSync("dist/surge/" + current, join(dir, current));
}
const manifest = [];
function add(f, side) {
    const file = (f.request ? "request" : "response") + (side === "base" ? "" : ".surge") + ".bundle.js";
    const name = side + "/" + f.name;
    manifest.push({ name, file, argument: f.argument, script: script(f, "/* Insert the verified bundle here. */") });
}
const all = [...suite(), ...requestCases(), ...edgeCases()];
for (const level of ["INFO", "WARN", "DEBUG", "ALL", "OFF"]) {
    for (const req of [false, true]) {
        const f = fixture("json", "aq", { LogLevel: level });
        f.name = "log-" + (req ? "req-" : "res-") + level;
        f.saved = true;
        if (req) {
            f.request = true;
            f.url = "https://weatherkit.apple.com/api/v1/airQualityScale/en-US/US.2604?trace=WK_PRIVATE_QUERY";
        }
        all.push(f);
    }
}
for (const f of all) for (const side of ["base", "pre"]) add(f, side);
writeFileSync(join(dir, "correct.json"), JSON.stringify(manifest));
writeFileSync(join(dir, "all.json"), JSON.stringify(all));
manifest.length = 0;
const matrix = [
    ["json", "match"],
    ["v3", "match"],
    ["v3", "offset"],
    ["v3", "outside"],
    ["json", "aq"],
    ["v3", "aq"],
    ["json", "current"],
    ["v3", "mixed"],
    ["v3", "disabled"],
    ["v3", "offline"],
    ["v3", "shared-three"],
    ["v3", "fresh"],
];
for (let j = 0; j < 6; j++)
    for (const [format, scenario] of matrix) {
        const f = ["shared-three", "fresh"].includes(scenario) ? edge(format, scenario) : fixture(format, scenario);
        f.argument = f.argument.replace('LogLevel="INFO"', 'LogLevel="WARN"');
        f.name += ":" + j;
        f.repeat = 12;
        for (const side of j % 2 ? ["pre", "base"] : ["base", "pre"]) add(f, side);
    }
writeFileSync(join(dir, "memory.json"), JSON.stringify(manifest));
