import { describe, it, expect } from "vitest";
import path from "node:path";
import { loadSettings, envFilePath, parseIntSetting, DEFAULT_MAX_ROWS, DEFAULT_TIMEOUT_MS } from "../src/config.js";

describe("loadSettings", () => {
  it("usa los valores por defecto si no hay variables", () => {
    expect(loadSettings({})).toEqual({ maxRows: DEFAULT_MAX_ROWS, queryTimeoutMs: DEFAULT_TIMEOUT_MS });
  });
  it("usa los valores por defecto si las variables estan vacias", () => {
    expect(loadSettings({ MAX_ROWS: "", QUERY_TIMEOUT_MS: "  " })).toEqual({ maxRows: 200, queryTimeoutMs: 15000 });
  });
  it("toma MAX_ROWS y QUERY_TIMEOUT_MS del entorno", () => {
    expect(loadSettings({ MAX_ROWS: "50", QUERY_TIMEOUT_MS: "5000" })).toEqual({ maxRows: 50, queryTimeoutMs: 5000 });
  });
  it("rechaza un valor no numerico", () => {
    expect(() => loadSettings({ MAX_ROWS: "mucho" })).toThrow(/MAX_ROWS/);
  });
  it("rechaza un valor decimal", () => {
    expect(() => loadSettings({ MAX_ROWS: "10.5" })).toThrow(/MAX_ROWS/);
  });
  it("rechaza MAX_ROWS en cero o negativo", () => {
    expect(() => loadSettings({ MAX_ROWS: "0" })).toThrow(/MAX_ROWS/);
    expect(() => loadSettings({ MAX_ROWS: "-5" })).toThrow(/MAX_ROWS/);
  });
  it("rechaza MAX_ROWS por encima del tope (10000)", () => {
    expect(() => loadSettings({ MAX_ROWS: "10001" })).toThrow(/MAX_ROWS/);
  });
  it("rechaza un timeout demasiado chico o demasiado grande", () => {
    expect(() => loadSettings({ QUERY_TIMEOUT_MS: "10" })).toThrow(/QUERY_TIMEOUT_MS/);
    expect(() => loadSettings({ QUERY_TIMEOUT_MS: "999999" })).toThrow(/QUERY_TIMEOUT_MS/);
  });
  it("parseIntSetting acepta los extremos del rango", () => {
    expect(parseIntSetting("X", "1", 5, 1, 10)).toBe(1);
    expect(parseIntSetting("X", "10", 5, 1, 10)).toBe(10);
  });
});

describe("envFilePath", () => {
  it("el servidor demo lee demo.env de la carpeta ~/.sapb1-mcp", () => {
    expect(envFilePath("demo", {}, "C:\\Users\\x")).toBe(path.join("C:\\Users\\x", ".sapb1-mcp", "demo.env"));
  });
  it("el servidor dev lee dev.env de la carpeta ~/.sapb1-mcp", () => {
    expect(envFilePath("dev", {}, "C:\\Users\\x")).toBe(path.join("C:\\Users\\x", ".sapb1-mcp", "dev.env"));
  });
  it("SAPB1_ENV_FILE tiene prioridad", () => {
    expect(envFilePath("demo", { SAPB1_ENV_FILE: "D:\\otro.env" }, "C:\\Users\\x")).toBe("D:\\otro.env");
  });
});
