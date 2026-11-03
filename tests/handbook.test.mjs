import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createHandbookStore, parseSections, selectSections } from '../src/handbook.mjs';

const markdown = `# 手册
## 数组与哈希
哈希表 Counter
## 滑动窗口
连续子数组 最长区间 双指针
### 模板
left right`;

test('parseSections keeps heading hierarchy and body', () => {
  const sections = parseSections(markdown);
  assert.equal(sections.length, 3);
  assert.equal(sections[1].title, '滑动窗口');
  assert.match(sections[2].content, /left right/);
});

test('selectSections prioritizes the active topic', () => {
  const result = selectSections(parseSections(markdown), {
    topic: '滑动窗口',
    query: '最长无重复子串',
    limit: 2,
  });
  assert.equal(result[0].title, '滑动窗口');
});

test('real handbook returns the Dijkstra section', async () => {
  const filePath = fileURLToPath(new URL('../../Python3_ACM_AI校招算法专项训练手册.md', import.meta.url));
  const store = createHandbookStore(filePath);
  const result = await store.getRelevant({ topic: 'Dijkstra', query: '最短路径', limit: 4 });
  assert.equal(result.some((section) => section.title.includes('Dijkstra')), true);
});
