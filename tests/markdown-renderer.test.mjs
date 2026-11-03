import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdownBlocks } from '../public/markdown-renderer.mjs';

test('parseMarkdownBlocks structures headings, paragraphs, lists, quotes, and code', () => {
  const blocks = parseMarkdownBlocks(`## 结论

先用哈希表。

- 记录字符
- 收缩左边界

> 先想清楚窗口含义。

\`\`\`python
print('ok')
\`\`\``);

  assert.deepEqual(blocks, [
    { type: 'heading', depth: 2, text: '结论' },
    { type: 'paragraph', text: '先用哈希表。' },
    { type: 'list', ordered: false, items: ['记录字符', '收缩左边界'] },
    { type: 'quote', text: '先想清楚窗口含义。' },
    { type: 'code', language: 'python', text: "print('ok')" },
  ]);
});

test('parseMarkdownBlocks keeps an unfinished streaming fence readable', () => {
  assert.deepEqual(parseMarkdownBlocks('```python\nprint(1)'), [
    { type: 'code', language: 'python', text: 'print(1)' },
  ]);
});

test('parseMarkdownBlocks treats raw HTML as text instead of executable markup', () => {
  assert.deepEqual(parseMarkdownBlocks('<script>alert(1)</script>'), [
    { type: 'paragraph', text: '<script>alert(1)</script>' },
  ]);
});
