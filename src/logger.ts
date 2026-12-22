import { createHash } from "node:crypto";

/**
 * Logs SOLO por stderr (stdout es el canal del protocolo MCP y no se puede ensuciar).
 * No se registran filas, ni valores, ni el texto de las consultas: solo metadatos
 * (herramienta, resultado, duracion, cantidad de filas, huella corta del SQL).
 */
export function log(level: "info" | "warn" | "error", event: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields });
  process.stderr.write(line + "\n");
}

/** Huella corta de un texto, para poder correlacionar consultas sin guardar su contenido. */
export function fingerprint(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}
