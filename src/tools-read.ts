import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { text, errorResult, logged } from "./mcp-helpers.js";
import { validateReadOnly } from "./validator.js";
import { fingerprint, log } from "./logger.js";
import type { LimitedResult } from "./db.js";
import { containsPattern, describeUdfType, MAX_VALID_VALUES_PER_FIELD } from "./business-helpers.js";

/** Lo unico que las tools de lectura necesitan de la base. No incluye ninguna forma de escribir. */
export interface ReadDb {
  query(text: string, inputs?: Record<string, any>): Promise<any[]>;
  queryLimited(text: string): Promise<LimitedResult>;
  /** Maximo de filas que devuelve una consulta (MAX_ROWS). */
  maxRows: number;
}

/** Tools de exploracion de la base y de consulta libre (las usan los dos servidores). */
export const READ_TOOL_NAMES = ["buscar_tablas", "describir_tabla", "buscar_columnas", "consulta_select"] as const;

export function registerReadTools(server: McpServer, db: ReadDb): void {
  server.tool(
    "buscar_tablas",
    "Busca tablas y vistas por nombre. Si el texto no lleva '%', se busca como 'contiene' (ej. 'OINV', 'factura'). " +
      "Para tablas de usuario (@...) trae tambien la descripcion definida en SAP.",
    {
      patron: z.string().min(1).describe("Texto a buscar en el nombre, ej. 'OINV', 'OCR', '@'. Admite % como comodin."),
      soloTablas: z.boolean().optional().default(false).describe("true = excluye las vistas"),
    },
    logged("buscar_tablas", async ({ patron, soloTablas }) => {
      const like = String(patron).includes("%") ? String(patron) : containsPattern(String(patron));
      const rows = await db.query(
        `SELECT TOP (@top)
            t.TABLE_NAME AS nombre,
            CASE t.TABLE_TYPE WHEN 'BASE TABLE' THEN 'tabla' ELSE 'vista' END AS tipo,
            u.Descr AS descripcionSAP
         FROM INFORMATION_SCHEMA.TABLES t
         LEFT JOIN OUTB u ON '@' + u.TableName = t.TABLE_NAME
         WHERE t.TABLE_NAME LIKE @like
           ${soloTablas ? "AND t.TABLE_TYPE = 'BASE TABLE'" : ""}
         ORDER BY t.TABLE_NAME`,
        { like, top: db.maxRows }
      );
      return text({ cantidad: rows.length, ...(rows.length >= db.maxRows ? { nota: `Se muestran las primeras ${db.maxRows}. Afina el texto.` } : {}), tablas: rows });
    })
  );

  server.tool(
    "describir_tabla",
    "Describe una tabla: columnas (tipo, longitud, nulos), clave primaria, claves foraneas y los CAMPOS DE USUARIO (UDF, U_...) " +
      "con su descripcion, tipo, si es obligatorio, valor por defecto y los VALORES VALIDOS definidos en SAP (listas desplegables). " +
      "Para una tabla de usuario, el nombre lleva '@' (ej. '@MI_TABLA').",
    { tabla: z.string().min(1).describe("Nombre exacto, ej. 'OCRD', 'OINV', '@MI_TABLA'") },
    logged("describir_tabla", async ({ tabla }) => {
      const tableName = String(tabla).trim();
      const columns = await db.query(
        `SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, NUMERIC_PRECISION, NUMERIC_SCALE, IS_NULLABLE, COLUMN_DEFAULT
         FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = @tableName ORDER BY ORDINAL_POSITION`,
        { tableName }
      );
      if (columns.length === 0) return text(`No se encontro la tabla '${tableName}'. Usa buscar_tablas para encontrar el nombre.`);

      const primaryKey = await db.query(
        `SELECT kcu.COLUMN_NAME
         FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
         JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
         WHERE tc.TABLE_NAME = @tableName AND tc.CONSTRAINT_TYPE = 'PRIMARY KEY'`,
        { tableName }
      );
      const foreignKeys = await db.query(
        `SELECT
           fk.name AS constraint_name,
           COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS column_name,
           OBJECT_NAME(fkc.referenced_object_id) AS referenced_table,
           COL_NAME(fkc.referenced_object_id, fkc.referenced_column_id) AS referenced_column
         FROM sys.foreign_keys fk
         JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
         WHERE fk.parent_object_id = OBJECT_ID(@tableName)`,
        { tableName }
      );

      // Campos de usuario: definicion en CUFD, valores validos en UFD1 (se cruzan por TableID + FieldID).
      const udfRows = await db.query(
        `SELECT FieldID, AliasID, Descr, TypeID, EditType, EditSize, NotNull, Dflt, RTable
         FROM CUFD WHERE TableID = @tableName ORDER BY FieldID`,
        { tableName }
      );
      const valueRows = udfRows.length
        ? await db.query(`SELECT FieldID, FldValue, Descr FROM UFD1 WHERE TableID = @tableName ORDER BY FieldID, IndexID`, { tableName })
        : [];
      const valuesByField = new Map<number, { valor: string; descripcion: string }[]>();
      for (const v of valueRows) {
        const list = valuesByField.get(v.FieldID) ?? [];
        list.push({ valor: v.FldValue, descripcion: v.Descr });
        valuesByField.set(v.FieldID, list);
      }
      const camposUsuario = udfRows.map((u: any) => {
        const all = valuesByField.get(u.FieldID) ?? [];
        return {
          campo: `U_${u.AliasID}`,
          descripcion: u.Descr,
          tipo: describeUdfType(u.TypeID, u.EditType),
          longitud: u.EditSize,
          obligatorio: u.NotNull === "Y",
          valorPorDefecto: u.Dflt && String(u.Dflt).trim() !== "" ? u.Dflt : null,
          tablaVinculada: u.RTable && String(u.RTable).trim() !== "" ? u.RTable : null,
          ...(all.length
            ? {
                valoresValidos: all.slice(0, MAX_VALID_VALUES_PER_FIELD),
                ...(all.length > MAX_VALID_VALUES_PER_FIELD ? { valoresValidosTotal: all.length } : {}),
              }
            : {}),
        };
      });

      return text({
        tabla: tableName,
        columnas: columns,
        clavePrimaria: primaryKey.map((r: any) => r.COLUMN_NAME),
        clavesForaneas: foreignKeys,
        cantidadCamposUsuario: camposUsuario.length,
        camposUsuario,
      });
    })
  );

  server.tool(
    "buscar_columnas",
    "Busca un nombre de columna (patron LIKE) en todas las tablas. Util para encontrar donde vive un campo de negocio.",
    { patron: z.string().min(1).describe("ej. '%CardCode%'") },
    logged("buscar_columnas", async ({ patron }) => {
      const rows = await db.query(
        `SELECT TOP (@top) TABLE_NAME, COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
         WHERE COLUMN_NAME LIKE @patron ORDER BY TABLE_NAME, COLUMN_NAME`,
        { patron, top: db.maxRows }
      );
      return text(rows);
    })
  );

  server.tool(
    "consulta_select",
    "Ejecuta UNA consulta de solo lectura: SELECT o WITH ... SELECT. Todo lo demas se rechaza (INSERT, UPDATE, DELETE, MERGE, DROP, EXEC, SELECT INTO, varias sentencias, etc.). " +
      "Devuelve como maximo el limite de filas configurado; si hay mas, avisa con truncated: true. " +
      "Antes de armarla, conviene usar describir_tabla para ver las columnas reales.",
    { sqlText: z.string() },
    logged("consulta_select", async ({ sqlText }) => {
      const check = validateReadOnly(sqlText);
      if (!check.ok) {
        log("warn", "query_rejected", { sqlLength: String(sqlText ?? "").length, sql: fingerprint(String(sqlText ?? "")) });
        return errorResult(`Rechazado: ${check.reason}`);
      }
      const result = await db.queryLimited(check.sql!);
      log("info", "query", { sql: fingerprint(check.sql!), rows: result.rows.length, truncated: result.truncated });
      return text({
        rowCount: result.rows.length,
        truncated: result.truncated,
        ...(result.truncated ? { note: `Se devolvieron solo las primeras ${result.maxRows} filas. Agrega filtros o TOP para acotar.` } : {}),
        rows: result.rows,
      });
    })
  );
}
