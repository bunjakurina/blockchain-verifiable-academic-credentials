// Starts the backend (http://127.0.0.1:3000) and the frontend (http://localhost:5173) together.
import { spawn, spawnSync } from "node:child_process";

const services = [
  ["backend ", "npm run backend"],
  ["frontend", "npm run frontend"],
];
let stopping = false;

const children = services.map(([name, command]) => {
  const child = spawn(command, { shell: true, stdio: ["ignore", "pipe", "pipe"] });
  const print = (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) if (line.trim()) console.log(`[${name}] ${line}`);
  };
  child.stdout.on("data", print);
  child.stderr.on("data", print);
  child.on("exit", (code) => {
    if (!stopping) console.log(`[${name}] doli me kodin ${code}`);
    stop();
  });
  return child;
});

function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(0), 300);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
