/** A file's or connection's name as a table name that SQL, R and Python all accept: "Ménages (v2)" becomes menages_v2. */
export const sqlName = (s: string, fallback = "db") => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "_$1") || fallback;
