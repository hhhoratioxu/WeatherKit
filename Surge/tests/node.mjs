import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { script } from "./replay.mjs";

const bundles = Object.fromEntries(["request", "response"].map(name => [name, readFileSync("dist/surge/" + name + ".surge.bundle.js", "utf8")]));
export function run(f, localArgument = false) {
    const logs = [];
    const log = (...args) => logs.push(args.join(" "));
    const source = script(f, bundles[f.request ? "request" : "response"]);
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out: " + f.name)), 5000);
        runInNewContext(
            localArgument ? "(($argument)=>{" + source + "})(incoming)" : source,
            {
                URL,
                TextEncoder,
                TextDecoder,
                Uint8Array,
                ArrayBuffer,
                atob,
                btoa,
                setTimeout,
                clearTimeout,
                queueMicrotask,
                incoming: f.argument,
                $environment: { "surge-version": "test" },
                $script: { startTime: f.time / 1000 },
                console: { log, debug: log, warn: log, error: log, info: log },
                $done: value => {
                    clearTimeout(timer);
                    resolve({ ...JSON.parse(value.body), logs: logs.join("\n") });
                },
            },
            { timeout: 2000 },
        );
    });
}
