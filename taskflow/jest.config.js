export default {
  roots: ["<rootDir>/tests"],
  // Expresión regular y no glob: así también corre dentro de carpetas con punto.
  testRegex: ["\\.test\\.js$"],
  testEnvironment: "node",
  testTimeout: 30_000,
  transform: {},
  collectCoverageFrom: [
    "server/accounts.js",
    "server/admin.js",
    "server/app.js",
    "server/auth.js",
    "server/boards.js",
    "server/demo.js",
    "server/order.js",
    "server/dashboard.js",
    "server/operations.js",
  ],
  coverageThreshold: {
    global: { lines: 70, statements: 70, functions: 70, branches: 70 },
  },
};
