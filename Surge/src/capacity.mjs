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
