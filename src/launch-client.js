import { launchNotice } from "./launch-notice.js";

export async function requestLaunch(host) {
  let status = "failed";
  try {
    const result = await host.serviceRequest({ method: "POST", path: "/vpet/launch" });
    status = readStatus(result.body) || "failed";
  } catch {
    status = "failed";
  }
  return launchNotice(status);
}

function readStatus(body) {
  try {
    const parsed = JSON.parse(body || "");
    return typeof parsed?.status === "string" ? parsed.status : "";
  } catch {
    return "";
  }
}
