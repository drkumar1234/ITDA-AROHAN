const partSize = 256 * 1024;
const maxSize = 2 * 1024 * 1024;

export function d1Files(db) {
  return {
    async put(key, value, options) {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
      if (!bytes.length || bytes.length > maxSize) throw new RangeError('Invalid file size');
      const mediaType = options?.httpMetadata?.contentType ?? 'application/octet-stream';
      const queries = [db.prepare('DELETE FROM cloudflare_file_chunks WHERE object_key = ?').bind(key)];
      for (let i = 0; i < bytes.length; i += partSize) {
        queries.push(db.prepare('INSERT INTO cloudflare_file_chunks (object_key, part, media_type, bytes) VALUES (?, ?, ?, ?)')
          .bind(key, i / partSize, mediaType, bytes.slice(i, i + partSize).buffer));
      }
      await db.batch(queries);
    },
    async get(key) {
      const {results} = await db.prepare('SELECT media_type, bytes FROM cloudflare_file_chunks WHERE object_key = ? ORDER BY part').bind(key).all();
      if (!results.length) return null;
      return {
        body: new Blob(results.map(row => Uint8Array.from(row.bytes))),
        httpMetadata: {contentType: results[0].media_type}
      };
    },
    async delete(key) {
      await db.prepare('DELETE FROM cloudflare_file_chunks WHERE object_key = ?').bind(key).run();
    }
  };
}
