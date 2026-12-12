import { connectHost } from "@openchamber/sdk";
import { applyHostReady, mountButton, mountSelect } from "@openchamber/sdk/ui";
import { requestLaunch, requestRunning } from "./launch-client.js";
import { requestModelCatalog, requestModelSettings, saveModelSettings } from "./model-client.js";

const host = connectHost();
const status = document.querySelector("#status");
const modelNote = document.querySelector("#model-note");
const section = document.querySelector("#model-settings");

let launchButton;
let refreshButton;
let busy = false;

let started = false;
let modelSelect;
let variantSelect;
let saveButton;
let saving = false;

let savedModel = "";
let savedVariant = "";
let savedVariants = [];
let selectedModel = "";
let selectedVariant = "";
let catalog = null;
let catalogPromise = null;

const DEFAULT_MODEL_LABEL = "跟随 OpenChamber 默认";
const DEFAULT_VARIANT_LABEL = "跟随模型默认";
const VARIANT_LABELS = {
  none: "关闭",
  minimal: "最低",
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "很高",
  max: "最高",
};

host.onReady((ctx) => {
  applyHostReady(ctx, document.documentElement);
  if (started) return;
  started = true;
  launchButton = mountButton(document.querySelector("#launch"), {
    label: "启动桌宠",
    variant: "outline",
    onClick: () => run("正在启动…", () => requestLaunch(host)),
  });
  refreshButton = mountButton(document.querySelector("#refresh"), {
    label: "刷新状态",
    variant: "outline",
    onClick: () => run("正在查询…", () => requestRunning(host)),
  });
  void setupModels();
});

async function run(pending, request) {
  if (busy) return;
  busy = true;
  launchButton.update({ disabled: true });
  refreshButton.update({ disabled: true });
  status.textContent = pending;
  delete status.dataset.kind;
  try {
    const notice = await request();
    status.textContent = notice.message;
    status.dataset.kind = notice.kind;
  } finally {
    busy = false;
    launchButton.update({ disabled: false });
    refreshButton.update({ disabled: false });
  }
}

async function setupModels() {
  const settings = await requestModelSettings(host);
  if (settings.ok) {
    savedModel = settings.model;
    savedVariant = settings.variant;
    savedVariants = settings.variants;
  }
  selectedModel = savedModel;
  selectedVariant = savedVariant;

  modelSelect = mountSelect(document.querySelector("#model-select"), {
    label: "模型",
    value: selectedModel,
    options: modelOptions(),
    searchable: true,
    searchPlaceholder: "搜索模型",
    onChange: (id) => {
      selectedModel = id;
      selectedVariant = "";
      modelSelect.update({ value: id });
      paintVariants();
    },
  });
  variantSelect = mountSelect(document.querySelector("#variant-select"), {
    label: "思考强度",
    value: selectedVariant,
    options: variantOptions(currentVariants()),
    placeholder: "先选模型",
    disabled: !variantEnabled(),
    onChange: (id) => {
      selectedVariant = id;
      variantSelect.update({ value: id });
    },
  });
  saveButton = mountButton(document.querySelector("#model-save"), {
    label: "保存",
    variant: "outline",
    onClick: saveModels,
  });
  section.hidden = false;

  const trigger = document.querySelector("#model-select .oc-sdk-trigger");
  trigger?.addEventListener("pointerdown", () => {
    if (!catalog) void ensureCatalog();
  });
  trigger?.addEventListener("keydown", (event) => {
    if (!catalog && (event.key === "Enter" || event.key === " " || event.key === "ArrowDown")) {
      void ensureCatalog();
    }
  });

  if (!settings.ok) {
    setNote(settings.error, "error");
  } else {
    setNote("打开「模型」下拉时才会读取本机模型列表。", "info");
  }
}

function modelOptions() {
  const options = [{ id: "", label: DEFAULT_MODEL_LABEL }];
  const seen = new Set([""]);
  if (catalog) {
    for (const model of catalog.models) {
      if (seen.has(model.id)) continue;
      seen.add(model.id);
      const provider = model.id.split("/")[0];
      const hint = model.id === catalog.defaultModel ? "OpenChamber 默认" : model.id;
      options.push({ id: model.id, label: `${model.label} · ${provider}`, hint });
    }
  }
  if (savedModel && !seen.has(savedModel)) {
    seen.add(savedModel);
    options.push({ id: savedModel, label: savedModel, hint: "当前保存" });
  }
  if (selectedModel && !seen.has(selectedModel)) {
    seen.add(selectedModel);
    options.push({ id: selectedModel, label: selectedModel, hint: "当前选择" });
  }
  return options;
}

function currentVariants() {
  if (selectedModel && catalog) {
    const entry = catalog.models.find((model) => model.id === selectedModel);
    if (entry) return entry.variants;
  }
  if (selectedModel && selectedModel === savedModel) return savedVariants;
  return [];
}

function variantOptions(variants) {
  const options = [{ id: "", label: DEFAULT_VARIANT_LABEL }];
  const seen = new Set([""]);
  for (const id of variants) {
    if (seen.has(id)) continue;
    seen.add(id);
    const label = VARIANT_LABELS[id] ? `${VARIANT_LABELS[id]}（${id}）` : id;
    options.push({ id, label });
  }
  if (selectedVariant && !seen.has(selectedVariant)) {
    options.push({ id: selectedVariant, label: selectedVariant });
  }
  return options;
}

function variantEnabled() {
  return Boolean(selectedModel) && currentVariants().length > 0;
}

function paintVariants() {
  const variants = currentVariants();
  variantSelect.update({
    options: variantOptions(variants),
    value: selectedVariant,
    disabled: !selectedModel || variants.length === 0,
  });
}

async function ensureCatalog() {
  if (catalog) return;
  if (catalogPromise) return catalogPromise;
  catalogPromise = (async () => {
    setNote("正在读取模型列表…", "info");
    const result = await requestModelCatalog(host);
    if (!result.ok) {
      setNote(result.error, "error");
      return;
    }
    catalog = result;
    modelSelect.update({ options: modelOptions() });
    paintVariants();
    if (result.source === "opencode") {
      setNote("模型列表来自本机 OpenCode。", "info");
    } else if (result.source === "settings") {
      setNote("没找到 opencode 命令，先用 OpenChamber 的收藏和最近模型。", "info");
    } else {
      setNote("没找到可用模型，暂时只能跟随 OpenChamber 默认。", "error");
    }
  })().finally(() => {
    catalogPromise = null;
  });
  return catalogPromise;
}

async function saveModels() {
  if (saving) return;
  saving = true;
  saveButton.update({ disabled: true });
  setNote("正在保存…", "info");
  try {
    const variants = currentVariants();
    const result = await saveModelSettings(host, {
      model: selectedModel,
      variant: selectedVariant,
      variants,
    });
    if (!result.ok) {
      setNote(result.error, "error");
      return;
    }
    savedModel = selectedModel;
    savedVariant = selectedVariant;
    savedVariants = variants;
    setNote("已保存。当前对话会结束，下一句开始使用新设置。", "success");
  } finally {
    saving = false;
    saveButton.update({ disabled: false });
  }
}

function setNote(text, kind) {
  modelNote.textContent = text || "";
  if (kind) modelNote.dataset.kind = kind;
  else delete modelNote.dataset.kind;
}
