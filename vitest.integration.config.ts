import { defineConfig } from "vitest/config";

// Tests de INTEGRACION: arrancan dist/demo.js de verdad y consultan la base de prueba con el login de solo lectura.
// Se corren con `npm run test:integration` (compila antes). Necesitan ~/.sapb1-mcp/demo.env completo.
export default defineConfig({
  test: {
    include: ["tests/integration/*.test.ts"],
    testTimeout: 60000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
});
