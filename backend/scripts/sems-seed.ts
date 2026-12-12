// Plays the part of SEMS: posts the seven demo graduations (A001 to A007) to the backend.
// Usage, with the backend running:  npm -w @academic/backend exec tsx scripts/sems-seed.ts
// A006 (expired accreditation) and A007 (too few ECTS) are expected to be rejected.

import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { DEMO_GRADUATIONS } from "../src/demoData.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
dotenv.config({ path: path.join(root, ".env") });

const base = process.env.SEMS_TARGET_URL ?? `http://127.0.0.1:${process.env.PORT || 3000}`;
const apiKey = process.env.SEMS_API_KEY ?? "";
if (!apiKey) {
  console.error("SEMS_API_KEY is empty. Run `npm run setup`.");
  process.exit(1);
}

let accepted = 0;
let existing = 0;
let rejected = 0;
let failed = 0;

console.log(`SEMS -> ${base}/api/sems/graduations`);
for (const g of DEMO_GRADUATIONS) {
  const who = `${g.student.studentId} ${g.student.givenName} ${g.student.familyName}`.padEnd(28);
  try {
    const res = await fetch(`${base}/api/sems/graduations`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify(g),
    });
    const body = (await res.json().catch(() => ({}))) as { diplomaNumber?: string; errors?: string[]; error?: string };
    if (res.status === 201) {
      accepted++;
      console.log(`  [pranuar]  ${who} ${body.diplomaNumber}`);
    } else if (res.status === 200) {
      existing++;
      console.log(`  [ekziston] ${who} ${body.diplomaNumber}`);
    } else if (res.status === 422) {
      rejected++;
      console.log(`  [refuzuar] ${who} ${body.errors?.join("; ")}`);
    } else {
      failed++;
      console.log(`  [gabim ${res.status}] ${who} ${body.error ?? ""}`);
    }
  } catch (error) {
    failed++;
    console.log(`  [gabim] ${who} ${(error as Error).message}`);
  }
}

console.log(`\nPranuar: ${accepted + existing} (të reja ${accepted}, ekzistuese ${existing}). Refuzuar: ${rejected}.${failed ? ` Gabime: ${failed}.` : ""}`);
if (failed) process.exitCode = 1;
