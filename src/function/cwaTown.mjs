import towns from "./cwaTowns.mjs";

// Keep the packed boundary table as a string until a CWA request is actually needed.
// Each record begins with a bounding box so distant polygons need no decoding.
export function cwaTown(latitude, longitude) {
    const x = (Number(longitude) - 118) * 1000,
        y = (Number(latitude) - 21) * 1000;
    if (!(x >= 0 && x < 5000 && y >= 0 && y < 6000)) return;
    const data = atob(towns);
    let i = 0;
    const word = () => data.charCodeAt(i++) + 256 * data.charCodeAt(i++);
    const delta = () => {
        let value = data.charCodeAt(i++);
        if (value >= 128) value = value - 128 + 128 * data.charCodeAt(i++);
        return (value >>> 1) ^ -(value & 1);
    };
    let found;
    while (i < data.length) {
        const size = word(),
            left = word(),
            bottom = word(),
            right = word(),
            top = word(),
            tid = word() + 65536 * word();
        if (x < left || x > right || y < bottom || y > top) {
            i += size;
            continue;
        }
        const end = i + size;
        let inside = false;
        while (i < end) {
            let n = word();
            let a = delta(),
                b = delta();
            while (--n > 0) {
                const c = a + delta(),
                    d = b + delta();
                if (b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b)) inside = !inside;
                a = c;
                b = d;
            }
        }
        if (inside) {
            if (found) return;
            found = String(tid).padStart(7, "0");
        }
    }
    return found;
}
