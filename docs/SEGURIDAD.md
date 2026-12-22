# Seguridad

## Cómo se protege `sapb1-demo`

| Capa | Qué hace |
|---|---|
| 1. Usuario de solo lectura | SQL Server rechaza cualquier escritura. **Es la barrera real: no la saques.** |
| 2. Control al arrancar | No consulta si el usuario es `sysadmin`, `db_owner`, `db_datawriter` o `db_ddladmin`. |
| 3. Validador | La consulta libre solo acepta **una** sentencia `SELECT` o `WITH ... SELECT`. |
| 4. Sin herramientas de escritura | El código de escritura no se carga en la demo. |
| 5. Parámetros | Lo que escribe la persona viaja como parámetro, no pegado en el SQL. |
| 6. Límites | `MAX_ROWS` (200) y `QUERY_TIMEOUT_MS` (15000). |
| 7. Registros sin datos | No se guarda el texto de las consultas ni los resultados. |

## Lo que NO protege

- **La confidencialidad.** `mcp_ro` lee casi toda la base, y lo consultado viaja al modelo de IA.
- **Los usuarios de SAP.** `mcp_ro` puede leer `OUSR` (incluye las claves cifradas). Para bloquearlo, usá el `DENY` comentado en `sql/01_crear_login_mcp_ro.sql`.
- El validador es por texto y no es infalible. Por eso importa la capa 1.

## `sapb1-dev`

- Con un usuario como `sa` puede modificar o borrar cualquier cosa.
- Las escrituras piden `confirm: true`, pero el control sobre tablas de SAP se puede saltear con `forceNative` y **no detecta `EXEC` ni `MERGE`**.
- `create_user_table` crea tablas por SQL, algo que SAP no soporta: usá el Administrador de tablas de SAP o el SDK.
- Solo en bases de prueba. Nunca en bases de clientes ni en demos.

## Buenas prácticas

- Claves distintas en cada PC; `demo.env` y `dev.env` no se copian ni se suben.
- Si la base está en otra máquina: `DB_ENCRYPT=true`.
- Validá con SAP o tu partner las implicancias de licencia antes de usarlo con un cliente (*no verificado*).

## Si sospechás un problema

1. Quitá el conector de tu IA.
2. En SQL Server: `ALTER LOGIN mcp_ro DISABLE;`
3. Cambiá la clave y actualizá `demo.env`.
