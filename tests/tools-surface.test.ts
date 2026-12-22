import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { registerReadTools, READ_TOOL_NAMES, type ReadDb } from "../src/tools-read.js";
import { registerBusinessTools, BUSINESS_TOOL_NAMES } from "../src/tools-business.js";
import { registerSchemaTools, SCHEMA_TOOL_NAMES } from "../src/tools-schema.js";
import { registerWriteTools, WRITE_TOOL_NAMES } from "../src/tools-write.js";

/** Servidor de mentira que solo anota los nombres de las tools que se registran. */
function fakeServer() {
  const names: string[] = [];
  return { names, tool: (name: string) => { names.push(name); } } as any;
}

const fakeDb: ReadDb = {
  maxRows: 10,
  query: async () => [],
  queryLimited: async () => ({ rows: [], truncated: false, maxRows: 10 }),
};

const src = (file: string) => fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");

/** Solo las lineas de import: asi un comentario que nombre un archivo no da falso positivo. */
const imports = (code: string) => code.split("\n").filter((l) => /^\s*import\b/.test(l)).join("\n");

describe("superficie del servidor demo (solo lectura)", () => {
  const demoTools = () => {
    const s = fakeServer();
    registerReadTools(s, fakeDb);
    registerBusinessTools(s, fakeDb, "sapb1-demo");
    return s.names as string[];
  };

  it("registra exactamente las 9 tools esperadas (4 de lectura + 5 de negocio)", () => {
    expect([...demoTools()].sort()).toEqual([...READ_TOOL_NAMES, ...BUSINESS_TOOL_NAMES].sort());
    expect(demoTools()).toHaveLength(9);
  });
  it("incluye las tools pedidas para la demo", () => {
    for (const n of ["ping", "buscar_tablas", "describir_tabla", "consulta_select", "socio_negocio", "documentos_abiertos", "facturas_sin_entregar", "stock_articulo"]) {
      expect(demoTools()).toContain(n);
    }
  });
  it("no repite nombres de tools", () => {
    const names = demoTools();
    expect(new Set(names).size).toBe(names.length);
  });
  it("ninguna tool de la demo tiene nombre de escritura", () => {
    for (const name of demoTools()) expect(name).not.toMatch(/execute|create|alter|drop|insert|update|delete/i);
  });
  it("demo.ts no importa tools-write, tools-schema ni guard", () => {
    expect(imports(src("demo.ts"))).not.toMatch(/tools-write|tools-schema|guard/);
  });
  it("tools-read.ts y tools-business.ts no importan escritura ni guard, ni ejecutan escrituras", () => {
    for (const file of ["tools-read.ts", "tools-business.ts", "business-helpers.ts"]) {
      const code = src(file);
      expect(imports(code), file).not.toMatch(/tools-write|guard/);
      expect(code, file).not.toMatch(/\.execute\(/);
    }
  });
  it("db.ts no expone una funcion de escritura (execute)", () => {
    expect(src("db.ts")).not.toMatch(/export async function execute/);
  });
  it("demo.ts exige un login sin permisos de escritura", () => {
    expect(src("demo.ts")).toMatch(/writePrivilegeProblem/);
  });
});

describe("superficie del servidor dev", () => {
  it("registra las 4 tools de escritura", () => {
    const s = fakeServer();
    registerWriteTools(s);
    expect([...s.names].sort()).toEqual([...WRITE_TOOL_NAMES].sort());
  });
  it("registra las 4 tools de esquema (vistas y procedimientos)", () => {
    const s = fakeServer();
    registerSchemaTools(s, fakeDb);
    expect([...s.names].sort()).toEqual([...SCHEMA_TOOL_NAMES].sort());
  });
  it("dev.ts registra lectura, negocio, esquema y escritura (17 tools)", () => {
    const code = src("dev.ts");
    for (const fn of ["registerReadTools", "registerBusinessTools", "registerSchemaTools", "registerWriteTools"]) {
      expect(code).toContain(fn);
    }
    expect(READ_TOOL_NAMES.length + BUSINESS_TOOL_NAMES.length + SCHEMA_TOOL_NAMES.length + WRITE_TOOL_NAMES.length).toBe(17);
  });
});

describe("logs", () => {
  it("ningun archivo de src escribe por stdout (console.log / process.stdout)", () => {
    for (const file of fs.readdirSync(path.join(__dirname, "..", "src"))) {
      const code = src(file);
      expect(code, file).not.toMatch(/console\.log|process\.stdout/);
    }
  });
});
