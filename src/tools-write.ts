/**
 * Tools de ESCRITURA / DDL. Solo las registra el servidor de desarrollo (dev.ts).
 * El servidor demo no importa este archivo (lo verifica un test).
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getPool } from "./db.js";
import { classify, checkNativeGuard } from "./guard.js";
import { text, logged } from "./mcp-helpers.js";

export const WRITE_TOOL_NAMES = ["execute_sql", "create_or_alter_view", "create_or_alter_procedure", "create_user_table"] as const;

async function execute(sqlText: string): Promise<{ rowsAffected: number[] }> {
  const p = await getPool();
  const result = await p.request().query(sqlText);
  return { rowsAffected: result.rowsAffected };
}

async function dryRunOrExecute(sqlText: string, confirm: boolean, forceNative: boolean) {
  const guard = checkNativeGuard(sqlText, forceNative);
  if (!guard.ok) return text(`BLOQUEADO.\n\n${guard.reason}\n\nSQL:\n${sqlText}`);

  if (!confirm) {
    return text(
      `DRY RUN (no se ejecuto nada). Confirma con el usuario y volve a llamar con confirm: true para ejecutar.\n\nTipo: ${classify(
        sqlText
      )}\n\nSQL a ejecutar:\n${sqlText}`
    );
  }

  const result = await execute(sqlText);
  return text({ executed: true, rowsAffected: result.rowsAffected, sqlText });
}

export function registerWriteTools(server: McpServer): void {
  server.tool(
    "execute_sql",
    "Ejecuta DDL/DML arbitrario (CREATE/ALTER/DROP/INSERT/UPDATE/DELETE/TRUNCATE). " +
      "Por defecto hace dry-run (devuelve el SQL sin ejecutar) - pasa confirm:true recien despues de que el usuario lo aprobo explicitamente en el chat. " +
      "Escrituras sobre tablas que no son de usuario (prefijo @ o U_) se bloquean salvo forceNative:true.",
    {
      sqlText: z.string(),
      confirm: z.boolean().optional().default(false),
      forceNative: z.boolean().optional().default(false),
    },
    logged("execute_sql", async ({ sqlText, confirm, forceNative }) => dryRunOrExecute(sqlText, confirm, forceNative))
  );

  server.tool(
    "create_or_alter_view",
    "Crea o reemplaza una vista propia (CREATE OR ALTER VIEW). Dry-run por defecto, requiere confirm:true para ejecutar.",
    {
      viewName: z.string(),
      selectStatement: z.string().describe("El SELECT que define la vista, sin el encabezado CREATE VIEW"),
      confirm: z.boolean().optional().default(false),
    },
    logged("create_or_alter_view", async ({ viewName, selectStatement, confirm }) => {
      const sqlText = `CREATE OR ALTER VIEW ${viewName} AS\n${selectStatement}`;
      return dryRunOrExecute(sqlText, confirm, true); // CREATE nunca toca datos, no necesita el guard nativo
    })
  );

  server.tool(
    "create_or_alter_procedure",
    "Crea o reemplaza un stored procedure propio (CREATE OR ALTER PROCEDURE). Dry-run por defecto, requiere confirm:true para ejecutar.",
    {
      procedureName: z.string(),
      body: z.string().describe("Cuerpo completo del procedimiento, incluyendo parametros y AS BEGIN...END"),
      confirm: z.boolean().optional().default(false),
    },
    logged("create_or_alter_procedure", async ({ procedureName, body, confirm }) => {
      const sqlText = `CREATE OR ALTER PROCEDURE ${procedureName}\n${body}`;
      return dryRunOrExecute(sqlText, confirm, true);
    })
  );

  server.tool(
    "create_user_table",
    "Crea una tabla de usuario propia (nombre debe empezar con '@'). " +
      "IMPORTANTE: esto crea la tabla por SQL directo; para que SAP Business One la reconozca en su UI/UDO (menues, formularios) " +
      "hay que darla de alta ademas via DI API (UserTablesMD) o el Herramientas > Personalizacion > Tablas definidas por el usuario. " +
      "Util para tablas de soporte a integraciones/reportes que no necesitan UI nativa de B1. Dry-run por defecto.",
    {
      tableName: z.string().describe("Debe empezar con '@', ej. '@LOG_INTEGRACION'"),
      columnsDdl: z.string().describe("Definicion de columnas, ej. \"Code nvarchar(20) NOT NULL PRIMARY KEY, Name nvarchar(100), Detalle nvarchar(max)\""),
      confirm: z.boolean().optional().default(false),
    },
    logged("create_user_table", async ({ tableName, columnsDdl, confirm }) => {
      if (!tableName.startsWith("@")) {
        return text("Rechazado: create_user_table exige que el nombre empiece con '@' (convencion de tabla de usuario SAP B1).");
      }
      const sqlText = `CREATE TABLE ${tableName} (${columnsDdl})`;
      return dryRunOrExecute(sqlText, confirm, true);
    })
  );
}
