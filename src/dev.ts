/**
 * Servidor sapb1-dev: herramientas de lectura + escritura (dry-run por defecto).
 * Lee su configuracion de ~/.sapb1-mcp/dev.env. Solo para desarrollo: NO usar para demos.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadEnvFile, loadSettings } from "./config.js";
import { initDb, query, queryLimited } from "./db.js";
import { log } from "./logger.js";
import { registerReadTools, type ReadDb } from "./tools-read.js";
import { registerBusinessTools } from "./tools-business.js";
import { registerSchemaTools } from "./tools-schema.js";
import { registerWriteTools } from "./tools-write.js";

try {
  const envFile = loadEnvFile("dev");
  const settings = loadSettings();
  initDb(settings);

  const server = new McpServer({ name: "sapb1-dev", version: "0.2.0" });
  const db: ReadDb = { maxRows: settings.maxRows, query, queryLimited };
  registerReadTools(server, db);
  registerBusinessTools(server, db, "sapb1-dev");
  registerSchemaTools(server, db);
  registerWriteTools(server);
  await server.connect(new StdioServerTransport());
  log("info", "started", { server: "sapb1-dev", envFile, maxRows: settings.maxRows, timeoutMs: settings.queryTimeoutMs });
} catch (e: any) {
  log("error", "startup_failed", { message: String(e?.message ?? e).slice(0, 300) });
  process.exit(1);
}
