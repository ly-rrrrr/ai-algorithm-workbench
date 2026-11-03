export const SUBMISSION_PAGE_SIZE = 21;

export function pageInfo(records, requestedPage, pageSize = SUBMISSION_PAGE_SIZE) {
  const total = records.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, requestedPage), pageCount);
  const start = (page - 1) * pageSize;
  return { page, pageCount, total, start, end: start + pageSize };
}

export function pageRecords(records, requestedPage, pageSize = SUBMISSION_PAGE_SIZE) {
  const info = pageInfo(records, requestedPage, pageSize);
  return { ...info, records: records.slice(info.start, info.end) };
}

export function toggleSelected(selected, id) {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function togglePageSelection(selected, records) {
  const next = new Set(selected);
  const allSelected = records.length > 0 && records.every(({ id }) => next.has(id));
  records.forEach(({ id }) => {
    if (allSelected) next.delete(id);
    else next.add(id);
  });
  return next;
}

export function pruneSelection(selected, records) {
  const available = new Set(records.map(({ id }) => id));
  return new Set([...selected].filter((id) => available.has(id)));
}

export function classifySwipe({ dx, dy }, threshold = 48) {
  if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? 'open' : 'close';
}
