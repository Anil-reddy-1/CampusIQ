/**
 * Drop the values that failed validation, so one unreadable cell doesn't discard a whole document.
 * The student fills the gaps in the review, and confirming still requires every field.
 * @returns the remaining data, or null when the problem is more than a few bad values
 */
function salvage(value, { details }) {
  const data = structuredClone(value);
  for (const { path } of details) {
    const isField = path.length === 1 && !Array.isArray(data[path[0]]) && Object.values(data).some(Array.isArray);
    const isCell = path.length === 3;
    if (!isField && !isCell) return null;
    const parent = isCell ? data[path[0]]?.[path[1]] : data;
    if (!parent || typeof parent !== 'object') return null;
    delete parent[path.at(-1)];
  }

  const [listKey, rows] = Object.entries(data).find(([, list]) => Array.isArray(list)) ?? [];
  // A row without a name gives the student nothing to recognise it by.
  const named = (rows ?? []).filter((row) => row.subject_name || row.title);
  return named.length > 0 ? { ...data, [listKey]: named } : null;
}

module.exports = { salvage };
