import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    // Las pruebas de integración comparten base: una crea ejemplos que la otra contaría.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    include: ["tests/*.test.ts", "tests/*.integration.ts"],
    coverage: {
      provider: "v8",
      include: [
        "src/lib/validation.ts",
        "src/lib/cart-storage.ts",
        "src/lib/commerce.ts",
        "src/lib/access.ts",
        "src/lib/limits.ts",
        "src/lib/sales.ts",
        "src/lib/samples.ts",
        "src/lib/form-state.ts",
      ],
      reporter: ["text", "html"],
      thresholds: { lines: 70, statements: 70, functions: 70, branches: 70 },
    },
  },
});
