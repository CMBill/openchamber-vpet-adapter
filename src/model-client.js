function parseBody(body) {
  try {
    return JSON.parse(body || "");
  } catch {
    return null;
  }
}

export async function requestModelSettings(host) {
  try {
    const result = await host.serviceRequest({ method: "GET", path: "/vpet/model-settings" });
    const parsed = parseBody(result.body);
    if (!parsed?.ok) return { ok: false, error: parsed?.error || "读不到桌宠模型设置。" };
    return {
      ok: true,
      model: typeof parsed.model === "string" ? parsed.model : "",
      variant: typeof parsed.variant === "string" ? parsed.variant : "",
      variants: Array.isArray(parsed.variants) ? parsed.variants.filter((item) => typeof item === "string") : [],
    };
  } catch {
    return { ok: false, error: "读不到桌宠模型设置。" };
  }
}

export async function requestModelCatalog(host) {
  try {
    const result = await host.serviceRequest({ method: "GET", path: "/vpet/models" });
    const parsed = parseBody(result.body);
    if (!parsed?.ok) return { ok: false, error: parsed?.error || "读不到模型列表，下次打开下拉会再试。" };
    return {
      ok: true,
      models: Array.isArray(parsed.models) ? parsed.models : [],
      defaultModel: typeof parsed.defaultModel === "string" ? parsed.defaultModel : "",
      defaultVariant: typeof parsed.defaultVariant === "string" ? parsed.defaultVariant : "",
      source: typeof parsed.source === "string" ? parsed.source : "none",
    };
  } catch {
    return { ok: false, error: "读不到模型列表，下次打开下拉会再试。" };
  }
}

export async function saveModelSettings(host, { model, variant, variants }) {
  try {
    const result = await host.serviceRequest({
      method: "POST",
      path: "/vpet/model-settings",
      body: JSON.stringify({ model, variant, variants }),
    });
    const parsed = parseBody(result.body);
    if (result.status >= 400 || !parsed?.ok) {
      return { ok: false, error: parsed?.error || "没能保存模型设置。" };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "没能保存模型设置。" };
  }
}
