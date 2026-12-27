type Child = Node | string | null | false | undefined;
type Props = Record<string, unknown>;

function assign(element: Element, props: Props): void {
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2), value as EventListener);
    } else if (key === 'class') {
      element.setAttribute('class', String(value));
    } else if (key in element && !key.includes('-') && key !== 'list' && !(element instanceof SVGElement)) {
      (element as unknown as Props)[key] = value;
    } else {
      element.setAttribute(key, value === true ? '' : String(value));
    }
  }
}

/**
 * Creates an element. There is no HTML-string variant on purpose: YouTube enforces
 * Trusted Types, and creator names are untrusted text.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Props = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  assign(element, props);
  element.append(...children.filter((child): child is Node | string => !!child));
  return element;
}

function svg(viewBox: string, className: string, ...paths: Props[]): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const root = document.createElementNS(ns, 'svg');
  assign(root, { viewBox, class: className, 'aria-hidden': 'true', focusable: 'false' });
  for (const { tag = 'path', ...props } of paths) {
    const node = document.createElementNS(ns, String(tag));
    assign(node, props);
    root.append(node);
  }
  return root;
}

/** Same drawing as assets/icon.svg. */
export const logo = (): SVGSVGElement => svg('0 0 128 128', 'us-logo',
  { tag: 'rect', width: 128, height: 128, rx: 30, class: 'us-logo-bg' },
  { d: 'M34 66 64 36l30 30', class: 'us-logo-line' },
  { d: 'M34 94 64 64l30 30', class: 'us-logo-line us-logo-soft' });

const ICONS = {
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4',
  trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5',
  minus: 'M6 12h12',
  plus: 'M6 12h12M12 6v12',
  close: 'M6 6l12 12M18 6 6 18',
  list: 'M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01',
  video: 'M4 6h16v12H4zM10.5 9.5v5l4-2.5z',
  reload: 'M19 12a7 7 0 1 1-2-4.9M19 4v4h-4',
};

export const icon = (name: keyof typeof ICONS): SVGSVGElement =>
  svg('0 0 24 24', 'us-icon', { d: ICONS[name] });
