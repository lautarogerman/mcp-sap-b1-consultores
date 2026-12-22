const NATIVE_TABLE_HINT =
  "El objeto de destino no parece ser una tabla/campo de usuario (prefijo '@' o 'U_'). " +
  "Modificar tablas nativas de SAP por fuera de Service Layer/DI API puede romper reglas de negocio " +
  "(numeracion de series, asientos contables, stock) y viola los terminos de licencia de SAP para uso productivo. " +
  "Si estas seguro (entorno de desarrollo/pruebas), volve a llamar con forceNative: true.";

export type StatementKind =
  | "SELECT"
  | "INSERT"
  | "UPDATE"
  | "DELETE"
  | "CREATE"
  | "ALTER"
  | "DROP"
  | "TRUNCATE"
  | "OTHER";

export function classify(sqlText: string): StatementKind {
  const first = sqlText.trim().split(/\s+/)[0]?.toUpperCase() ?? "";
  if (["SELECT", "INSERT", "UPDATE", "DELETE", "CREATE", "ALTER", "DROP", "TRUNCATE"].includes(first)) {
    return first as StatementKind;
  }
  return "OTHER";
}

/** Extraccion heuristica del/los nombre(s) de tabla afectados, solo para el chequeo de seguridad (no exhaustiva). */
export function extractTargetTables(sqlText: string): string[] {
  const patterns = [
    /\binto\s+"?(\[?[\w@]+\]?(?:\.\[?[\w@]+\]?)?)"?/gi,
    /\bupdate\s+"?(\[?[\w@]+\]?(?:\.\[?[\w@]+\]?)?)"?/gi,
    /\bfrom\s+"?(\[?[\w@]+\]?(?:\.\[?[\w@]+\]?)?)"?/gi,
    /\btable\s+"?(\[?[\w@]+\]?(?:\.\[?[\w@]+\]?)?)"?/gi,
  ];
  const found = new Set<string>();
  for (const re of patterns) {
    for (const m of sqlText.matchAll(re)) {
      found.add(m[1].replace(/[[\]]/g, ""));
    }
  }
  return [...found];
}

function isUserObjectName(name: string): boolean {
  const short = name.split(".").pop() ?? name;
  return short.startsWith("@") || short.toUpperCase().startsWith("U_");
}

export interface GuardResult {
  ok: boolean;
  reason?: string;
}

/**
 * Bloquea DDL/DML destructivo o de escritura sobre objetos que no parecen ser
 * de usuario (@Tabla, U_Campo), salvo que se pase forceNative.
 * CREATE de vistas/SPs nuevos siempre se permite (no toca datos existentes).
 */
export function checkNativeGuard(sqlText: string, forceNative: boolean): GuardResult {
  const kind = classify(sqlText);
  const risky = kind === "INSERT" || kind === "UPDATE" || kind === "DELETE" || kind === "DROP" || kind === "TRUNCATE" || kind === "ALTER";
  if (!risky || forceNative) return { ok: true };

  const targets = extractTargetTables(sqlText);
  if (targets.length === 0) return { ok: true };

  const nonUserTargets = targets.filter((t) => !isUserObjectName(t));
  if (nonUserTargets.length > 0) {
    return { ok: false, reason: `${NATIVE_TABLE_HINT}\nTabla(s) detectada(s): ${nonUserTargets.join(", ")}` };
  }
  return { ok: true };
}
