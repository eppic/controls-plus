import { FEATURES } from '@/features/catalog';
import { t } from '../i18n';
import { getPath, type Settings } from '../settings/schema';

export interface ModifierConflict {
  /** Feature id of the other feature. */
  with: string;
  /** True if this feature takes precedence (it comes first, like its wheel handler). */
  wins: boolean;
}

const modifiersOf = (s: Settings, id: string): string[] | null => {
  const v = getPath(s, `${id}.wheelModifiers`);
  return Array.isArray(v) ? (v as string[]) : null;
};
const same = (a: string[], b: string[]) => a.length > 0 && a.length === b.length && a.every((m) => b.includes(m));

/**
 * Other enabled features using exactly the same wheel modifiers as `featureId`.
 * Features handle the wheel in catalog order, so the earlier one wins.
 */
export function modifierConflicts(s: Settings, featureId: string): ModifierConflict[] {
  const index = FEATURES.findIndex((f) => f.id === featureId);
  const own = modifiersOf(s, featureId);
  if (index < 0 || !own || getPath(s, FEATURES[index]!.enabledPath) !== true) return [];
  return FEATURES.flatMap((f, i) => {
    const other = i === index ? null : modifiersOf(s, f.id);
    if (!other || getPath(s, f.enabledPath) !== true || !same(own, other)) return [];
    return [{ with: f.id, wins: index < i }];
  });
}

/** Fills every `[data-modifier-conflict="<feature id>"]` notice, hidden when there is no conflict. */
export function renderModifierConflicts(s: Settings, root: ParentNode = document): void {
  const name = (id: string) => t(FEATURES.find((f) => f.id === id)!.labelKey);
  for (const el of root.querySelectorAll<HTMLElement>('[data-modifier-conflict]')) {
    const conflicts = modifierConflicts(s, el.dataset.modifierConflict!);
    el.hidden = conflicts.length === 0;
    if (el.hidden) continue;
    const winners = conflicts.filter((c) => !c.wins);
    const text = winners.length
      ? t('modifiersTakenBy', winners.map((c) => name(c.with)).join(', '))
      : t('modifiersAlsoUsedBy', conflicts.map((c) => name(c.with)).join(', '));
    el.querySelector('.caution-text')!.textContent = text;
  }
}
