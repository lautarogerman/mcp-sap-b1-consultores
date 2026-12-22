# MCP SAP B1 Consultores

Conector MCP para SAP Business One (SQL Server).

> **Proyecto personal, hecho para aprender.** Pensado para probar en un entorno local con una base de prueba.

Permite que una IA (Claude u otra compatible con MCP) **consulte** una base de SAP Business One en castellano.

> **MCP** es un estándar para que una IA use herramientas externas. Este proyecto es el "enchufe" entre la IA y tu base.

## Por dónde empezar

| Quiero... | Leer |
|---|---|
| Instalarlo | [docs/INSTALACION.md](docs/INSTALACION.md) |
| Ver el instructivo ilustrado | [PDF](docs/Instructivo%20MCP%20SAP%20B1.pdf) |
| Entender qué protege y qué no | [docs/SEGURIDAD.md](docs/SEGURIDAD.md) |
| Probar que funciona | [docs/PRUEBAS.md](docs/PRUEBAS.md) |

## Dos servidores

| Servidor | Para qué | Usuario SQL | ¿Cambia la base? |
|---|---|---|---|
| `sapb1-demo` | Demos y consultas | `mcp_ro` (solo lectura) | **No** |
| `sapb1-dev` | Desarrollo, solo en bases de prueba | Uno con permisos | **Sí** |

Empezá por `sapb1-demo`.

## Antes de usarlo

- Usá una **base de prueba o ficticia**: lo que la IA consulta viaja al proveedor de la IA.
- **No escribas en SAP por SQL** (tablas de sistema, sus campos de usuario, ni crear tablas). SAP no lo soporta. `sapb1-dev` tiene herramientas que lo permiten (`create_user_table`, `forceNative`): no las uses.
- Las claves van en `%USERPROFILE%\.sapb1-mcp\`, **nunca** en este repositorio.

## Requisitos

Windows, Node.js 22 o superior, SQL Server y SAP Business One 10.0 sobre SQL Server. Con HANA no funciona tal como está.

## Contenido

| Carpeta | Qué hay |
|---|---|
| `src/` | Código del conector. |
| `tests/` | Pruebas automáticas. |
| `docs/` | Documentación y scripts SQL. |
| `.env.example` | Plantilla de configuración. |

Proyecto para consultores SAP Business One, sin soporte oficial ni relación con SAP.

## Licencia

[MIT](LICENSE): podés usarlo y modificarlo libremente, manteniendo el aviso de autor. Se entrega sin garantías.
