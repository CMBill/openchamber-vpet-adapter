import { execFile, exec } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MODEL_CATALOG_TTL_MS = 60_000;
const CLI_TIMEOUT_MS = 5_000;
const CATALOG_TIMEOUT_MS = 8_000;
const MAX_OUTPUT = 8 * 1024 * 1024;

function homeDirectory(env) {
  return env.USERPROFILE || env.HOME || os.homedir();
}

export function openChamberSettingsPath(env = process.env) {
  const configHome =
    typeof env.XDG_CONFIG_HOME === "string" && env.XDG_CONFIG_HOME.trim()
      ? env.XDG_CONFIG_HOME.trim()
      : path.join(homeDirectory(env), ".config");
  return path.join(configHome, "openchamber", "settings.json");
}

function asModelRef(value) {
  if (!value || typeof value !== "object") return "";
  const providerID = typeof value.providerID === "string" ? value.providerID.trim() : "";
  const modelID = typeof value.modelID === "string" ? value.modelID.trim() : "";
  return providerID && modelID ? `${providerID}/${modelID}` : "";
}

function asUniqueStrings(value) {
  if (!Array.isArray(value)) return [];
  const result = [];
  for (const item of value) {
    const text = typeof item === "string" ? item.trim() : "";
    if (text && !result.includes(text)) result.push(text);
  }
  return result;
}

function asEffortLists(value) {
  const result = {};
  if (!value || typeof value !== "object") return result;
  for (const [key, list] of Object.entries(value)) {
    const ref = String(key || "").trim();
    const efforts = asUniqueStrings(list);
    if (ref && efforts.length > 0) result[ref] = efforts;
  }
  return result;
}

function asLastEfforts(value) {
  const result = {};
  if (!value || typeof value !== "object") return result;
  for (const [key, effort] of Object.entries(value)) {
    const ref = String(key || "").trim();
    const text = typeof effort === "string" ? effort.trim() : "";
    if (ref && text) result[ref] = text;
  }
  return result;
}

export function readOpenChamberSettings({ env = process.env, readFile = fs.readFileSync, settingsPath = openChamberSettingsPath(env) } = {}) {
  const empty = {
    opencodeBinary: "",
    defaultModel: "",
    defaultVariant: "",
    favoriteModels: [],
    recentModels: [],
    recentEfforts: {},
    lastUsedEfforts: {},
  };
  let parsed;
  try {
    parsed = JSON.parse(readFile(settingsPath, "utf8"));
  } catch {
    return empty;
  }
  if (!parsed || typeof parsed !== "object") return empty;
  return {
    opencodeBinary: typeof parsed.opencodeBinary === "string" ? parsed.opencodeBinary.trim() : "",
    defaultModel: typeof parsed.defaultModel === "string" ? parsed.defaultModel.trim() : "",
    defaultVariant: typeof parsed.defaultVariant === "string" ? parsed.defaultVariant.trim() : "",
    favoriteModels: asUniqueStrings(parsed.favoriteModels?.map(asModelRef)),
    recentModels: asUniqueStrings(parsed.recentModels?.map(asModelRef)),
    recentEfforts: asEffortLists(parsed.recentEfforts),
    lastUsedEfforts: asLastEfforts(parsed.lastUsedEfforts),
  };
}

function variantIds(value) {
  const result = [];
  if (!Array.isArray(value)) return result;
  for (const variant of value) {
    const id = typeof variant === "string" ? variant.trim() : String(variant?.id || "").trim();
    if (id && !result.includes(id)) result.push(id);
  }
  return result;
}

export function parseModelCatalog(payload) {
  const entries = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
  const models = [];
  const seen = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    if (entry.enabled === false) continue;
    if (typeof entry.type === "string" && entry.type !== "chat") continue;
    const providerID = String(entry.providerID || "").trim();
    const modelID = String(entry.modelID || entry.id || "").trim();
    if (!providerID || !modelID || providerID.includes("/") || modelID.includes("/")) continue;
    const id = `${providerID}/${modelID}`;
    if (seen.has(id)) continue;
    seen.add(id);
    models.push({
      id,
      label: String(entry.name || "").trim() || modelID,
      variants: variantIds(entry.variants),
    });
  }
  models.sort((a, b) => a.label.localeCompare(b.label, "en") || a.id.localeCompare(b.id, "en"));
  return models;
}

