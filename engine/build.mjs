import { build } from "esbuild";
const common = { bundle: true, platform: "node", target: "node22", minify: true, sourcemap: false, legalComments: "none" };
await build({
  entryPoints: ["api", "step", "snapshot", "feedback", "remind"].map((n) => `engine/src/${n}.ts`), outdir: "engine/dist", outExtension: { ".js": ".mjs" },
  ...common, format: "esm",
  banner: { js: 'import{createRequire as __cr}from"node:module";const require=__cr(import.meta.url);' },
});
// The voice helper runs on Bedrock AgentCore, which wants one CommonJS .js file.
await build({ ...common, entryPoints: { app: "engine/src/voice/server.ts" }, outdir: "engine/voice-dist", format: "cjs", external: ["bufferutil", "utf-8-validate"] });
