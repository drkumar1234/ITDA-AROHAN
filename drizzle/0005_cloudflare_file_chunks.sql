CREATE TABLE IF NOT EXISTS cloudflare_file_chunks (
  object_key TEXT NOT NULL,
  part INTEGER NOT NULL,
  media_type TEXT NOT NULL,
  bytes BLOB NOT NULL,
  PRIMARY KEY (object_key, part)
);
