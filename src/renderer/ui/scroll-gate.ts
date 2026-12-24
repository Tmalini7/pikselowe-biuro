/** Opens only after every area has been visible down to its end. Once open, it stays open. */
export interface Scrollable {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

const atEnd = (area: Scrollable) =>
  // a hidden element measures 0, which must not count as read
  area.clientHeight > 0 && area.scrollHeight - area.clientHeight - area.scrollTop <= 2;

export function createScrollGate(areas: Scrollable[]) {
  let open = false;
  return { check: (): boolean => (open ||= areas.every(atEnd)) };
}
