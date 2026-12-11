export default {
    name: "weatherkit-storage-argument",
    transform(code, id) {
        if (!id.endsWith("/@nsnanocat/util/getStorage.mjs")) return null;

        // The utility's argument initializer stores the parsed value on globalThis.
        // Surge WebView's unqualified $argument can still be the original string.
        const normalized = code
            .replace("switch ($argument.Storage)", "switch (globalThis.$argument.Storage)")
            .replaceAll("_.merge(Root.Settings, $argument)", "_.merge(Root.Settings, globalThis.$argument)");
        return normalized === code ? null : { code: normalized, map: null };
    },
};
