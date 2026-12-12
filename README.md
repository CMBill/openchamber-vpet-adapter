# VPet OpenChamber 扩展

OpenChamber 启动时会拉起这里的本地服务。桌宠插件只跟这个服务说话。

右侧图标条会出现 VPet。点开后，侧栏里有「启动桌宠」和「刷新状态」。启动结果写在按钮下面；刷新状态只在点击时查一次进程，在跑显示「桌宠正在运行。」，不在则显示「桌宠未在运行。」。聊天框里发送 `/vpet` 也可以启动。已经在运行，或没找到程序时，会说明原因。程序默认从 Steam 库里的 `VPet-Simulator.Windows.exe` 找；找不到时再用 `D:\SteamLibrary\steamapps\common\VPet\VPet-Simulator.Windows.exe`。安装位置不同就设置环境变量 `VPET_EXE`，指向那个 exe。

下面还有「桌宠模型」：模型和思考强度都默认跟随 OpenChamber。只有打开「模型」下拉时才会去本机 OpenCode 读取模型列表（缓存一分钟）；选好并保存后，当前桌宠对话会结束，下一句开始用新设置。读取模型列表优先用 OpenChamber 设置里的 `opencodeBinary`，没有就用 PATH 里的 `opencode`；都不可用时退回到 OpenChamber 的收藏和最近模型。

## 构建

```powershell
npm install
npm test
npm run build
```

构建后，`service/main.js` 会出现在这个目录里。安装时选择这个目录。

## 在 OpenChamber 里安装

1. 打开 OpenChamber 的扩展设置，从本机文件夹安装本目录。
2. 批准常驻本地服务、会话控制，以及读取后台回复。
3. 如果 `~\.local\state\vpet-openchamber\bridge.json` 没有出现，暂停再恢复这个扩展，或重启 OpenChamber。

企业模式下，本地文件夹安装需要管理员打开 `allowLocalExtensions`。桌宠和 OpenChamber 服务器必须在同一台机器上。VS Code 不会加载这个扩展。
