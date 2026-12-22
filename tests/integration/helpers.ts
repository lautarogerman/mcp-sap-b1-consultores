import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";

const DIST = path.join(__dirname, "..", "..", "dist");

export interface Conn {
  client: Client;
  /** Lineas que el servidor escribio por stderr (los logs). */
  stderr: string[];
  close(): Promise<void>;
}

/** Arranca dist/<script> como lo haria Claude (por stdio) y devuelve un cliente MCP conectado. */
export async function connect(script: "demo.js" | "dev.js", extraEnv: Record<string, string> = {}): Promise<Conn> {
  const transport = new StdioClientTransport({
    command: "node",
    args: [path.join(DIST, script)],
    env: { ...getDefaultEnvironment(), ...extraEnv },
    stderr: "pipe",
  });
  const stderr: string[] = [];
  transport.stderr?.on("data", (d: Buffer) => stderr.push(...String(d).split("\n").filter(Boolean)));
  const client = new Client({ name: "integration-tests", version: "0" });
  await client.connect(transport);
  return { client, stderr, close: () => client.close() };
}

export interface ToolOutput {
  isError: boolean;
  text: string;
  /** El texto interpretado como JSON (null si no era JSON). */
  json: any;
}

export async function call(conn: Conn, name: string, args: Record<string, unknown> = {}): Promise<ToolOutput> {
  const r: any = await conn.client.callTool({ name, arguments: args });
  const text = (r.content ?? []).map((c: any) => c.text).join("\n");
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* no era JSON */
  }
  return { isError: r.isError === true, text, json };
}
