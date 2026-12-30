import type { Item, Link } from '../model/types';
import { uid } from '../model/types';
import { copyId } from '../model/components';
import { copyGroups } from '../labs/groups';

/**
 * Copies of items, and of the links among them, with fresh ids, `offset` along both axes: they keep
 * their order and go on top of `maxZ` (frames keep theirs, staying under what they hold). Copied mind
 * map nodes hang from the copies of their parents (or still from the originals), copied frames hold
 * the copies of what they held. A copied instance keeps what was changed in it: its copies are made
 * under its new id, as its sync would make them; copies taken without their instance become items
 * of their own. `whole`: what's copied goes on its own (to another board, see Editor.placeMyObject), so
 * instances among them are of the copies of their components there, when those are copied too.
 */
export function copiesOf(src: Item[], srcLinks: Link[], offset: number, maxZ: number, whole = false): { items: Item[]; links: Link[]; map: Map<string, string> } {
  const map = new Map<string, string>();
  let z = maxZ;
  for (const it of src) if (!it.host) map.set(it.id, uid());
  const mapped = (id: string | undefined) => (whole && id && map.has(id) ? map.get(id)! : id);
  // Whole-board copies remap live component IDs, never private layout keys.
  const privateHosts = new Set(src.filter(i => i.objectLayout).map(i => i.id));
  const sourceId = (it: Item) => it.host && privateHosts.has(it.host) ? it.from : mapped(it.from);
  const hosted = (it: Item) => !!it.host && map.has(it.host) && !!it.from;
  for (const it of src) if (it.host) map.set(it.id, hosted(it) ? copyId(map.get(it.host)!, sourceId(it)!) : uid());
  // Copies of a group in a group of their own.
  const groups = copyGroups(src);
  const items = [...src].sort((a, b) => a.z - b.z).map((it) => {
    const id = map.get(it.id)!, hold = it.host ? (hosted(it) ? { host: map.get(it.host) } : { from: undefined, host: undefined, ovr: undefined }) : {};
    // A copy starts with no reactions of its own.
    // (An opened task's copy, closed, stays where it's put.)
    return { ...it, ...hold, ...(whole && hosted(it) && { from: sourceId(it) }), id, x: it.x + offset, y: it.y + offset, z: it.type === 'frame' ? it.z : ++z, rx: undefined, ...(it.oz !== undefined && { oz: undefined }), ...(it.inst && { born: Date.now() }) };
  }).map((it) => {
    if (it.parent && map.has(it.parent)) it.parent = map.get(it.parent);
    if (!whole) delete it.csvCreatedAt;
    if (it.type === 'ink' && it.sharp) delete it.born;
    if (whole) it.inst = mapped(it.inst);
    if (it.members) it.members = it.members.map((m) => map.get(m)).filter((m): m is string => !!m);
    if (it.gp) {
      const path = it.gp;
      it.gp = groups(path);
      if (it.groupResize) {
        const choices = it.groupResize;
        it.groupResize = Object.fromEntries((it.gp ?? []).flatMap((g, i) =>
          typeof choices[path[i]] === 'boolean' ? [[g, choices[path[i]]]] : []));
      }
    }
    if (it.sequence) {
      const paper = map.get(it.sequence.paper);
      if (paper) it.sequence = { ...it.sequence, paper };
      else delete it.sequence;
    }
    if (it.groupPins) {
      const pins = Object.entries(it.groupPins).flatMap(([id, rule]) => {
        const next = groups([id])?.[0];
        return next ? [[next, rule]] : [];
      });
      it.groupPins = pins.length ? Object.fromEntries(pins) : undefined;
    }
    // (A header tied to what's copied with it, tied to its copy; without it, its own.)
    if (it.tie) it.tie = map.get(it.tie);
    if (it.feedbackCard) it.feedbackCard = map.get(it.feedbackCard);
    if (it.calendarOwner) it.calendarOwner = map.get(it.calendarOwner);
    if (it.chart?.source) {
      const source = map.get(it.chart.source);
      it.chart = { ...it.chart };
      if (source) it.chart.source = source;
      else if (whole) delete it.chart.source;
    }
    // (A table put in a document's text, «Таблица в документе», in its copy's; its place there, its own copy's.)
    if (it.inDoc) it.inDoc = map.get(it.inDoc);
    if (it.type === 'page' && it.rs?.some((r) => r.o)) {
      it.rs = it.rs.map((r) => {
        if (!r.o) return r;
        const { o, ...rest } = r;
        return map.has(o) ? { ...rest, o: map.get(o) } : rest;
      }).filter((r) => Object.keys(r).length > 2);
    }
    return it;
  });
  // A link copied with its instance is named as the instance's sync names it.
  const insts = src.filter((i) => i.inst);
  const linkId = (l: Link) => {
    const inst = insts.find((i) => l.id.startsWith(`${i.id}~`));
    return inst ? `${map.get(inst.id)}~${l.id.slice(inst.id.length + 1)}` : uid();
  };
  const links = srcLinks.filter((l) => !l.mind || map.has(l.mind)).map((l) => ({
    ...l, inserts: l.inserts?.filter(a => map.has(a.id)).map(a => ({ ...a, id: map.get(a.id)! })), id: linkId(l), from: map.get(l.from)!, to: map.get(l.to)!,
    ...(!l.mind && { born: undefined }),
    ...(l.mind && { mind: map.get(l.mind) }),
    ...(l.via && { via: l.via.map((p) => ({ x: p.x + offset, y: p.y + offset })) }),
  }));
  for (const it of items) if (it.joint && !links.some(l => l.inserts?.some(a => a.id === it.id) || l.from === it.id || l.to === it.id)) {
    delete it.joint;
    delete it.lineLabel;
    delete it.aboveLine;
  }
  return { items, links, map };
}
