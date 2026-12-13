// Write-once document store under STORAGE_DIR. Owner: Rina.
// A file is created only if it does not exist yet ("wx") and is then made read-only.
// Production: S3-compatible object storage with Object Lock in compliance mode.

import fs from "node:fs/promises";
import path from "node:path";

export interface Storage {
  /** Writes `bytes` at `relativePath`. Refuses to overwrite. Returns the stored path with "/" separators. */
  putOnce(relativePath: string, bytes: Uint8Array): Promise<string>;
  /** Reads a file written by putOnce. */
  readStored(relativePath: string): Promise<Buffer>;
}

export class StorageError extends Error {}

export function createStorage(rootDir: string): Storage {
  const root = path.resolve(rootDir);

  /** Resolves inside the root only: no absolute paths, no "..". */
  function inside(relativePath: string): string {
    if (!relativePath || path.isAbsolute(relativePath) || relativePath.split(/[\\/]/).includes("..")) {
      throw new StorageError(`Shteg i pavlefshëm: ${relativePath}`);
    }
    const file = path.resolve(root, relativePath);
    if (!file.startsWith(root + path.sep)) throw new StorageError(`Shteg i pavlefshëm: ${relativePath}`);
    return file;
  }

  return {
    async putOnce(relativePath, bytes) {
      const file = inside(relativePath);
      await fs.mkdir(path.dirname(file), { recursive: true });
      try {
        await fs.writeFile(file, bytes, { flag: "wx", mode: 0o444 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") {
          throw new StorageError(`Skedari ekziston dhe nuk mbishkruhet: ${relativePath}`);
        }
        throw error;
      }
      // mode applies only where the OS honours it; chmod makes it read-only on every platform.
      await fs.chmod(file, 0o444);
      return path.relative(root, file).split(path.sep).join("/");
    },

    async readStored(relativePath) {
      return fs.readFile(inside(relativePath));
    },
  };
}
