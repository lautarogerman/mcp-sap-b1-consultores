import { defineConfig } from "vitest/config";

// Tests UNITARIOS: no necesitan base de datos. Se corren con `npm test`.
export default defineConfig({
  test: {
    include: ["tests/*.test.ts"],
  },
});
