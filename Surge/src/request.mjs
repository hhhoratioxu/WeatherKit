import { Request } from "../../src/process/Request.mjs";
import { failure } from "./log.mjs";

// Request may synthesize an AQ legend or redirect to the alert detail page.
Request({ ...$request, headers: { ...$request.headers } }).then(({ $request: request, $response: response }) => {
    if (!response) return $done(request);
    for (const key of Object.keys(response.headers ?? {})) {
        if (key.toLowerCase() === "content-encoding") response.headers[key] = "identity";
    }
    $done({ response });
}, failure);
