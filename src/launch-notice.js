export function launchNotice(status) {
  if (status === "started") return { kind: "success", message: "桌宠已启动。" };
  if (status === "already-running") return { kind: "info", message: "桌宠已经在运行。" };
  if (status === "not-found") {
    return { kind: "error", message: "没找到桌宠。可以设置 VPET_EXE 指向 VPet-Simulator.Windows.exe。" };
  }
  return { kind: "error", message: "没能启动桌宠。" };
}
