// Deterministic allocation proxy, independent of RSS or garbage collection.
// Counts explicit new Uint8Array(length), excluding the fixture input buffer.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { fixture } from "./fixtures.mjs";
import { script } from "./replay.mjs";

const before = readFileSync(process.argv[2], "utf8");
const reference = createHash("sha256").update(before).digest("hex");
const pre2 = reference === "29c869bb87dd278afb75f4ac511b3bd156c2f028c0665ff3e811e85d2406ad57";
assert.ok(pre2 || reference === "7f7fc7c107c3b0712bbf84db67a6f5b89ccdf1f0f17fba61a79d8bcec496a175");
const after = readFileSync("dist/surge/response.surge.bundle.js", "utf8");

async function profile(f, bundle) {
    const sizes = [];
    class Tracked extends Uint8Array {
        constructor(...args) {
            super(...args);
            if (typeof args[0] === "number") sizes.push(this.length);
        }
    }
    const payload = await new Promise(resolve =>
        runInNewContext(
            script(f, bundle),
            {
                URL,
                TextEncoder,
                TextDecoder,
                Uint8Array: Tracked,
                ArrayBuffer,
                atob,
                btoa,
                setTimeout,
                queueMicrotask,
                $environment: { "surge-version": "test" },
                $script: { startTime: f.time / 1000 },
                console: { log: () => {} },
                $done: resolve,
            },
            { timeout: 3000 },
        ),
    );
    assert.equal(sizes.shift(), Buffer.from(f.bytes, "base64").length);
    return { ...JSON.parse(payload.body), allocated: sizes.reduce((sum, n) => sum + n, 0) };
}
for (const scenario of ["match", "mixed", "aq", "offset", "outside"]) {
    const f = fixture("v3", scenario);
    const base = await profile(f, before);
    const pre = await profile(f, after);
    assert.equal(pre.bytes, !pre2 && scenario === "offset" ? f.bytes : base.bytes);
    assert.deepEqual(pre.calls, base.calls);
    assert.ok(pre.allocated <= base.allocated);
    if (scenario === "match" || scenario === "mixed") assert.ok(pre.allocated < base.allocated && pre.allocated > 0);
    console.log(scenario, base.allocated, pre.allocated);
}
