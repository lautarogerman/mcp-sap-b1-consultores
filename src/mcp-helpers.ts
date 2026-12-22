import { log } from "./logger.js";

export function text(payload: unknown) {
  return { content: [{ type: "text" as const, text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2) }] };
}

export function errorResult(message: string) {
  return { isError: true, content: [{ type: "text" as const, text: message }] };
}

/**
 * Envuelve el manejador de una tool: mide el tiempo, registra por stderr SOLO metadatos
 * (nombre, resultado, duracion) y convierte los errores en un mensaje claro para el cliente.
 */
export function logged(tool: string, handler: (args: any) => Promise<any>) {
  return async (args: any) => {
    const started = Date.now();
    try {
      const result = await handler(args);
      log("info", "tool", { tool, ok: !result?.isError, ms: Date.now() - started });
      return result;
    } catch (e: any) {
      const code = e?.code ?? e?.name ?? "ERROR";
      log("error", "tool", { tool, ok: false, code, ms: Date.now() - started });
      const msg = code === "ETIMEOUT" || /timeout/i.test(String(e?.message))
        ? "La consulta supero el tiempo maximo permitido y fue cancelada. Acotala con filtros o TOP."
        : `Error al ejecutar la consulta: ${String(e?.message ?? e).split("\n")[0].slice(0, 300)}`;
      return errorResult(msg);
    }
  };
}