export function parseModelLines(text) {
  const models = [];
  const seen = new Set();
  for (const line of String(text || "").split(/\r?\n/)) {
    const id = line.trim();
    if (!/^[^\s/]+\/[^\s/]+$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    models.push({ id, label: id, variants: [] });
  }
  return models;
}

export function settingsModels(settings) {
  const refs = [];
  for (const ref of [...(settings.favoriteModels || []), ...(settings.recentModels || [])]) {
    if (ref && !refs.includes(ref)) refs.push(ref);
  }
  return refs.map((ref) => {
    const variants = settings.recentEfforts?.[ref] || [];
    const last = settings.lastUsedEfforts?.[ref];
    return {
      id: ref,
      label: ref,
      variants: last && !variants.includes(last) ? [...variants, last] : [...variants],
    };
  });
}

function quoteWindows(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function runCommand(binary, args, { timeoutMs = CLI_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    const done = (error, stdout) => resolve(error ? null : String(stdout || ""));
    try {
      if (process.platform === "win32") {
        const command = [binary, ...args].map(quoteWindows).join(" ");
        exec(command, { windowsHide: true, timeout: timeoutMs, maxBuffer: MAX_OUTPUT }, done);
      } else {
        execFile(binary, args, { timeout: timeoutMs, maxBuffer: MAX_OUTPUT }, done);
      }
    } catch {
      resolve(null);
    }
  });
}

function binaries(settings) {
  const list = [];
  if (settings.opencodeBinary) list.push(settings.opencodeBinary);
  list.push("opencode");
  return [...new Set(list)];
}

async function readCatalogFromCli(settings, workspaceDir, run) {
  const deadline = Date.now() + CATALOG_TIMEOUT_MS;
  for (const binary of binaries(settings)) {
    if (Date.now() >= deadline) break;
    const timeoutMs = Math.min(CLI_TIMEOUT_MS, Math.max(500, deadline - Date.now()));
    const stdout = await run(binary, ["api", "GET", "/api/model", "--param", `directory=${workspaceDir}`], { timeoutMs });
    if (stdout) {
      try {
        const models = parseModelCatalog(JSON.parse(stdout));
        if (models.length > 0) return models;
      } catch {
        // A CLI that cannot answer the API still gets the plain models command.
      }
    }
    if (Date.now() >= deadline) break;
    const lines = await run(binary, ["models"], {
      timeoutMs: Math.min(CLI_TIMEOUT_MS, Math.max(500, deadline - Date.now())),
    });
    const models = parseModelLines(lines);
    if (models.length > 0) return models;
  }
  return [];
}

export async function loadModelCatalog({ settings, workspaceDir, run = runCommand } = {}) {
  const resolved = settings || readOpenChamberSettings();
  const fromCli = await readCatalogFromCli(resolved, workspaceDir, run);
  if (fromCli.length > 0) {
    return {
      models: fromCli,
      defaultModel: resolved.defaultModel,
      defaultVariant: resolved.defaultVariant,
      source: "opencode",
    };
  }
  const fallback = settingsModels(resolved);
  return {
    models: fallback,
    defaultModel: resolved.defaultModel,
    defaultVariant: resolved.defaultVariant,
    source: fallback.length > 0 ? "settings" : "none",
  };
}

export function normalizeModel(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  const slash = text.indexOf("/");
  if (slash <= 0 || slash === text.length - 1) return "";
  if (/\s/.test(text)) return "";
  return text;
}

export function normalizeVariant(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return /^[A-Za-z0-9._-]{1,64}$/.test(text) ? text : "";
}

export function validateModelSettings({ model, variant, catalog, clientVariants } = {}) {
  const cleanModel = normalizeModel(model);
  if (model && !cleanModel) {
    return { ok: false, error: "模型格式不对，应为 provider/model。", code: "BAD_MODEL" };
  }
  const cleanVariant = normalizeVariant(variant);
  if (variant && !cleanVariant) {
    return { ok: false, error: "思考强度的格式不对。", code: "BAD_VARIANT" };
  }
  if (!cleanModel && cleanVariant) {
    return { ok: false, error: "先选模型，再选思考强度。", code: "NO_MODEL" };
  }
  const entry = cleanModel && catalog ? catalog.models.find((item) => item.id === cleanModel) : null;
  if (cleanModel && catalog && !entry) {
    return { ok: false, error: "这个模型不在当前列表里。", code: "UNKNOWN_MODEL" };
  }
  if (entry && cleanVariant && !entry.variants.includes(cleanVariant)) {
    return { ok: false, error: "这个模型不支持该思考强度。", code: "UNKNOWN_VARIANT" };
  }
  const snapshot = entry
    ? entry.variants
    : asUniqueStrings(clientVariants).map(normalizeVariant).filter(Boolean).slice(0, 32);
  return { ok: true, model: cleanModel, variant: cleanVariant, variants: snapshot };
}
