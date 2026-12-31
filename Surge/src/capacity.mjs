// The root writer stores each backing array once. Allow a length prefix and
// 8-byte alignment per arena, then an offset and vtable entry per root slot.
// This is only an initial capacity. FlatBuffers can still grow normally.
export function rootCapacity(dictionary, schemaSlots) {
    const seen = new Set();
    let bytes = 32 + 6 * Math.max(schemaSlots, dictionary.slotCount);
    for (const frame of dictionary.slots.values()) {
        if (seen.has(frame.bytes)) continue;
        seen.add(frame.bytes);
        bytes += frame.bytes.length + 12;
    }
    return Math.ceil(bytes / 8) * 8;
}

// Reserve the usual space for a full series once. Bound the initial reservation
// for unusually long arrays and let the normal grow path handle richer records.
export function productCapacity(name, data) {
    let size = 0;
    if (name === "forecastHourly") size = 576 + (data.hours?.length ?? 0) * 80;
    if (name === "forecastDaily") size = 512 + (data.days?.length ?? 0) * 192;
    if (name === "forecastNextHour") size = 448 + (data.minutes?.length ?? 0) * 24;
    return Math.max(1024, Math.min(32768, size));
}
