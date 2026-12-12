// Write-once document store. Files are created with "wx" (never overwritten) and read-only
// permissions. Production: S3-compatible storage with Object Lock in compliance mode.
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config";

export async function putOnce(dir: string, name: string, data: Buffer): Promise<string> {
  const target = path.join(config.storageDir, dir);
  await fs.mkdir(target, { recursive: true });
  const file = path.join(target, name);
  await fs.writeFile(file, data, { flag: "wx", mode: 0o444 });
  return path.relative(config.storageDir, file).split(path.sep).join("/");
}

export async function readStored(relativePath: string): Promise<Buffer> {
  const file = path.resolve(config.storageDir, relativePath);
  if (!file.startsWith(config.storageDir + path.sep)) throw new Error("Shteg i pavlefshëm");
  return fs.readFile(file);
}
