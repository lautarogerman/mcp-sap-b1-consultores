/**
 * Servidor sapb1-demo: 100% SOLO LECTURA.
 * - Lee su configuracion de ~/.sapb1-mcp/demo.env (login mcp_ro, db_datareader).
 * - Solo registra tools de lectura. No importa tools-write.ts ni guard.ts.
 * - Se niega a consultar si el login tiene permisos de escritura.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadEnvFile, loadSettings } from "./config.js";
import { initDb, query, queryLimited } from "./db.js";
import { log } from "./logger.js";
import { registerReadTools, type ReadDb } from "./tools-read.js";
import { registerBusinessTools } from "./tools-business.js";
import { ROLE_CHECK_SQL, writePrivilegeProblem, type RoleRow } from "./readonly-check.js";

try {
  const envFile = loadEnvFile("demo");
  const settings = loadSettings();
  initDb(settings);

  let verified = false;
  async function ensureReadOnlyLogin(): Promise<void> {
    if (verified) return;
    const rows = await query<RoleRow>(ROLE_CHECK_SQL);
    const problem = writePrivilegeProblem(rows[0]);
    if (problem) {
      log("error", "login_with_write_privileges");
      throw new Error(problem);
    }
    verified = true;
  }

  const db: ReadDb = {
    maxRows: settings.maxRows,
    query: async (text, inputs) => {
      await ensureReadOnlyLogin();
      return query(text, inputs);
    },
    queryLimited: async (text) => {
      await ensureReadOnlyLogin();
      return queryLimited(text);
    },
  };

  const server = new McpServer({ name: "sapb1-demo", version: "0.2.0" });
  registerReadTools(server, db);
  registerBusinessTools(server, db, "sapb1-demo");
  await server.connect(new StdioServerTransport());
  log("info", "started", { server: "sapb1-demo", envFile, maxRows: settings.maxRows, timeoutMs: settings.queryTimeoutMs });
} catch (e: any) {
  log("error", "startup_failed", { message: String(e?.message ?? e).slice(0, 300) });
  process.exit(1);
}
