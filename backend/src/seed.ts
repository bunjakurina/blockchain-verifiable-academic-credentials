// Demo staff accounts. Owner: Rinor.
// Runs only when DEMO_MODE=1. Every demo account uses DEMO_PASSWORD from the local .env.
// The password is never logged.

import { hashPassword, verifyPassword, type Role } from "./auth.ts";

export type QueryFn = <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: R[] }>;

export interface DemoStaff {
  email: string;
  fullName: string;
  role: Role;
  facultyCode: string | null;
}

/** Fictional people only. */
export const DEMO_STAFF: readonly DemoStaff[] = [
  { email: "referent@uni-demo.test", fullName: "Arta Referentja", role: "referent", facultyCode: "FIEK" },
  { email: "dekani@uni-demo.test", fullName: "Besnik Dekani", role: "dean", facultyCode: "FIEK" },
  { email: "rektori@uni-demo.test", fullName: "Drita Rektorja", role: "rector", facultyCode: null },
  { email: "admin@uni-demo.test", fullName: "Gent Administratori", role: "admin", facultyCode: null },
];

/**
 * Creates the demo accounts that are missing, and resets the password of existing ones
 * when DEMO_PASSWORD has changed. Returns the emails that were created or updated.
 */
export async function seedDemoStaff(query: QueryFn, demoPassword: string): Promise<string[]> {
  if (!demoPassword) throw new Error("DEMO_PASSWORD is empty. Run `npm run setup`.");
  const changed: string[] = [];
  for (const u of DEMO_STAFF) {
    const { rows } = await query<{ id: number; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE email = $1",
      [u.email],
    );
    if (!rows[0]) {
      await query(
        "INSERT INTO users (email, full_name, role, faculty_code, password_hash) VALUES ($1, $2, $3, $4, $5)",
        [u.email, u.fullName, u.role, u.facultyCode, hashPassword(demoPassword)],
      );
      changed.push(u.email);
    } else if (!verifyPassword(demoPassword, rows[0].password_hash)) {
      await query("UPDATE users SET password_hash = $2 WHERE id = $1", [rows[0].id, hashPassword(demoPassword)]);
      changed.push(u.email);
    }
  }
  return changed;
}
