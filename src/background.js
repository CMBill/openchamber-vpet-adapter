import { connectHost } from "@openchamber/sdk";
import { requestLaunch } from "./launch-client.js";

const host = connectHost();

host.onResolve(async (request) => {
  if (request.command !== "vpet") return null;
  const notice = await requestLaunch(host);
  await host.toast({ kind: notice.kind, message: notice.message });
  return null;
});
