import { defineConfig } from "vitest/config";
export default defineConfig({ resolve: { alias: { "@": import.meta.dirname } }, test: { include: ["tests/live/**/*.live.test.ts"] } });
