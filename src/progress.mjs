export function codeTimes(progress) {
  return Object.fromEntries(
    Object.keys(progress?.codes || {}).map((id) => [
      id,
      progress.codeUpdatedAt?.[id] ||
        progress.updatedAt ||
        "1970-01-01T00:00:00.000Z",
    ]),
  );
}
export function mergeProgress(local, remote) {
  if (!local) return remote;
  if (!remote || !Array.isArray(remote.exercises)) return local;
  const localDate = Date.parse(local.updatedAt) || 0;
  const remoteDate = Date.parse(remote.updatedAt) || 0;
  const latest = remoteDate > localDate ? remote : local;
  const items = new Map(
    [...local.exercises, ...remote.exercises]
      .filter((item) => item && typeof item.id === "string")
      .map((item) => [item.id, item]),
  );
  const codes = { ...(local.codes || {}) };
  const codeUpdatedAt = codeTimes(local);
  const remoteTimes = codeTimes(remote);
  for (const [id, value] of Object.entries(remote.codes || {})) {
    if (
      !(id in codes) ||
      Date.parse(remoteTimes[id]) > Date.parse(codeUpdatedAt[id])
    ) {
      codes[id] = value;
      codeUpdatedAt[id] = remoteTimes[id];
    }
  }
  return {
    ...latest,
    exercises: [...items.values()],
    completed: [
      ...new Set([...(local.completed || []), ...(remote.completed || [])]),
    ],
    codes,
    codeUpdatedAt,
  };
}
