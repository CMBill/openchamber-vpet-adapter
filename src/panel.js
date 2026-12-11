import { connectHost } from "@openchamber/sdk";
import { applyHostReady, mountButton } from "@openchamber/sdk/ui";
import { requestLaunch } from "./launch-client.js";

const host = connectHost();
const status = document.querySelector("#status");
let button;

host.onReady((ctx) => {
  applyHostReady(ctx, document.documentElement);
  if (button) return;
  button = mountButton(document.querySelector("#launch"), {
    label: "启动桌宠",
    variant: "outline",
    onClick: launch,
  });
});

async function launch() {
  button.update({ disabled: true });
  status.textContent = "正在启动…";
  delete status.dataset.kind;
  try {
    const notice = await requestLaunch(host);
    status.textContent = notice.message;
    status.dataset.kind = notice.kind;
  } finally {
    button.update({ disabled: false });
  }
}
