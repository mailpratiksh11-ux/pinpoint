// `npm run dev`: run the backend (API on 4000) and frontend (site on 5173)
// together, with each line labelled. Ctrl+C stops both.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const apps = [
  { name: "backend ", dir: "backend", colour: 35 },
  { name: "frontend", dir: "frontend", colour: 34 },
];

const children = apps.map(({ name, dir, colour }) => {
  // One fixed command string; shell is needed so Windows finds npm.cmd.
  const child = spawn("npm run dev", { cwd: join(root, dir), shell: true, stdio: ["ignore", "pipe", "pipe"] });
  const label = `\x1b[${colour}m${name}\x1b[0m |`;
  const relay = (stream, out) => {
    let rest = "";
    stream.on("data", (chunk) => {
      const lines = (rest + chunk).split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) if (line.trim()) out.write(`${label} ${line}\n`);
    });
  };
  relay(child.stdout, process.stdout);
  relay(child.stderr, process.stderr);
  child.on("exit", (code) => {
    console.log(`${label} stopped${code ? ` with code ${code}` : ""}`);
    stopAll();
  });
  return child;
});

let stopping = false;
function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  setTimeout(() => process.exit(0), 500);
}
process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);
