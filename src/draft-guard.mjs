const PLACEHOLDER = /^\s*(?:#\s*(?:在这里完成|TODO\b.*|在此完成.*|补全.*)|pass\s*(?:#.*)?|\.\.\.)\s*$/i;

function normalize(value) {
  return String(value || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
}

function extractPythonBlock(response) {
  const blocks = [...String(response || '').matchAll(/```\s*(?:python|py)\s*\n([\s\S]*?)```/gi)];
  if (blocks.length !== 1) return null;
  return normalize(blocks[0][1]);
}

export function validateDraftCompletion(draft, response) {
  const draftLines = normalize(draft).split('\n');
  const markerIndex = draftLines.findIndex((line) => PLACEHOLDER.test(line));
  if (markerIndex < 0) return { ok: true, skipped: true };

  const completed = extractPythonBlock(response);
  if (completed === null) return { ok: false, reason: '回答必须包含且只包含一个 Python 代码块' };
  const completedLines = completed.split('\n');
  const prefix = draftLines.slice(0, markerIndex);
  const suffix = draftLines.slice(markerIndex + 1);
  const prefixMatches = prefix.every((line, index) => completedLines[index] === line);
  const suffixOffset = completedLines.length - suffix.length;
  const suffixMatches = suffixOffset >= prefix.length
    && suffix.every((line, index) => completedLines[suffixOffset + index] === line);

  if (!prefixMatches || !suffixMatches) {
    return { ok: false, reason: '回答修改了 TODO 之外的草稿锁定区域' };
  }
  return { ok: true };
}
