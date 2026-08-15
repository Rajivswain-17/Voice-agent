import "dotenv/config";
import { Documentation } from "express-zod-api";
import { routing } from "./routing.js";
import { mkdirSync, writeFileSync } from "fs";

const config = {
  cors: () => ({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  }),
  logger: { level: "warn" as const, color: false },
};

const documentation = new Documentation({
  routing,
  config,
  version: "1.0.0",
  title: "API",
  serverUrl: "http://localhost:3000",
  composition: "inline",
});

import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const docsDir = path.resolve(dir, "../docs");

mkdirSync(docsDir, { recursive: true });
writeFileSync(path.join(docsDir, "openapi.json"), documentation.getSpecAsJson());
writeFileSync(path.join(docsDir, "openapi.yaml"), documentation.getSpecAsYaml());
console.log(`OpenAPI spec generated → ${path.join(docsDir, "openapi.json")}`);
