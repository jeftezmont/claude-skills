-- Tablas del login (creador-de-logins). Tiempos en milisegundos desde epoch.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,              -- siempre en minúsculas
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,             -- pbkdf2$<iter>$<sal>$<hash>
  totp_secret TEXT,                        -- cifrado con APP_KEY (v1.<iv>.<ct>)
  totp_enabled_at INTEGER,
  totp_last_step INTEGER,                  -- último paso de 30 s aceptado (anti-reuso)
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,             -- sha256 del token; el token solo vive en la cookie
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  remember INTEGER NOT NULL DEFAULT 0,
  pending_2fa INTEGER NOT NULL DEFAULT 0,  -- 1 = contraseña correcta, falta el código
  ip TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  email TEXT NOT NULL,
  success INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_attempts_at ON login_attempts(at);

CREATE TABLE IF NOT EXISTS recovery_codes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at INTEGER,
  PRIMARY KEY (user_id, code_hash)
);

-- Recuperar contraseña (requiere correo). Enlaces de 1 hora, un solo uso.
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS password_resets_user ON password_resets(user_id);

-- Passkeys (WebAuthn) y retos de un solo uso (5 min).
CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY,                     -- credential id (base64url)
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,                -- base64url
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,                         -- JSON
  label TEXT,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id);

CREATE TABLE IF NOT EXISTS webauthn_challenges (
  token_hash TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  user_id TEXT,
  kind TEXT NOT NULL,                      -- entrar | registrar
  expires_at INTEGER NOT NULL
);
