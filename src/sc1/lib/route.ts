import { SYLLABUS, type ModuleId } from './syllabus';

/**
 * The module a component is rendering inside, from the page URL (/sc1/<id>/).
 * Lets MDX write <Check id="..."/> without repeating the module on every tag.
 */
export function moduleFromUrl(url: URL): ModuleId {
  const seg = url.pathname.split('/').filter(Boolean);
  const id = seg[0] === 'sc1' ? seg[1] : undefined;
  const m = SYLLABUS.find((e) => e.id === id);
  if (!m) throw new Error(`SC1 component used outside a module page: ${url.pathname}`);
  return m.id;
}
