-- Study programmes, diploma cases and verification copies. Owner: Rina.
-- Personal data is never stored in clear: each diploma has its own data key (DEK),
-- stored only wrapped by the master key, and pii/vc/copy_key are AES-256-GCM ciphertext.
-- Runs on every start, so every statement is idempotent.

-- Study programmes with their accreditation window. The SEMS connector checks that the
-- completion date falls inside it and that the student has the required ECTS.
CREATE TABLE IF NOT EXISTS programs (
  code text PRIMARY KEY,
  faculty_code text NOT NULL,
  faculty text NOT NULL,
  name text NOT NULL,
  level text NOT NULL CHECK (level IN ('Bachelor', 'Master', 'Doktoraturë')),
  eqf_level int NOT NULL CHECK (eqf_level BETWEEN 1 AND 8),
  required_ects int NOT NULL CHECK (required_ects > 0),
  degree_title text NOT NULL,
  accreditation_agency text NOT NULL,
  accreditation_decision text NOT NULL,
  accredited_from date NOT NULL,
  accredited_until date NOT NULL,
  CHECK (accredited_from <= accredited_until)
);

CREATE SEQUENCE IF NOT EXISTS diploma_number_seq;

-- One row per diploma case. Status values and transitions: docs/state-machine.md.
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
  credential_id bigint UNIQUE,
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

-- Separation of duties: who did each step of the case. Nobody approves two steps of one case.
ALTER TABLE diplomas ADD COLUMN IF NOT EXISTS submitted_by int;
ALTER TABLE diplomas ADD COLUMN IF NOT EXISTS dean_approved_by int;
ALTER TABLE diplomas ADD COLUMN IF NOT EXISTS rector_approved_by int;
