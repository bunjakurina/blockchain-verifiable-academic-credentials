// Plays the part of SEMS: sends the demo graduations to the KADIS connector over HTTP.
// Usage: npm run sems:seed   (the backend must be running)
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { DEMO_GRADUATIONS, randomGraduation } from "../src/demoData";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
dotenv.config({ path: path.join(root, ".env") });
const base = process.env.KADIS_API_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;
const apiKey = process.env.KADIS_SEMS_API_KEY ?? "";

const batch = process.argv.includes("--random") ? [randomGraduation()] : DEMO_GRADUATIONS;
console.log(`SEMS -> KADIS (${base}/api/sems/graduations)`);
for (const g of batch) {
  const res = await fetch(`${base}/api/sems/graduations`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": apiKey },
    body: JSON.stringify(g),
  });
  const body = (await res.json()) as { status?: string; diplomaNumber?: string; errors?: string[]; error?: string };
  const who = `${g.semsRef}  ${g.student.givenName} ${g.student.familyName}`.padEnd(44);
  if (res.status === 201) console.log(`  [pranuar]   ${who} -> ${body.diplomaNumber}`);
  else if (res.status === 200) console.log(`  [ekziston]  ${who} -> ${body.diplomaNumber}`);
  else if (res.status === 422) console.log(`  [refuzuar]  ${who} -> ${body.errors?.join("; ")}`);
  else console.log(`  [gabim ${res.status}] ${who} -> ${body.error ?? ""}`);
}
