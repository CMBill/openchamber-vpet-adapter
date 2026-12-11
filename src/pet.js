import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const PET_IMAGE = "VPet-Simulator.Windows.exe";
export const DEFAULT_PET_EXE = "D:\\SteamLibrary\\steamapps\\common\\VPet\\VPet-Simulator.Windows.exe";

export function unescapeVdf(value) {
  return value.replace(/\\\\/g, "\\");
}

export function steamLibraryRoots(vdfText) {
  const roots = [];
  const seen = new Set();
  const add = (value) => {
    const root = unescapeVdf(value).replace(/[\\/]+$/, "");
    const key = root.toLowerCase();
    if (!root || seen.has(key)) return;
    seen.add(key);
    roots.push(root);
  };
  for (const match of String(vdfText).matchAll(/"path"\s+"([^"]*)"/g)) add(match[1]);
  for (const match of String(vdfText).matchAll(/"\d+"\s+"([A-Za-z]:\\\\[^"]*)"/g)) add(match[1]);
  return roots;
}

export function petExeInLibrary(libraryRoot) {
  return path.join(libraryRoot, "steamapps", "common", "VPet", PET_IMAGE);
}

export function defaultVdfCandidates(env = process.env) {
  const files = [];
  for (const key of ["ProgramFiles(x86)", "ProgramFiles"]) {
    const base = env[key];
    if (typeof base === "string" && base.trim()) {
      files.push(path.join(base, "Steam", "steamapps", "libraryfolders.vdf"));
    }
  }
  return files;
}

export function tasklistShowsPet(stdout) {
  return String(stdout).toLowerCase().includes(PET_IMAGE.toLowerCase());
}

export function resolvePetExecutable({
  env = process.env,
  exists = fs.existsSync,
  readFile = (file) => fs.readFileSync(file, "utf8"),
  vdfCandidates = defaultVdfCandidates(env),
} = {}) {
  const fromEnv = typeof env.VPET_EXE === "string" ? env.VPET_EXE.trim() : "";
  if (fromEnv && exists(fromEnv)) return fromEnv;

  for (const vdf of vdfCandidates) {
    let text = "";
    try {
      text = readFile(vdf);
    } catch {
      continue;
    }
    for (const root of steamLibraryRoots(text)) {
      const exe = petExeInLibrary(root);
      if (exists(exe)) return exe;
    }
  }

  if (exists(DEFAULT_PET_EXE)) return DEFAULT_PET_EXE;
  return null;
}

export function petIsRunning(exec = execFile) {
  return new Promise((resolve) => {
    exec(
      "tasklist",
      ["/FI", `IMAGENAME eq ${PET_IMAGE}`, "/NH", "/FO", "CSV"],
      { windowsHide: true },
      (error, stdout) => {
        resolve(!error && tasklistShowsPet(stdout));
      },
    );
  });
}

export function spawnPet(exe, spawnImpl = spawn) {
  const child = spawnImpl(exe, [], { detached: true, stdio: "ignore" });
  child.unref?.();
  return child;
}

export async function launchPet({
  isRunning = () => petIsRunning(),
  resolve = () => resolvePetExecutable(),
  spawn: start = (exe) => spawnPet(exe),
} = {}) {
  if (await isRunning()) return { status: "already-running" };
  const exe = resolve();
  if (!exe) return { status: "not-found" };
  start(exe);
  return { status: "started" };
}
