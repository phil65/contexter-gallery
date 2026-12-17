/**
 * Per-type default selection for the gallery: keeps up to `perType` entries of each
 * document type (featured first, then best of each near-duplicate group, then variants),
 * so a prolific type never crowds out smaller types in the default curated view.
 */
import type { EntryType, Selection } from "./schema.ts";

export const DEFAULT_PER_TYPE = 12;

export interface Selectable {
  slug: string;
  type: EntryType;
  group?: string;
  featured?: boolean;
  score?: number;
}

const byQuality = (a: Selectable, b: Selectable) =>
  Number(b.featured ?? false) - Number(a.featured ?? false) ||
  (b.score ?? -1) - (a.score ?? -1) ||
  a.slug.localeCompare(b.slug);

function selectOneType(items: Selectable[], count: number): Map<string, Selection> {
  const groups = new Map<string, Selectable[]>();
  for (const item of items) {
    const key = item.group ? `g:${item.group}` : `s:${item.slug}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const featured: Selectable[] = [];
  const bests: Selectable[] = [];
  const variants: { item: Selectable; of: Selectable }[] = [];

  for (const members of groups.values()) {
    members.sort(byQuality);
    const best = members[0]!;
    for (const item of members) {
      if (item.featured) featured.push(item);
      else if (item === best) bests.push(item);
      else variants.push({ item, of: best });
    }
  }

  const reasons = new Map<Selectable, string>([
    ...featured.map((i) => [i, "featured"] as const),
    ...bests.map((i) => {
      const len = groups.get(i.group ? `g:${i.group}` : `s:${i.slug}`)?.length ?? 1;
      return [i, len > 1 ? "best of its group" : "unique"] as const;
    }),
    ...variants.map(({ item, of }) => [item, `variant of ${of.slug}`] as const),
  ]);

  const ordered = [
    ...featured.sort(byQuality),
    ...bests.sort(byQuality),
    ...variants.map((v) => v.item).sort(byQuality),
  ];

  const result = new Map<string, Selection>();
  for (const [index, item] of ordered.entries()) {
    const reason = reasons.get(item)!;
    // Featured and best-of-group are default up to `count`; variants show under "Show all"
    // unless explicitly featured or needed to fill an otherwise small set (still capped).
    const isVariant = reason.startsWith("variant of");
    const isDefault = !isVariant && index < count;
    result.set(item.slug, {
      default: isDefault,
      reason: index < count ? reason : `${reason}; beyond top ${count}`,
    });
  }
  return result;
}

export function selectDefaults(items: Selectable[], perType = DEFAULT_PER_TYPE): Map<string, Selection> {
  const byType = new Map<EntryType, Selectable[]>();
  for (const item of items) {
    byType.set(item.type, [...(byType.get(item.type) ?? []), item]);
  }
  const combined = new Map<string, Selection>();
  for (const bucket of byType.values()) {
    for (const [slug, sel] of selectOneType(bucket, perType)) {
      combined.set(slug, sel);
    }
  }
  return combined;
}
