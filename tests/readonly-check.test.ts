import { describe, it, expect } from "vitest";
import { writePrivilegeProblem } from "../src/readonly-check.js";

const base = { EsSysadmin: 0, EsDbOwner: 0, EsDatawriter: 0, EsDdladmin: 0 };

describe("writePrivilegeProblem (login del servidor demo)", () => {
  it("acepta un login solo lectura", () => {
    expect(writePrivilegeProblem(base)).toBeNull();
  });
  it("acepta roles en NULL (no pertenece / no existe el rol)", () => {
    expect(writePrivilegeProblem({ EsSysadmin: null, EsDbOwner: null, EsDatawriter: null, EsDdladmin: null })).toBeNull();
  });
  it("rechaza sysadmin (por ejemplo sa)", () => {
    expect(writePrivilegeProblem({ ...base, EsSysadmin: 1 })).toContain("sysadmin");
  });
  it("rechaza db_owner", () => {
    expect(writePrivilegeProblem({ ...base, EsDbOwner: 1 })).toContain("db_owner");
  });
  it("rechaza db_datawriter", () => {
    expect(writePrivilegeProblem({ ...base, EsDatawriter: 1 })).toContain("db_datawriter");
  });
  it("rechaza db_ddladmin", () => {
    expect(writePrivilegeProblem({ ...base, EsDdladmin: 1 })).toContain("db_ddladmin");
  });
  it("informa todos los roles de mas juntos", () => {
    const r = writePrivilegeProblem({ EsSysadmin: 1, EsDbOwner: 1, EsDatawriter: 1, EsDdladmin: 0 })!;
    expect(r).toContain("sysadmin");
    expect(r).toContain("db_owner");
    expect(r).toContain("db_datawriter");
  });
  it("sin datos no da el visto bueno", () => {
    expect(writePrivilegeProblem(undefined)).not.toBeNull();
  });
});
