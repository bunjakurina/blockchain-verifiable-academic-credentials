-- KADIS schema. Personal data is never stored in clear: each diploma has its own data key
-- (DEK, AES-256-GCM), stored only wrapped by the master key (envelope encryption).

CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('referent', 'dean', 'rector', 'admin')),
  faculty_code text,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Study programmes with their AKA accreditation window (the connector checks it).
CREATE TABLE IF NOT EXISTS programs (
  code text PRIMARY KEY,
  faculty_code text NOT NULL,
  faculty text NOT NULL,
  name text NOT NULL,
  level text NOT NULL,
  eqf_level int NOT NULL,
  required_ects int NOT NULL,
  degree_title text NOT NULL,
  accreditation_decision text NOT NULL,
  accredited_from date NOT NULL,
  accredited_until date NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS diploma_number_seq;

CREATE TABLE IF NOT EXISTS diplomas (
  id uuid PRIMARY KEY,
  sems_ref text NOT NULL UNIQUE,
  diploma_number text NOT NULL UNIQUE,
  program_code text NOT NULL REFERENCES programs (code),
  faculty_code text NOT NULL,
  status text NOT NULL CHECK (status IN ('received', 'submitted', 'dean_approved', 'issuing', 'issued', 'rejected', 'revoked', 'failed')),
  wrapped_dek bytea NOT NULL,
  pii bytea NOT NULL,
  vc bytea,
  vc_digest text UNIQUE,
  receipt jsonb,
  copy_id uuid UNIQUE,
  copy_key bytea,
  pdf_path text,
  pdf_sha256 text,
  rejection_reason text,
  revocation jsonb,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  issued_at timestamptz
);

CREATE INDEX IF NOT EXISTS diplomas_status_idx ON diplomas (status);

-- What the public verification portal serves: ciphertext only. The key is in the QR fragment.
CREATE TABLE IF NOT EXISTS verification_copies (
  id uuid PRIMARY KEY,
  envelope jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Append-only audit trail; every entry carries the hash of the previous one.
CREATE TABLE IF NOT EXISTS audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL,
  actor text NOT NULL,
  action text NOT NULL,
  entity_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  prev_hash text NOT NULL,
  hash text NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS audit_log_entity_idx ON audit_log (entity_id);

CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log lejon vetëm shtim';
END
$$;

DROP TRIGGER IF EXISTS audit_log_no_change ON audit_log;
CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();
