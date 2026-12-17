import type { Item } from '../model/types';
import type { TextLink } from '../model/textLinks';
import { labOn } from './labs';

export const linkFrozen = (flag?: boolean) => !!flag && labOn('freezeTextLink');

// Keep the address and range intact while the link behaves like plain text.
export function toggleLinkFreeze(it: Item, target?: TextLink): Partial<Item> {
  if (!target) return it.url ? { urlFrozen: it.urlFrozen ? undefined : true } : {};
  const index = it.links?.findIndex(l => l.s === target.s && l.e === target.e && l.url === target.url);
  if (!it.links || index === undefined || index < 0) return {};
  const links = [...it.links], link = { ...links[index] };
  if (link.frozen) delete link.frozen;
  else link.frozen = true;
  links[index] = link;
  return { links };
}
