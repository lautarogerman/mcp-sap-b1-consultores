import sql from "mssql";
import type { Settings } from "./config.js";
import { DEFAULT_MAX_ROWS, DEFAULT_TIMEOUT_MS } from "./config.js";

let settings: Settings = { maxRows: DEFAULT_MAX_ROWS, queryTimeoutMs: DEFAULT_TIMEOUT_MS };
let pool: sql.ConnectionPool | null = null;

/** Se llama una vez al arrancar, despues de cargar el .env. */
export function initDb(s: Settings): void {
  settings = s;
}

function config(): sql.config {
  const server = process.env.DB_SERVER;
  const database = process.env.DB_DATABASE;
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;

  if (!server || !database || !user || !password) {
    throw new Error(
      "Faltan variables de entorno de conexion (DB_SERVER, DB_DATABASE, DB_USER, DB_PASSWORD). Revisa el archivo .env del servidor."
    );
  }

  return {
    server,
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 1433,
    database,
    user,
    password,
    connectionTimeout: 15000,
    requestTimeout: settings.queryTimeoutMs,
    options: {
      trustServerCertificate: process.env.DB_TRUST_SERVER_CERT !== "false",
      encrypt: process.env.DB_ENCRYPT === "true",
    },
  };
}

export async function getPool(): Promise<sql.ConnectionPool> {
  if (pool && pool.connected) return pool;
  pool = await new sql.ConnectionPool(config()).connect();
  return pool;
}

export async function query<T = any>(text: string, inputs?: Record<string, any>): Promise<T[]> {
  const p = await getPool();
  const request = p.request();
  if (inputs) {
    for (const [key, value] of Object.entries(inputs)) {
      request.input(key, value);
    }
  }
  const result = await request.query(text);
  return result.recordset as T[];
}

export interface LimitedResult {
  rows: any[];
  /** true si habia mas filas que el maximo y se descartaron. */
  truncated: boolean;
  maxRows: number;
}

/**
 * Ejecuta una consulta leyendo las filas en streaming y corta (cancela) al pasar el maximo,
 * asi una consulta sin TOP sobre una tabla enorme no llena la memoria.
 */
export async function queryLimited(text: string): Promise<LimitedResult> {
  const p = await getPool();
  const request = p.request();
  request.stream = true;
  const maxRows = settings.maxRows;

  return new Promise<LimitedResult>((resolve, reject) => {
    const rows: any[] = [];
    let truncated = false;
    let settled = false;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve({ rows, truncated, maxRows });
    };

    request.on("row", (row: any) => {
      if (truncated) return;
      if (rows.length >= maxRows) {
        truncated = true;
        request.cancel();
        return;
      }
      rows.push(row);
    });
    // Al cancelar por haber llegado al maximo, SQL Server avisa con un error: es esperado.
    request.on("error", (err: Error) => finish(truncated ? undefined : err));
    request.on("done", () => finish());
    request.query(text);
  });
}

export { sql };
