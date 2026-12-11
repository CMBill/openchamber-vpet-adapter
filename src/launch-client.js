import { launchNotice, runningNotice } from "./launch-notice.js";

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

export async function requestRunning(host) {
  try {
    const result = await host.serviceRequest({ method: "GET", path: "/vpet/running" });
    return runningNotice(readRunning(result.body));
  } catch {
    return runningNotice(null);
  }
}

function readJson(body) {
  try {
    return JSON.parse(body || "");
  } catch {
    return null;
  }
}

function readStatus(body) {
  const parsed = readJson(body);
  return typeof parsed?.status === "string" ? parsed.status : "";
}

function readRunning(body) {
  const parsed = readJson(body);
  return typeof parsed?.running === "boolean" ? parsed.running : null;
}
