export default {
    name: "weatherkit-storage-argument",
    transform(code, id) {
        if (id.endsWith("/@nsnanocat/util/lib/argument.mjs")) {
            // A WebView wrapper can supply the argument as a local parameter only.
            // Keep the original global input (including Loon objects) whenever present.
            const source = "qs.parse(globalThis.$argument)";
            if (!code.includes(source)) this.error("Review the updated argument initializer before building WeatherKit");
            return { code: code.replace(source, 'qs.parse(globalThis.$argument ?? (typeof $argument === "string" ? $argument : undefined))'), map: null };
        }
        if (!id.endsWith("/@nsnanocat/util/getStorage.mjs")) return null;

        // The utility's argument initializer stores the parsed value on globalThis.
        // Surge WebView's unqualified $argument can still be the original string.
        const normalized = code.replace("switch ($argument.Storage)", "switch (globalThis.$argument.Storage)").replaceAll("_.merge(Root.Settings, $argument)", "_.merge(Root.Settings, globalThis.$argument)");
        return normalized === code ? null : { code: normalized, map: null };
    },
};
