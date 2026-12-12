-- Staff accounts. Owner: Rinor.
-- Passwords are stored only as scrypt hashes (see backend/src/auth.ts).
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('referent', 'dean', 'rector', 'admin')),
  faculty_code text,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
