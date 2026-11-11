// Prisma's `contains` becomes an SQL ILIKE pattern, where % and _ are wildcards.
// Escape them (and the escape character itself) so a search for "%" matches a literal "%".
export function escapeLikePattern(value) {
  return String(value).replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function buildProductSearchWhere(rawSearch) {
  const search = String(rawSearch ?? '').trim();
  if (!search) return { active: true };
  const pattern = escapeLikePattern(search);
  return {
    active: true,
    OR: [
      { name: { contains: pattern, mode: 'insensitive' } },
      { description: { contains: pattern, mode: 'insensitive' } }
    ]
  };
}
