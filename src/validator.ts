/**
 * Validador de solo lectura para consultas SQL (SQL Server).
 *
 * Acepta unicamente SELECT o WITH ... SELECT (una sola sentencia).
 * Es la SEGUNDA barrera: la primera es el login de base de datos con solo db_datareader.
 * Un validador por texto nunca es infalible; por eso no reemplaza a los permisos del login.
 */

export interface ValidationResult {
  ok: boolean;
  /** Motivo del rechazo (solo si ok = false). */
  reason?: string;
  /** SQL listo para ejecutar: sin espacios de mas y sin el ';' final (solo si ok = true). */
  sql?: string;
}

export const MAX_SQL_LENGTH = 20000;

/** Palabras que nunca pueden aparecer fuera de comentarios, textos entre comillas e identificadores entre corchetes. */
const FORBIDDEN_WORDS = [
  "INSERT", "UPDATE", "DELETE", "MERGE",
  "DROP", "ALTER", "CREATE", "TRUNCATE",
  "EXEC", "EXECUTE",
  "GRANT", "REVOKE", "DENY",
  "OPENROWSET", "OPENQUERY", "OPENDATASOURCE", "OPENXML",
  "INTO", "BULK",
  "BACKUP", "RESTORE", "SHUTDOWN", "RECONFIGURE", "DBCC", "KILL",
  "WAITFOR", "DECLARE", "SET", "USE",
];

const FORBIDDEN_WORDS_RE = new RegExp(`\\b(${FORBIDDEN_WORDS.join("|")})\\b`, "i");
const SYSTEM_PROC_RE = /\b(?:sp|xp)_\w*/i;

type Stripped = { ok: true; code: string } | { ok: false; reason: string };

/**
 * Reemplaza comentarios, textos '...' e identificadores [..] / ".." por marcadores neutros,
 * para poder buscar palabras prohibidas solo en el codigo real.
 * Respeta los comentarios de bloque anidados, como hace SQL Server.
 */
function stripNonCode(sql: string): Stripped {
  let out = "";
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];

    // Comentario de linea
    if (c === "-" && next === "-") {
      i += 2;
      while (i < n && sql[i] !== "\n") i++;
      out += " ";
      continue;
    }

    // Comentario de bloque (anidable)
    if (c === "/" && next === "*") {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (sql[i] === "/" && sql[i + 1] === "*") { depth++; i += 2; }
        else if (sql[i] === "*" && sql[i + 1] === "/") { depth--; i += 2; }
        else i++;
      }
      if (depth > 0) return { ok: false, reason: "Comentario /* ... */ sin cerrar." };
      out += " ";
      continue;
    }

    // Cierre de comentario suelto
    if (c === "*" && next === "/") {
      return { ok: false, reason: "Cierre de comentario '*/' sin apertura." };
    }

    // Texto '...' ('' es una comilla escapada)
    if (c === "'") {
      i++;
      let closed = false;
      while (i < n) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") { i += 2; continue; }
          closed = true; i++; break;
        }
        i++;
      }
      if (!closed) return { ok: false, reason: "Texto entre comillas simples sin cerrar." };
      out += "''";
      continue;
    }

    // Identificador entre corchetes [..] (]] es un corchete escapado)
    if (c === "[") {
      i++;
      let closed = false;
      while (i < n) {
        if (sql[i] === "]") {
          if (sql[i + 1] === "]") { i += 2; continue; }
          closed = true; i++; break;
        }
        i++;
      }
      if (!closed) return { ok: false, reason: "Identificador entre corchetes sin cerrar." };
      out += "[_]";
      continue;
    }

    // Identificador entre comillas dobles ".."
    if (c === '"') {
      i++;
      let closed = false;
      while (i < n) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') { i += 2; continue; }
          closed = true; i++; break;
        }
        i++;
      }
      if (!closed) return { ok: false, reason: "Identificador entre comillas dobles sin cerrar." };
      out += '"_"';
      continue;
    }

    out += c;
    i++;
  }

  return { ok: true, code: out };
}

function reject(reason: string): ValidationResult {
  return { ok: false, reason };
}

export function validateReadOnly(sqlText: unknown): ValidationResult {
  if (typeof sqlText !== "string" || sqlText.trim() === "") {
    return reject("La consulta esta vacia.");
  }
  if (sqlText.length > MAX_SQL_LENGTH) {
    return reject(`La consulta supera el maximo de ${MAX_SQL_LENGTH} caracteres.`);
  }
  // Caracteres de control raros (NUL, etc.), salvo salto de linea, retorno y tabulacion.
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(sqlText)) {
    return reject("La consulta contiene caracteres de control no permitidos.");
  }

  const stripped = stripNonCode(sqlText);
  if (!stripped.ok) return reject(stripped.reason);

  // Un unico ';' final es tolerado; cualquier otro indica varias sentencias.
  const code = stripped.code.trim().replace(/;\s*$/, "").trim();
  if (code === "") return reject("La consulta esta vacia (solo comentarios).");
  if (code.includes(";")) {
    return reject("Solo se permite una sentencia: se detecto ';' en medio de la consulta.");
  }

  if (!/^(SELECT|WITH)\b/i.test(code)) {
    return reject("Solo se permiten consultas que empiecen con SELECT o WITH ... SELECT.");
  }
  if (!/\bSELECT\b/i.test(code)) {
    return reject("Un WITH solo es valido si termina en un SELECT.");
  }

  const forbidden = code.match(FORBIDDEN_WORDS_RE);
  if (forbidden) {
    return reject(`Palabra no permitida en una consulta de solo lectura: ${forbidden[1].toUpperCase()}.`);
  }
  const sysProc = code.match(SYSTEM_PROC_RE);
  if (sysProc) {
    return reject(`No se permiten procedimientos de sistema (${sysProc[0]}).`);
  }

  // Se devuelve el SQL original (con sus comentarios), sin el ';' final.
  const sql = sqlText.trim().replace(/;\s*$/, "").trim();
  return { ok: true, sql };
}
