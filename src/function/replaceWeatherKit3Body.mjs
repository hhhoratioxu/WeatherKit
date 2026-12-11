const originalBodyHeaders = new Set([
    "content-length",
    "content-encoding",
    "etag",
    "last-modified",
    "content-md5",
    "digest",
    "cache-control",
]);

export default function replaceWeatherKit3Body(response, body) {
    for (const name of Object.keys(response.headers)) {
        if (originalBodyHeaders.has(name.toLowerCase())) delete response.headers[name];
    }
    response.headers["Cache-Control"] = "no-store";
    response.bodyBytes = undefined;
    response.body = body;
    return response;
}
