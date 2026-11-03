import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDraftCompletion } from '../src/draft-guard.mjs';

const draft = `import sys

def solve():
    n, q = map(int, sys.stdin.readline().split())
    nums = list(map(int, sys.stdin.readline().split()))
    # 在这里完成

if __name__ == '__main__':
    solve()`;

test('draft completion accepts code that only replaces the placeholder', () => {
  const response = `思路：使用前缀和。\n\n\`\`\`python
import sys

def solve():
    n, q = map(int, sys.stdin.readline().split())
    nums = list(map(int, sys.stdin.readline().split()))
    prefix = [0]
    for value in nums:
        prefix.append(prefix[-1] + value)

if __name__ == '__main__':
    solve()
\`\`\``;
  assert.deepEqual(validateDraftCompletion(draft, response), { ok: true });
});

test('draft completion rejects rewritten locked lines', () => {
  const response = `\`\`\`python
import sys

def solve():
    data = list(map(int, sys.stdin.buffer.read().split()))
    n, q = data[:2]

if __name__ == '__main__':
    solve()
\`\`\``;
  const result = validateDraftCompletion(draft, response);
  assert.equal(result.ok, false);
  assert.match(result.reason, /锁定区域/);
});

test('draft completion requires one Python code block when a placeholder exists', () => {
  const result = validateDraftCompletion(draft, '请自行补全。');
  assert.equal(result.ok, false);
  assert.match(result.reason, /代码块/);
});

test('drafts without a recognized placeholder are not mechanically locked', () => {
  assert.deepEqual(validateDraftCompletion('print(1)', '普通解释'), { ok: true, skipped: true });
});
