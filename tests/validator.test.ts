import { describe, it, expect } from "vitest";
import { validateReadOnly, MAX_SQL_LENGTH } from "../src/validator.js";

describe("validateReadOnly: consultas que DEBEN aceptarse", () => {
  const validas: Array<[string, string]> = [
    ["SELECT simple", "SELECT CardCode, CardName FROM OCRD"],
    ["SELECT con TOP", "SELECT TOP 10 DocEntry, DocNum FROM OINV"],
    ["SELECT DISTINCT", "SELECT DISTINCT CardType FROM OCRD"],
    ["minusculas y espacios de mas", "   select   cardcode   from   ocrd   "],
    ["salto de linea y tabulaciones", "SELECT\n\tCardCode\nFROM\n\tOCRD"],
    ["punto y coma final", "SELECT 1 AS Uno;"],
    ["JOIN con alias", "SELECT a.DocEntry, b.ItemCode FROM OINV a INNER JOIN INV1 b ON a.DocEntry = b.DocEntry"],
    ["WITH (CTE) ... SELECT", "WITH x AS (SELECT CardCode FROM OCRD) SELECT * FROM x"],
    ["dos CTE", "WITH a AS (SELECT 1 AS n), b AS (SELECT 2 AS n) SELECT * FROM a, b"],
    ["UNION ALL", "SELECT CardCode FROM OCRD UNION ALL SELECT CardCode FROM OCRD"],
    ["subconsulta", "SELECT * FROM OCRD WHERE CardCode IN (SELECT CardCode FROM OINV)"],
    ["hint NOLOCK", "SELECT * FROM OINV WITH (NOLOCK)"],
    ["campos con nombre parecido a palabra prohibida", "SELECT CreateDate, UpdateDate, U_Delete, DocStatus FROM OINV"],
    ["palabra prohibida dentro de un texto", "SELECT * FROM OCRD WHERE CardName = 'DROP TABLE OCRD; DELETE FROM OINV'"],
    ["palabra prohibida en un comentario de linea", "SELECT 1 -- DELETE FROM OINV"],
    ["palabra prohibida en un comentario de bloque", "SELECT /* INSERT INTO x */ 1"],
    ["columna entre corchetes con nombre reservado", "SELECT [Update], [Delete] FROM [@MI_TABLA]"],
    ["tabla de usuario con @", "SELECT Code, Name FROM [@MI_TABLA]"],
    ["texto con comilla escapada", "SELECT * FROM OCRD WHERE CardName = 'O''Brien'"],
    ["FOR XML", "SELECT CardCode FROM OCRD FOR XML PATH('')"],
  ];

  it.each(validas)("%s", (_nombre, sql) => {
    const r = validateReadOnly(sql);
    expect(r.ok, r.reason).toBe(true);
  });

  it("devuelve el SQL sin el punto y coma final", () => {
    expect(validateReadOnly("SELECT 1;  ").sql).toBe("SELECT 1");
  });

  it("devuelve el SQL sin espacios sobrantes", () => {
    expect(validateReadOnly("  SELECT 1  ").sql).toBe("SELECT 1");
  });
});

describe("validateReadOnly: consultas que DEBEN rechazarse", () => {
  const invalidas: Array<[string, string]> = [
    ["INSERT", "INSERT INTO OCRD (CardCode) VALUES ('X')"],
    ["UPDATE", "UPDATE OCRD SET CardName = 'X'"],
    ["DELETE", "DELETE FROM OINV"],
    ["MERGE", "MERGE INTO OCRD AS t USING OCRD AS s ON t.CardCode = s.CardCode WHEN MATCHED THEN DELETE"],
    ["DROP", "DROP TABLE OCRD"],
    ["ALTER", "ALTER TABLE OCRD ADD x INT"],
    ["CREATE", "CREATE TABLE x (a INT)"],
    ["TRUNCATE", "TRUNCATE TABLE OINV"],
    ["EXEC", "EXEC sp_who"],
    ["EXECUTE", "EXECUTE ('SELECT 1')"],
    ["sp_ dentro de un SELECT", "SELECT * FROM OCRD WHERE sp_who2 = 1"],
    ["xp_cmdshell", "SELECT 1 FROM master..xp_cmdshell"],
    ["OPENROWSET", "SELECT * FROM OPENROWSET('SQLNCLI', 'Server=x;', 'SELECT 1')"],
    ["OPENQUERY", "SELECT * FROM OPENQUERY(srv, 'SELECT 1')"],
    ["SELECT INTO", "SELECT * INTO copia FROM OCRD"],
    ["varias sentencias con ;", "SELECT 1; SELECT 2"],
    ["SELECT seguido de DROP", "SELECT 1; DROP TABLE OCRD"],
    ["DROP sin punto y coma", "SELECT 1 DROP TABLE OCRD"],
    ["CTE seguida de DELETE", "WITH x AS (SELECT 1 AS n) DELETE FROM OINV"],
    ["empieza con DECLARE", "DECLARE @x INT = 1; SELECT @x"],
    ["empieza con comentario y luego INSERT", "/* hola */ INSERT INTO OCRD (CardCode) VALUES ('X')"],
    ["comentario de bloque sin cerrar", "SELECT 1 /* DROP TABLE OCRD"],
    ["texto sin cerrar", "SELECT 'abc FROM OCRD"],
    ["comentario anidado que esconde un DROP", "SELECT 1 /* /* */ */ ; DROP TABLE OCRD"],
    ["vacia", ""],
    ["solo espacios", "   \n\t  "],
    ["solo un comentario", "-- nada"],
    ["caracter NUL", "SELECT 1\u0000; DROP TABLE OCRD"],
    ["WAITFOR (consumo de recursos)", "SELECT 1 WAITFOR DELAY '00:10:00'"],
    ["BACKUP", "BACKUP DATABASE SBO_PRUEBA TO DISK = 'C:\\x.bak'"],
  ];

  it.each(invalidas)("%s", (_nombre, sql) => {
    const r = validateReadOnly(sql);
    expect(r.ok).toBe(false);
    expect(r.reason).toBeTruthy();
  });

  it("rechaza algo que no es texto", () => {
    expect(validateReadOnly(undefined).ok).toBe(false);
    expect(validateReadOnly(null).ok).toBe(false);
    expect(validateReadOnly(123).ok).toBe(false);
  });

  it("rechaza una consulta demasiado larga", () => {
    const larga = "SELECT " + "1,".repeat(MAX_SQL_LENGTH) + "1";
    expect(validateReadOnly(larga).ok).toBe(false);
  });

  it("nombra la palabra prohibida en el motivo", () => {
    expect(validateReadOnly("SELECT 1 DROP TABLE x").reason).toContain("DROP");
  });
});
