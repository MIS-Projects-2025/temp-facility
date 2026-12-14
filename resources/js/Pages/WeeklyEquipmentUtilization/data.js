export const pct = (n) => (n == null ? "—" : `${(n * 100).toFixed(2)}%`);
export const num = (n) => (n == null ? "—" : +n.toFixed(2));