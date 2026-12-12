import assert from "node:assert/strict";
import test from "node:test";
import {
  loadModelCatalog,
  parseModelCatalog,
  parseModelLines,
  readOpenChamberSettings,
  settingsModels,
  validateModelSettings,
} from "../src/model-settings.js";
import { runChat } from "../src/chat.js";

const catalogPayload = {
  data: [
    {
      id: "deepseek-v4.1-flash",
      providerID: "opencode-go",
      modelID: "deepseek-v4.1-flash",
      name: "DeepSeek V4.1 Flash",
      type: "chat",
      enabled: true,
      variants: [{ id: "low" }, { id: "high" }, { id: "max" }],
    },
    {
      id: "grok-4.7",
      providerID: "xai",
      modelID: "grok-4.7",
      name: "Grok 4.7",
      type: "chat",
      enabled: true,
      variants: [{ id: "low" }, { id: "xhigh" }],
    },
    {
      id: "hidden",
      providerID: "xai",
      modelID: "hidden",
      name: "Hidden",
      type: "chat",
      enabled: false,
    },
    {
      id: "embed",
      providerID: "xai",
      modelID: "embed",
      name: "Embedding",
      type: "embedding",
      enabled: true,
    },
    {
      id: "deepseek-v4.1-flash",
      providerID: "opencode-go",
      modelID: "deepseek-v4.1-flash",
      name: "DeepSeek again",
      type: "chat",
      enabled: true,
      variants: [{ id: "low" }],
    },
  ],
};

test("the model catalog keeps enabled chat models with their strengths", () => {
  const models = parseModelCatalog(catalogPayload);
  assert.equal(models.length, 2);
  assert.deepEqual(models[0], {
    id: "opencode-go/deepseek-v4.1-flash",
    label: "DeepSeek V4.1 Flash",
    variants: ["low", "high", "max"],
  });
  assert.deepEqual(models[1], {
    id: "xai/grok-4.7",
    label: "Grok 4.7",
    variants: ["low", "xhigh"],
  });
});

test("a plain models listing is still usable when the api command is missing", () => {
  const models = parseModelLines("opencode-go/deepseek-v4.1-flash\nnot a ref\nxai/grok-4.7\n");
  assert.deepEqual(models, [
    { id: "opencode-go/deepseek-v4.1-flash", label: "opencode-go/deepseek-v4.1-flash", variants: [] },
    { id: "xai/grok-4.7", label: "xai/grok-4.7", variants: [] },
  ]);
});

test("OpenChamber settings supply the default model and recent strengths", () => {
  const settings = readOpenChamberSettings({
    readFile: () =>
      JSON.stringify({
        opencodeBinary: "/opt/opencode",
        defaultModel: "opencode-go/deepseek-v4.1-flash",
        defaultVariant: "max",
        favoriteModels: [{ providerID: "xai", modelID: "grok-4.7" }],
        recentModels: [
          { providerID: "opencode-go", modelID: "deepseek-v4.1-flash" },
          { providerID: "xai", modelID: "grok-4.7" },
        ],
        recentEfforts: { "xai/grok-4.7": ["default", "xhigh"] },
        lastUsedEfforts: { "xai/grok-4.7": "xhigh" },
      }),
  });
  assert.equal(settings.opencodeBinary, "/opt/opencode");
  assert.equal(settings.defaultModel, "opencode-go/deepseek-v4.1-flash");
  assert.equal(settings.defaultVariant, "max");
  assert.deepEqual(settings.favoriteModels, ["xai/grok-4.7"]);
  assert.deepEqual(settings.recentModels, ["opencode-go/deepseek-v4.1-flash", "xai/grok-4.7"]);
  assert.deepEqual(settingsModels(settings), [
    { id: "xai/grok-4.7", label: "xai/grok-4.7", variants: ["default", "xhigh"] },
    { id: "opencode-go/deepseek-v4.1-flash", label: "opencode-go/deepseek-v4.1-flash", variants: [] },
  ]);
});

test("a broken settings file leaves safe defaults", () => {
  const settings = readOpenChamberSettings({ readFile: () => "{not json" });
  assert.equal(settings.defaultModel, "");
  assert.deepEqual(settings.favoriteModels, []);
});

