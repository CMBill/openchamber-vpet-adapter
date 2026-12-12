import { readFileSync } from "node:fs";
import { parseManifestJson } from "../node_modules/@openchamber/sdk/dist/schemas.js";

const parsed = parseManifestJson(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
if (!parsed.ok) {
  console.error(`${parsed.code}: ${parsed.message}`);
  process.exit(1);
}
const code = readFileSync(new URL("../service/main.js", import.meta.url), "utf8");
const background = readFileSync(new URL("../background/main.js", import.meta.url), "utf8");
const panel = readFileSync(new URL("../panel/main.js", import.meta.url), "utf8");
const problems = [];
if (/from\s+["']@openchamber\/sdk/.test(code)) problems.push("service/main.js still imports @openchamber/sdk");
if (!code.includes("OPENCHAMBER_SERVICE_PORT")) problems.push("service/main.js never reads OPENCHAMBER_SERVICE_PORT");
if (!code.includes("/vpet/launch")) problems.push("service/main.js has no /vpet/launch route");
if (!code.includes("/vpet/running")) problems.push("service/main.js has no /vpet/running route");
if (!code.includes("/vpet/models")) problems.push("service/main.js has no /vpet/models route");
if (!code.includes("/vpet/model-settings")) problems.push("service/main.js has no /vpet/model-settings route");
if (/from\s+["']@openchamber\/sdk/.test(background)) problems.push("background/main.js still imports @openchamber/sdk");
if (!background.includes("/vpet/launch")) problems.push("background/main.js never calls /vpet/launch");
if (/from\s+["']@openchamber\/sdk/.test(panel)) problems.push("panel/main.js still imports @openchamber/sdk");
if (!panel.includes("/vpet/launch")) problems.push("panel/main.js never calls /vpet/launch");
if (!panel.includes("/vpet/running")) problems.push("panel/main.js never calls /vpet/running");
if (!panel.includes("/vpet/models")) problems.push("panel/main.js never calls /vpet/models");
if (!panel.includes("/vpet/model-settings")) problems.push("panel/main.js never calls /vpet/model-settings");
if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
console.log("Package is ready to add in Settings → Extensions.");
