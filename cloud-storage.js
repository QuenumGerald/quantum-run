const { get, put, BlobPreconditionFailedError } = require('@vercel/blob');

async function readJson(pathname) {
  const result = await get(pathname, { access: 'private', useCache: false });
  if (!result) return { value: null, etag: null };
  if (result.statusCode !== 200 || !result.stream) throw new Error('Lecture du stockage impossible.');
  return { value: JSON.parse(await new Response(result.stream).text()), etag: result.blob.etag };
}

async function writeJson(pathname, value, etag) {
  return put(pathname, JSON.stringify(value), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
    ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
  });
}

async function updateJson(pathname, mutate) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { value, etag } = await readJson(pathname);
    const result = mutate(value || {});
    if (!result.write) return result.value;
    try {
      await writeJson(pathname, result.document, etag);
      return result.value;
    } catch (error) {
      const conflict = error instanceof BlobPreconditionFailedError || (!etag && /already exists/i.test(error.message));
      if (!conflict || attempt === 7) throw error;
    }
  }
  throw new Error('Conflit de sauvegarde. Réessaie.');
}

module.exports = { readJson, writeJson, updateJson };
