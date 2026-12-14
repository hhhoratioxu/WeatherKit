// Explicit opt-in. Empty settings preserve the original algorithm and scale filter.
// Never use a language tag or a device setting to identify the location of an AQ reading.
const algorithms = new Map([
    ["US", "WAQI_InstantCast_US"],
    ["CN", "WAQI_InstantCast_CN"],
    ["EU", "EU_EAQI"],
    ["Apple", "Apple"],
    ["None", "Apple"],
]);
for (const name of ["UBA", "EU_EAQI", "WAQI_InstantCast_US", "WAQI_InstantCast_CN", "WAQI_InstantCast_CN_25_DRAFT", "CA_AQHI", "HK_AQHI", "AQHI_Multi_CN", "AQHI_Multi_CN_HK", "CN_DEATH_AQHI", "CN_DEATH_HK_AQHI"]) {
    algorithms.set(name, name);
}

export default function regionalAQI(rules, url) {
    if (rules === undefined || rules === null || (typeof rules === "string" && !rules.trim())) return undefined;
    if (typeof rules !== "string" || rules.length > 2048) return "Apple";
    const countries = url.searchParams.getAll("country");
    if (countries.length !== 1 || !/^[a-z]{2}$/i.test(countries[0])) return "Apple";
    const country = countries[0].toUpperCase();
    let selected;
    for (const token of rules.split("|")) {
        const match = /^([a-z]{2}):([a-z_0-9]+)$/i.exec(token.trim());
        if (!match || !algorithms.has(match[2])) return "Apple";
        if (match[1].toUpperCase() !== country) continue;
        if (selected) return "Apple";
        selected = algorithms.get(match[2]);
    }
    return selected ?? "Apple";
}
