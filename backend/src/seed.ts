import { hashPassword, verifyPassword } from "./auth";
import { config } from "./config";
import { pool } from "./db";
import { DEMO_USERS, PROGRAMS } from "./demoData";

/** Programme register and demo staff accounts (password: KADIS_DEMO_PASSWORD from .env). */
export async function seed(): Promise<void> {
  for (const p of PROGRAMS) {
    await pool.query(
      `INSERT INTO programs (code, faculty_code, faculty, name, level, eqf_level, required_ects, degree_title,
                             accreditation_decision, accredited_from, accredited_until)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (code) DO UPDATE SET faculty = EXCLUDED.faculty, name = EXCLUDED.name, level = EXCLUDED.level,
         eqf_level = EXCLUDED.eqf_level, required_ects = EXCLUDED.required_ects, degree_title = EXCLUDED.degree_title,
         accreditation_decision = EXCLUDED.accreditation_decision, accredited_from = EXCLUDED.accredited_from,
         accredited_until = EXCLUDED.accredited_until`,
      [p.code, p.facultyCode, p.faculty, p.name, p.level, p.eqfLevel, p.requiredEcts, p.degreeTitle, p.decision, p.from, p.until],
    );
  }
  for (const u of DEMO_USERS) {
    const { rows } = await pool.query<{ id: number; password_hash: string }>("SELECT id, password_hash FROM users WHERE email = $1", [u.email]);
    if (!rows[0]) {
      await pool.query("INSERT INTO users (email, full_name, role, faculty_code, password_hash) VALUES ($1, $2, $3, $4, $5)", [
        u.email,
        u.fullName,
        u.role,
        u.facultyCode,
        hashPassword(config.demoPassword),
      ]);
    } else if (!verifyPassword(config.demoPassword, rows[0].password_hash)) {
      await pool.query("UPDATE users SET password_hash = $2 WHERE id = $1", [rows[0].id, hashPassword(config.demoPassword)]);
    }
  }
}
