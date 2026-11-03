export const TOPIC_ORDER = [
  '数组与哈希',
  '滑动窗口',
  '前缀和 / 差分',
  '贪心',
  '二分答案',
  'BFS / DFS',
  'Dijkstra',
  '动态规划',
];

function frames(kind, items, captions, variables = {}) {
  return captions.map((caption, index) => ({
    id: `frame-${index + 1}`,
    codeLines: [index + 1],
    codeAnchor: index === 0 ? 'def solve():' : '',
    caption,
    variables: variables[index] || { step: index + 1 },
    visual: {
      kind,
      items,
      activeRange: [0, Math.min(index, Math.max(0, items.length - 1))],
      highlights: items.length ? [Math.min(index, items.length - 1)] : [],
    },
  }));
}

function pack(config) {
  return {
    source: 'builtin',
    difficulty: '中等',
    ...config,
  };
}

const packs = [
  pack({
    id: 'array-hash-duplicate',
    topicId: 'array-hash',
    topicName: '数组与哈希',
    knowledgeCard: {
      signals: ['快速判断元素是否出现过', '统计频次或建立值到位置的映射'],
      template: '遍历元素；查询哈希表；更新哈希表',
      pitfalls: ['先更新再查询导致把自己算作重复', '忽略空数组'],
    },
    problem: {
      title: '数组中是否存在重复元素',
      description: '给定 n 个整数，判断是否存在两个下标不同但数值相同的元素。',
      inputFormat: '第一行整数 n，第二行 n 个整数。',
      outputFormat: '存在重复输出 YES，否则输出 NO。',
      constraints: ['1 ≤ n ≤ 200000', '|aᵢ| ≤ 10⁹'],
    },
    publicCases: [
      { id: 'sample-1', input: '5\n1 2 3 2 5\n', expected: 'YES\n' },
      { id: 'sample-2', input: '4\n1 2 3 4\n', expected: 'NO\n' },
    ],
    judgeCases: [
      { id: 'judge-1', input: '1\n7\n', expected: 'NO\n' },
      { id: 'judge-2', input: '2\n0 0\n', expected: 'YES\n' },
      { id: 'judge-3', input: '5\n-1 -2 -3 -4 -1\n', expected: 'YES\n' },
      { id: 'judge-4', input: '6\n9 8 7 6 5 4\n', expected: 'NO\n' },
      { id: 'judge-5', input: '3\n1 -1 1\n', expected: 'YES\n' },
      { id: 'judge-6', input: '5\n5 4 3 2 1\n', expected: 'NO\n' },
    ],
    starterCode: `import sys\n\ndef solve():\n    n = int(sys.stdin.readline())\n    nums = list(map(int, sys.stdin.readline().split()))\n    # 在这里完成\n\nif __name__ == '__main__':\n    solve()\n`,
    referenceSolution: `n=int(input()); a=list(map(int,input().split())); print('YES' if len(set(a))<n else 'NO')`,
    lessonCode: `def solve():\n    seen = set()\n    for x in nums:\n        if x in seen:\n            return 'YES'\n        seen.add(x)\n    return 'NO'`,
    lessonFrames: frames('array', ['1', '2', '3', '2', '5'], [
      '创建空集合 seen，准备记录已经遇到的数字。',
      '依次检查元素；未出现时加入 seen。',
      '再次遇到 2，立即确定存在重复。',
    ], { 0: { seen: '∅' }, 1: { seen: '{1, 2}' }, 2: { duplicate: 2 } }),
  }),
  pack({
    id: 'sliding-window-longest-unique',
    topicId: 'sliding-window',
    topicName: '滑动窗口',
    knowledgeCard: {
      signals: ['连续子串或子数组', '窗口需要持续满足某个约束'],
      template: '右端扩展；冲突时移动左端；更新最优答案',
      pitfalls: ['左边界向回移动', '忘记更新字符最近位置'],
    },
    problem: {
      title: '无重复字符的最长子串',
      description: '给定字符串 s，求其中不含重复字符的最长连续子串长度。',
      inputFormat: '一行仅含可见 ASCII 字符的字符串 s。',
      outputFormat: '输出最长长度。',
      constraints: ['1 ≤ |s| ≤ 100000'],
    },
    publicCases: [
      { id: 'sample-1', input: 'abcabcbb\n', expected: '3\n' },
      { id: 'sample-2', input: 'bbbbb\n', expected: '1\n' },
    ],
    judgeCases: [
      { id: 'judge-1', input: 'a\n', expected: '1\n' },
      { id: 'judge-2', input: 'abba\n', expected: '2\n' },
      { id: 'judge-3', input: 'pwwkew\n', expected: '3\n' },
      { id: 'judge-4', input: 'abcdef\n', expected: '6\n' },
      { id: 'judge-5', input: 'dvdf\n', expected: '3\n' },
      { id: 'judge-6', input: 'tmmzuxt\n', expected: '5\n' },
    ],
    starterCode: `import sys\n\ndef solve():\n    s = sys.stdin.readline().strip()\n    left = 0\n    last = {}\n    ans = 0\n    # 在这里完成\n\nif __name__ == '__main__':\n    solve()\n`,
    referenceSolution: `s=input().strip(); left=ans=0; last={}\nfor r,ch in enumerate(s):\n left=max(left,last.get(ch,-1)+1); last[ch]=r; ans=max(ans,r-left+1)\nprint(ans)`,
    lessonCode: `def solve():\n    left = 0\n    for right, ch in enumerate(s):\n        left = max(left, last.get(ch, -1) + 1)\n        last[ch] = right\n        ans = max(ans, right - left + 1)`,
    lessonFrames: frames('sliding-window', ['a', 'b', 'b', 'a'], [
      '窗口从第一个字符开始向右扩展。',
      '字符没有重复，窗口长度增长为 2。',
      '再次遇到 b，left 跳过旧 b，窗口重新合法。',
    ], { 0: { left: 0, right: 0, ans: 1 }, 1: { left: 0, right: 1, ans: 2 }, 2: { left: 2, right: 2, ans: 2 } }),
  }),
  pack({
    id: 'prefix-range-sum',
    topicId: 'prefix-sum',
    topicName: '前缀和 / 差分',
    knowledgeCard: {
      signals: ['同一数组上反复询问区间和', '大量区间修改或区间查询'],
      template: '预处理 prefix[i]；查询使用 prefix[r] - prefix[l-1]',
      pitfalls: ['下标偏移', '忘记 prefix[0] = 0'],
    },
    problem: {
      title: '静态区间和查询',
      description: '给定整数数组和若干个闭区间查询，输出每个区间的元素和。',
      inputFormat: '第一行 n q，第二行 n 个整数，随后 q 行为 1-based 的 l r。',
      outputFormat: '每个查询输出一行区间和。',
      constraints: ['1 ≤ n,q ≤ 200000', '|aᵢ| ≤ 10⁹'],
    },
    publicCases: [
      { id: 'sample-1', input: '5 3\n1 2 3 4 5\n1 3\n2 5\n4 4\n', expected: '6\n14\n4\n' },
      { id: 'sample-2', input: '3 2\n-1 0 2\n1 3\n2 2\n', expected: '1\n0\n' },
    ],
    judgeCases: [
      { id: 'judge-1', input: '1 1\n7\n1 1\n', expected: '7\n' },
      { id: 'judge-2', input: '4 1\n1 1 1 1\n1 4\n', expected: '4\n' },
      { id: 'judge-3', input: '4 2\n5 -2 8 -1\n2 3\n3 4\n', expected: '6\n7\n' },
      { id: 'judge-4', input: '2 2\n1000000000 1000000000\n1 2\n2 2\n', expected: '2000000000\n1000000000\n' },
      { id: 'judge-5', input: '3 1\n0 0 0\n2 3\n', expected: '0\n' },
      { id: 'judge-6', input: '5 2\n1 -1 2 -2 3\n1 4\n3 5\n', expected: '0\n3\n' },
    ],
    starterCode: `import sys\n\ndef solve():\n    n, q = map(int, sys.stdin.readline().split())\n    nums = list(map(int, sys.stdin.readline().split()))\n    # 在这里完成\n\nif __name__ == '__main__':\n    solve()\n`,
    referenceSolution: `import sys\nit=iter(map(int,sys.stdin.buffer.read().split())); n=next(it); q=next(it); p=[0]\nfor _ in range(n): p.append(p[-1]+next(it))\nout=[]\nfor _ in range(q):\n l=next(it); r=next(it); out.append(str(p[r]-p[l-1]))\nprint('\\n'.join(out))`,
    lessonCode: `prefix = [0]\nfor x in nums:\n    prefix.append(prefix[-1] + x)\nfor left, right in queries:\n    print(prefix[right] - prefix[left - 1])`,
    lessonFrames: frames('array', ['1', '2', '3', '4', '5'], [
      '在原数组前放置一个值为 0 的前缀起点。',
      '逐项累加，得到每个位置之前的总和。',
      '区间和由两个前缀值相减得到。',
    ]),
  }),
  pack({
    id: 'greedy-intervals',
    topicId: 'greedy',
    topicName: '贪心',
    knowledgeCard: {
      signals: ['需要局部选择构造全局最优', '区间选择或资源安排'],
      template: '按关键属性排序；选择当前最优且合法的候选',
      pitfalls: ['排序关键字选错', '相邻区间边界判断错误'],
    },
    problem: {
      title: '最多不重叠区间',
      description: '给定若干半开区间 [l,r)，选择最多数量的互不重叠区间。',
      inputFormat: '第一行 n，随后 n 行每行 l r。',
      outputFormat: '输出最多可选择的区间数量。',
      constraints: ['1 ≤ n ≤ 200000', '0 ≤ l < r ≤ 10⁹'],
    },
    publicCases: [
      { id: 'sample-1', input: '4\n1 3\n2 4\n3 5\n5 6\n', expected: '3\n' },
      { id: 'sample-2', input: '3\n1 10\n2 3\n3 4\n', expected: '2\n' },
    ],
    judgeCases: [
      { id: 'judge-1', input: '1\n0 1\n', expected: '1\n' },
      { id: 'judge-2', input: '3\n1 2\n2 3\n3 4\n', expected: '3\n' },
      { id: 'judge-3', input: '3\n1 5\n2 6\n3 7\n', expected: '1\n' },
      { id: 'judge-4', input: '5\n8 9\n1 2\n4 8\n2 4\n3 5\n', expected: '4\n' },
      { id: 'judge-5', input: '2\n0 10\n10 20\n', expected: '2\n' },
      { id: 'judge-6', input: '4\n0 100\n1 2\n2 3\n3 4\n', expected: '3\n' },
    ],
    starterCode: `import sys\n\ndef solve():\n    n = int(sys.stdin.readline())\n    intervals = [tuple(map(int, sys.stdin.readline().split())) for _ in range(n)]\n    # 在这里完成\n\nif __name__ == '__main__':\n    solve()\n`,
    referenceSolution: `n=int(input()); a=[tuple(map(int,input().split())) for _ in range(n)]; end=-1; ans=0\nfor l,r in sorted(a,key=lambda x:x[1]):\n if l>=end: ans+=1; end=r\nprint(ans)`,
    lessonCode: `intervals.sort(key=lambda item: item[1])\nend = -1\nfor left, right in intervals:\n    if left >= end:\n        answer += 1\n        end = right`,
    lessonFrames: frames('array', ['[1,3)', '[2,4)', '[3,5)', '[5,6)'], [
      '先按结束时间从小到大排序。',
      '选择最早结束且与已有选择不冲突的区间。',
      '继续扫描，最终获得最多的可选区间。',
    ]),
  }),
  pack({
    id: 'binary-min-capacity',
    topicId: 'binary-answer',
    topicName: '二分答案',
    knowledgeCard: {
      signals: ['求最小可行值或最大可行值', '答案具有单调可行性'],
      template: '确定答案范围；编写 check；二分缩小边界',
      pitfalls: ['边界不包含真实答案', 'check 单调方向写反'],
    },
    problem: {
      title: 'D 天内运送包裹的最低能力',
      description: '包裹按顺序装船，每天总重量不超过容量，求 D 天内运完的最小容量。',
      inputFormat: '第一行 n D，第二行 n 个正整数重量。',
      outputFormat: '输出最小可行容量。',
      constraints: ['1 ≤ D ≤ n ≤ 100000', '1 ≤ weightᵢ ≤ 10⁹'],
    },
    publicCases: [
      { id: 'sample-1', input: '5 3\n1 2 3 4 5\n', expected: '6\n' },
      { id: 'sample-2', input: '3 1\n3 2 2\n', expected: '7\n' },
    ],
    judgeCases: [
      { id: 'judge-1', input: '1 1\n9\n', expected: '9\n' },
      { id: 'judge-2', input: '4 4\n7 2 5 3\n', expected: '7\n' },
      { id: 'judge-3', input: '6 3\n3 2 2 4 1 4\n', expected: '6\n' },
      { id: 'judge-4', input: '4 2\n5 5 5 5\n', expected: '10\n' },
      { id: 'judge-5', input: '3 2\n1 2 3\n', expected: '3\n' },
      { id: 'judge-6', input: '5 2\n1 2 3 1 1\n', expected: '5\n' },
    ],
    starterCode: `import sys\n\ndef solve():\n    n, days = map(int, sys.stdin.readline().split())\n    weights = list(map(int, sys.stdin.readline().split()))\n    # 在这里完成\n\nif __name__ == '__main__':\n    solve()\n`,
    referenceSolution: `n,d=map(int,input().split()); a=list(map(int,input().split())); lo,hi=max(a),sum(a)\nwhile lo<hi:\n m=(lo+hi)//2; used=1; cur=0\n for x in a:\n  if cur+x>m: used+=1; cur=0\n  cur+=x\n if used<=d: hi=m\n else: lo=m+1\nprint(lo)`,
    lessonCode: `left, right = max(weights), sum(weights)\nwhile left < right:\n    mid = (left + right) // 2\n    if can_ship(mid):\n        right = mid\n    else:\n        left = mid + 1`,
    lessonFrames: frames('array', ['1', '2', '3', '4', '5'], [
      '答案下界是最重包裹，上界是全部重量之和。',
      '检查中点容量能否在 D 天内完成运输。',
      '根据可行性保留包含最小答案的一半区间。',
    ]),
  }),
  pack({
    id: 'bfs-grid-shortest',
    topicId: 'bfs-dfs',
    topicName: 'BFS / DFS',
    knowledgeCard: {
      signals: ['图或网格上的遍历', '无权图最短步数'],
      template: '队列保存边界层；访问即标记；按层扩展邻居',
      pitfalls: ['出队才标记导致重复入队', '行列边界写反'],
    },
    problem: {
      title: '网格最短路径',
      description: '在 0 可走、1 障碍的网格中，从左上角走到右下角，求最少移动次数，不可达输出 -1。',
      inputFormat: '第一行 n m，随后 n 行长度为 m 的 01 字符串。',
      outputFormat: '输出最少移动次数或 -1。',
      constraints: ['1 ≤ n,m ≤ 500'],
    },
    publicCases: [
      { id: 'sample-1', input: '3 3\n000\n110\n000\n', expected: '4\n' },
      { id: 'sample-2', input: '2 2\n01\n10\n', expected: '-1\n' },
    ],
    judgeCases: [
      { id: 'judge-1', input: '1 1\n0\n', expected: '0\n' },
      { id: 'judge-2', input: '1 2\n00\n', expected: '1\n' },
      { id: 'judge-3', input: '3 3\n010\n000\n010\n', expected: '4\n' },
      { id: 'judge-4', input: '2 3\n000\n000\n', expected: '3\n' },
      { id: 'judge-5', input: '2 2\n00\n01\n', expected: '-1\n' },
      { id: 'judge-6', input: '4 1\n0\n0\n0\n0\n', expected: '3\n' },
    ],
    starterCode: `import sys\nfrom collections import deque\n\ndef solve():\n    n, m = map(int, sys.stdin.readline().split())\n    grid = [sys.stdin.readline().strip() for _ in range(n)]\n    # 在这里完成\n\nif __name__ == '__main__':\n    solve()\n`,
    referenceSolution: `from collections import deque\nn,m=map(int,input().split()); g=[input().strip() for _ in range(n)]; q=deque([(0,0,0)]) if g[0][0]=='0' and g[n-1][m-1]=='0' else deque(); seen={(0,0)}; ans=-1\nwhile q:\n x,y,d=q.popleft()\n if (x,y)==(n-1,m-1): ans=d; break\n for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):\n  a,b=x+dx,y+dy\n  if 0<=a<n and 0<=b<m and g[a][b]=='0' and (a,b) not in seen: seen.add((a,b)); q.append((a,b,d+1))\nprint(ans)`,
    lessonCode: `queue = deque([(0, 0, 0)])\nwhile queue:\n    row, col, distance = queue.popleft()\n    for next_cell in neighbors(row, col):\n        if next_cell not in visited:\n            visited.add(next_cell)\n            queue.append((*next_cell, distance + 1))`,
    lessonFrames: frames('queue', ['(0,0)', '(0,1)', '(0,2)', '(1,2)', '(2,2)'], [
      '起点入队，并在入队时标记访问。',
      '按距离分层扩展所有可走邻居。',
      '第一次到达终点时的距离就是最短路。',
    ]),
  }),
  pack({
    id: 'dijkstra-shortest',
    topicId: 'dijkstra',
    topicName: 'Dijkstra',
    knowledgeCard: {
      signals: ['边权非负的单源最短路', '需要最小代价到达节点'],
      template: '小根堆取当前最短点；松弛相邻边；跳过过期状态',
      pitfalls: ['存在负权边时误用', '没有跳过堆中过期距离'],
    },
    problem: {
      title: '非负权图最短路',
      description: '给定有向非负权图，求起点 s 到终点 t 的最短距离，不可达输出 -1。',
      inputFormat: '第一行 n m s t，随后 m 行 u v w。节点编号从 1 开始。',
      outputFormat: '输出最短距离或 -1。',
      constraints: ['1 ≤ n,m ≤ 200000', '0 ≤ w ≤ 10⁹'],
    },
    publicCases: [
      { id: 'sample-1', input: '4 5 1 4\n1 2 2\n1 3 5\n2 3 1\n2 4 6\n3 4 1\n', expected: '4\n' },
      { id: 'sample-2', input: '3 1 1 3\n1 2 7\n', expected: '-1\n' },
    ],
    judgeCases: [
      { id: 'judge-1', input: '1 0 1 1\n', expected: '0\n' },
      { id: 'judge-2', input: '2 1 1 2\n1 2 0\n', expected: '0\n' },
      { id: 'judge-3', input: '3 3 1 3\n1 2 10\n1 3 5\n2 3 1\n', expected: '5\n' },
      { id: 'judge-4', input: '4 4 1 4\n1 2 1\n2 4 8\n1 3 4\n3 4 2\n', expected: '6\n' },
      { id: 'judge-5', input: '3 3 1 3\n1 2 0\n2 3 0\n1 3 1\n', expected: '0\n' },
      { id: 'judge-6', input: '4 2 2 4\n2 3 7\n3 4 8\n', expected: '15\n' },
    ],
    starterCode: `import sys\nimport heapq\n\ndef solve():\n    n, m, start, target = map(int, sys.stdin.readline().split())\n    graph = [[] for _ in range(n + 1)]\n    # 读取边并完成最短路\n\nif __name__ == '__main__':\n    solve()\n`,
    referenceSolution: `import heapq\nn,m,s,t=map(int,input().split()); g=[[] for _ in range(n+1)]\nfor _ in range(m): u,v,w=map(int,input().split()); g[u].append((v,w))\nd=[10**30]*(n+1); d[s]=0; h=[(0,s)]\nwhile h:\n x,u=heapq.heappop(h)\n if x!=d[u]: continue\n for v,w in g[u]:\n  if x+w<d[v]: d[v]=x+w; heapq.heappush(h,(d[v],v))\nprint(d[t] if d[t]<10**30 else -1)`,
    lessonCode: `distance[start] = 0\nheap = [(0, start)]\nwhile heap:\n    dist, node = heappop(heap)\n    if dist != distance[node]:\n        continue\n    relax_all_edges(node)`,
    lessonFrames: frames('graph', ['1', '2', '3', '4'], [
      '起点距离设为 0，并压入小根堆。',
      '弹出当前距离最小的节点，尝试松弛相邻边。',
      '跳过过期状态，直到得到终点最短距离。',
    ]),
  }),
  pack({
    id: 'dp-coin-change',
    topicId: 'dynamic-programming',
    topicName: '动态规划',
    knowledgeCard: {
      signals: ['问题可分解为重复子问题', '当前答案由更小状态转移得到'],
      template: '定义状态；确定初值；按依赖顺序枚举转移',
      pitfalls: ['状态含义不清', '无穷大状态参与加法溢出'],
    },
    problem: {
      title: '零钱兑换最少硬币数',
      description: '给定若干种硬币面额和目标金额，每种硬币可使用无限次，求凑成目标的最少硬币数，不可达输出 -1。',
      inputFormat: '第一行 n amount，第二行 n 个正整数面额。',
      outputFormat: '输出最少硬币数或 -1。',
      constraints: ['1 ≤ n ≤ 100', '0 ≤ amount ≤ 100000'],
    },
    publicCases: [
      { id: 'sample-1', input: '3 11\n1 2 5\n', expected: '3\n' },
      { id: 'sample-2', input: '1 3\n2\n', expected: '-1\n' },
    ],
    judgeCases: [
      { id: 'judge-1', input: '2 0\n1 3\n', expected: '0\n' },
      { id: 'judge-2', input: '1 8\n4\n', expected: '2\n' },
      { id: 'judge-3', input: '3 6\n1 3 4\n', expected: '2\n' },
      { id: 'judge-4', input: '2 7\n2 4\n', expected: '-1\n' },
      { id: 'judge-5', input: '3 7\n2 3 5\n', expected: '2\n' },
      { id: 'judge-6', input: '2 1\n2 3\n', expected: '-1\n' },
    ],
    starterCode: `import sys\n\ndef solve():\n    n, amount = map(int, sys.stdin.readline().split())\n    coins = list(map(int, sys.stdin.readline().split()))\n    # 在这里完成\n\nif __name__ == '__main__':\n    solve()\n`,
    referenceSolution: `n,a=map(int,input().split()); c=list(map(int,input().split())); dp=[a+1]*(a+1); dp[0]=0\nfor x in range(1,a+1):\n for v in c:\n  if v<=x: dp[x]=min(dp[x],dp[x-v]+1)\nprint(dp[a] if dp[a]<=a else -1)`,
    lessonCode: `dp = [infinity] * (amount + 1)\ndp[0] = 0\nfor value in range(1, amount + 1):\n    for coin in coins:\n        if coin <= value:\n            dp[value] = min(dp[value], dp[value - coin] + 1)`,
    lessonFrames: frames('table', ['0', '1', '2', '3', '4', '5'], [
      '定义 dp[x] 为凑成金额 x 所需的最少硬币数。',
      '初始状态 dp[0] = 0，其余状态设为不可达。',
      '枚举金额和硬币，从更小金额转移到当前金额。',
    ]),
  }),
];

export const TOPIC_PACKS = Object.freeze(Object.fromEntries(
  packs.map((item) => [item.topicName, Object.freeze(item)]),
));

export function getPackByTopic(topicName) {
  const item = TOPIC_PACKS[topicName];
  return item ? structuredClone(item) : null;
}