test("the catalog comes from the local OpenCode api first", async () => {
  const calls = [];
  const result = await loadModelCatalog({
    settings: { opencodeBinary: "C:\\Tools\\opencode.cmd" },
    workspaceDir: "C:\\workspace",
    run: async (binary, args) => {
      calls.push([binary, args]);
      return JSON.stringify(catalogPayload);
    },
  });
  assert.equal(result.source, "opencode");
  assert.equal(result.models.length, 2);
  assert.equal(calls[0][0], "C:\\Tools\\opencode.cmd");
  assert.deepEqual(calls[0][1], ["api", "GET", "/api/model", "--param", "directory=C:\\workspace"]);
});

test("a failing CLI falls back to OpenChamber favorites", async () => {
  const result = await loadModelCatalog({
    settings: {
      defaultModel: "xai/grok-4.7",
      favoriteModels: ["xai/grok-4.7"],
      recentModels: [],
      recentEfforts: { "xai/grok-4.7": ["xhigh"] },
      lastUsedEfforts: {},
    },
    workspaceDir: "C:\\workspace",
    run: async () => null,
  });
  assert.equal(result.source, "settings");
  assert.deepEqual(result.models, [{ id: "xai/grok-4.7", label: "xai/grok-4.7", variants: ["xhigh"] }]);
  assert.equal(result.defaultModel, "xai/grok-4.7");
});

test("nothing readable leaves an empty catalog", async () => {
  const result = await loadModelCatalog({ settings: {}, workspaceDir: "C:\\workspace", run: async () => null });
  assert.equal(result.source, "none");
  assert.deepEqual(result.models, []);
});

test("a saved model and strength must match the catalog", () => {
  const catalog = { models: parseModelCatalog(catalogPayload) };
  assert.deepEqual(validateModelSettings({ model: "xai/grok-4.7", variant: "xhigh", catalog }), {
    ok: true,
    model: "xai/grok-4.7",
    variant: "xhigh",
    variants: ["low", "xhigh"],
  });
  assert.equal(validateModelSettings({ model: "xai/grok-4.7", variant: "max", catalog }).code, "UNKNOWN_VARIANT");
  assert.equal(validateModelSettings({ model: "nope/nope", catalog }).code, "UNKNOWN_MODEL");
  assert.equal(validateModelSettings({ model: "not a model" }).code, "BAD_MODEL");
  assert.equal(validateModelSettings({ model: "", variant: "high" }).code, "NO_MODEL");
});

test("a saved choice without a loaded catalog keeps its strength snapshot", () => {
  const result = validateModelSettings({
    model: "xai/grok-4.7",
    variant: "xhigh",
    clientVariants: ["low", "xhigh", "bad variant"],
  });
  assert.deepEqual(result, {
    ok: true,
    model: "xai/grok-4.7",
    variant: "xhigh",
    variants: ["low", "xhigh"],
  });
});

test("the pet session starts with the saved model and strength", async () => {
  let started = null;
  const state = { sessionId: null, persona: "", model: "opencode-go/deepseek-v4.1-flash", variant: "max" };
  const result = await runChat({
    host: {
      start: async (input) => {
        started = input;
        return { sessionId: "s1" };
      },
      send: async () => {},
      status: async () => "idle",
      lastReply: async () => "新的回复",
      stop: async () => {},
    },
    state,
    workspaceDir: "C:\\workspace",
    recentWork: "",
    pet: { text: "在吗" },
    subscribe: () => () => {},
  });
  assert.equal(started.model, "opencode-go/deepseek-v4.1-flash");
  assert.equal(started.variant, "max");
  assert.equal(state.sessionId, "s1");
  assert.equal(result.reply, "新的回复");
});

test("an empty model setting leaves the session on the OpenChamber default", async () => {
  let started = null;
  await runChat({
    host: {
      start: async (input) => {
        started = input;
        return { sessionId: "s1" };
      },
      send: async () => {},
      status: async () => "idle",
      lastReply: async () => "好",
      stop: async () => {},
    },
    state: { sessionId: null, persona: "", model: "", variant: "" },
    workspaceDir: "C:\\workspace",
    recentWork: "",
    pet: { text: "在吗" },
    subscribe: () => () => {},
  });
  assert.equal("model" in started, false);
  assert.equal("variant" in started, false);
});
