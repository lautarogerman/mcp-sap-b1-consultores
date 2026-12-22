import dotenv from "dotenv";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type Mode = "demo" | "dev";

export interface Settings {
  /** Maximo de filas que devuelve una consulta (el resto se descarta y se avisa). */
  maxRows: number;
  /** Tiempo maximo de una consulta, en milisegundos. */
  queryTimeoutMs: number;
}

export const DEFAULT_MAX_ROWS = 200;
export const DEFAULT_TIMEOUT_MS = 15000;

/** Lee un entero de una variable de entorno. Vacio = valor por defecto; fuera de rango o no numerico = error. */
export function parseIntSetting(name: string, raw: string | undefined, def: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === "") return def;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} debe ser un numero entero entre ${min} y ${max} (valor recibido: '${raw}').`);
  }
  return value;
}

export function loadSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  return {
    maxRows: parseIntSetting("MAX_ROWS", env.MAX_ROWS, DEFAULT_MAX_ROWS, 1, 10000),
    queryTimeoutMs: parseIntSetting("QUERY_TIMEOUT_MS", env.QUERY_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 1000, 120000),
  };
}

/** Ruta del .env de cada servidor: SAPB1_ENV_FILE si esta definida; si no, ~/.sapb1-mcp/<modo>.env (fuera del proyecto). */
export function envFilePath(mode: Mode, env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string {
  const custom = env.SAPB1_ENV_FILE?.trim();
  return custom ? custom : path.join(home, ".sapb1-mcp", `${mode}.env`);
}

/** Carga el .env del modo indicado. No hay respaldo: si el archivo no existe, el servidor no arranca. */
export function loadEnvFile(mode: Mode): string {
  const file = envFilePath(mode);
  if (!fs.existsSync(file)) {
    throw new Error(`No se encontro el archivo de configuracion '${file}'. Crealo a partir de .env.example.`);
  }
  const result = dotenv.config({ path: file });
  if (result.error) throw result.error;
  return file;
}
