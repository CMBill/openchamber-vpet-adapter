import { connectHost } from "@openchamber/sdk";
import { applyHostReady, mountButton } from "@openchamber/sdk/ui";
import { requestLaunch, requestRunning } from "./launch-client.js";

const host = connectHost();
const status = document.querySelector("#status");
let launchButton;
let refreshButton;
let busy = false;

host.onReady((ctx) => {
  applyHostReady(ctx, document.documentElement);
  if (launchButton) return;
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
