import { connectHost } from "@openchamber/sdk";
import { requestLaunch } from "./launch-client.js";

const host = connectHost();
const button = document.querySelector("#launch");
const status = document.querySelector("#status");

button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = "正在启动…";
  try {
    const notice = await requestLaunch(host);
    status.textContent = notice.message;
  } finally {
    button.disabled = false;
  }
});
