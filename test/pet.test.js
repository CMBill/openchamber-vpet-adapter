import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PET_EXE,
  launchPet,
  petExeInLibrary,
  resolvePetExecutable,
  steamLibraryRoots,
  tasklistShowsPet,
} from "../src/pet.js";
import { requestLaunch, requestRunning } from "../src/launch-client.js";
import { launchNotice, runningNotice } from "../src/launch-notice.js";

const libraryVdf = `
"libraryfolders"
{
	"0"
	{
		"path"		"C:\\\\Program Files (x86)\\\\Steam"
	}
	"1"
	{
		"path"		"D:\\\\SteamLibrary"
	}
}
`;

test("VPET_EXE wins when that file exists", () => {
  const chosen = "E:\\Games\\VPet-Simulator.Windows.exe";
  const exe = resolvePetExecutable({
    env: { VPET_EXE: chosen },
    exists: (file) => file === chosen || file === DEFAULT_PET_EXE,
    readFile: () => libraryVdf,
    vdfCandidates: ["libraries.vdf"],
  });
  assert.equal(exe, chosen);
});

test("a missing VPET_EXE falls through to the Steam library", () => {
  const steamExe = petExeInLibrary("D:\\SteamLibrary");
  const exe = resolvePetExecutable({
    env: { VPET_EXE: "E:\\missing.exe" },
    exists: (file) => file === steamExe || file === DEFAULT_PET_EXE,
    readFile: () => libraryVdf,
    vdfCandidates: ["libraries.vdf"],
  });
  assert.equal(exe, steamExe);
});

test("the Steam library wins over the default install path", () => {
  const steamExe = petExeInLibrary("C:\\Program Files (x86)\\Steam");
  const exe = resolvePetExecutable({
    env: {},
    exists: (file) => file === steamExe || file === DEFAULT_PET_EXE,
    readFile: () => libraryVdf,
    vdfCandidates: ["libraries.vdf"],
  });
  assert.equal(exe, steamExe);
});

test("the default path is used only after Steam libraries miss", () => {
  const exe = resolvePetExecutable({
    env: {},
    exists: (file) => file === DEFAULT_PET_EXE,
    readFile: () => libraryVdf,
    vdfCandidates: ["libraries.vdf"],
  });
  assert.equal(exe, DEFAULT_PET_EXE);
});

test("a missing executable is not an error", () => {
  assert.equal(
    resolvePetExecutable({
      env: {},
      exists: () => false,
      readFile: () => {
        throw new Error("no vdf");
      },
      vdfCandidates: ["missing.vdf"],
    }),
    null,
  );
});

test("an old libraryfolders entry is still a library root", () => {
  const roots = steamLibraryRoots('"1"\t\t"D:\\\\SteamLibrary"\n');
  assert.deepEqual(roots, ["D:\\SteamLibrary"]);
});

test("tasklist output names the pet process", () => {
  assert.equal(tasklistShowsPet('"VPet-Simulator.Windows.exe","1234"'), true);
  assert.equal(tasklistShowsPet("INFO: No tasks are running"), false);
});

test("an already running pet is not started again", async () => {
  let spawned = false;
  const result = await launchPet({
    isRunning: async () => true,
    resolve: () => "pet.exe",
    spawn: () => {
      spawned = true;
    },
  });
  assert.deepEqual(result, { status: "already-running" });
  assert.equal(spawned, false);
});

test("a missing pet does not spawn", async () => {
  let spawned = false;
  const result = await launchPet({
    isRunning: async () => false,
    resolve: () => null,
    spawn: () => {
      spawned = true;
    },
  });
  assert.deepEqual(result, { status: "not-found" });
  assert.equal(spawned, false);
});

test("a found pet is spawned once", async () => {
  const spawned = [];
  const result = await launchPet({
    isRunning: async () => false,
    resolve: () => "pet.exe",
    spawn: (exe) => spawned.push(exe),
  });
  assert.deepEqual(result, { status: "started" });
  assert.deepEqual(spawned, ["pet.exe"]);
});

test("the panel reads the launch status from the service", async () => {
  const notice = await requestLaunch({
    serviceRequest: async () => ({ status: 200, body: JSON.stringify({ status: "already-running" }) }),
  });
  assert.equal(notice.message, "桌宠已经在运行。");
});

test("the panel reads whether the pet is running", async () => {
  const running = await requestRunning({
    serviceRequest: async () => ({ status: 200, body: JSON.stringify({ running: false }) }),
  });
  assert.equal(running.message, "桌宠未在运行。");
  const up = await requestRunning({
    serviceRequest: async () => ({ status: 200, body: JSON.stringify({ running: true }) }),
  });
  assert.equal(up.kind, "success");
});

test("a failed status check stays an error", async () => {
  const notice = await requestRunning({
    serviceRequest: async () => {
      throw new Error("down");
    },
  });
  assert.equal(notice.message, "没能查到桌宠状态。");
  assert.equal(runningNotice("nope").kind, "error");
});

test("launch notices stay specific", () => {
  assert.equal(launchNotice("started").message, "桌宠已启动。");
  assert.equal(launchNotice("already-running").kind, "info");
  assert.match(launchNotice("not-found").message, /VPET_EXE/);
  assert.equal(launchNotice("failed").kind, "error");
});
