/**
 * Tools de lectura de objetos de la base (vistas y procedimientos). Solo las registra el servidor de desarrollo.
 * El servidor demo no las expone: la demo trabaja con las tablas y las tools de negocio.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { text, logged } from "./mcp-helpers.js";
import type { ReadDb } from "./tools-read.js";

export const SCHEMA_TOOL_NAMES = ["list_views", "get_view_definition", "list_stored_procedures", "get_procedure_definition"] as const;

export function registerSchemaTools(server: McpServer, db: ReadDb): void {
  server.tool(
    "list_views",
    "Lista vistas de la base, opcionalmente filtrando por patron de nombre.",
    { namePattern: z.string().optional() },
    logged("list_views", async ({ namePattern }) => {
      const rows = await db.query(
        `SELECT TABLE_SCHEMA, TABLE_NAME FROM INFORMATION_SCHEMA.VIEWS ${namePattern ? "WHERE TABLE_NAME LIKE @namePattern" : ""} ORDER BY TABLE_NAME`,
        namePattern ? { namePattern } : undefined
      );
      return text(rows);
    })
  );

  server.tool(
    "get_view_definition",
    "Devuelve el SQL (CREATE VIEW) de una vista existente.",
    { viewName: z.string() },
    logged("get_view_definition", async ({ viewName }) => {
      const rows = await db.query(`SELECT OBJECT_DEFINITION(OBJECT_ID(@viewName)) AS definition`, { viewName });
      return text(rows[0]?.definition ?? `No se encontro la vista '${viewName}' (o no hay permiso para ver su definicion).`);
    })
  );

  server.tool(
    "list_stored_procedures",
    "Lista stored procedures, opcionalmente filtrando por patron de nombre.",
    { namePattern: z.string().optional() },
    logged("list_stored_procedures", async ({ namePattern }) => {
      const rows = await db.query(
        `SELECT name, create_date, modify_date FROM sys.procedures ${namePattern ? "WHERE name LIKE @namePattern" : ""} ORDER BY name`,
        namePattern ? { namePattern } : undefined
      );
      return text(rows);
    })
  );

  server.tool(
    "get_procedure_definition",
    "Devuelve el SQL (CREATE PROCEDURE) de un stored procedure existente.",
    { procedureName: z.string() },
    logged("get_procedure_definition", async ({ procedureName }) => {
      const rows = await db.query(`SELECT OBJECT_DEFINITION(OBJECT_ID(@procedureName)) AS definition`, { procedureName });
      return text(rows[0]?.definition ?? `No se encontro el procedimiento '${procedureName}' (o no hay permiso para ver su definicion).`);
    })
  );
}
