const starterCode = `import sys

def solve():
    s = sys.stdin.readline().strip()
    left = 0
    last = {}
    ans = 0
    # 在这里继续...

if __name__ == '__main__':
    solve()
`;

export function createInitialState() {
  return {
    topic: '滑动窗口',
    difficulty: '中等',
    problem: '给定一个字符串 s，请找出其中不含重复字符的最长子串长度。使用 Python 3 ACM 模式完成。',
    code: starterCode,
    messages: [],
    conversations: {},
    activeConversationKey: '',
    weakPoints: ['左边界收缩', '复杂度判断'],
    completed: 18,
    mastery: 42,
  };
}

export function activateConversation(state, problemId) {
  const key = String(problemId || 'default');
  const conversations = { ...(state.conversations || {}) };
  if (state.activeConversationKey && Array.isArray(state.messages)) {
    conversations[state.activeConversationKey] = state.messages.slice(-12);
  } else if (!Object.keys(conversations).length && Array.isArray(state.messages) && state.messages.length) {
    conversations[key] = state.messages.slice(-12);
  }
  return {
    ...state,
    activeConversationKey: key,
    conversations,
    messages: Array.isArray(conversations[key]) ? conversations[key].slice(-12) : [],
  };
}

export function clearConversation(state) {
  const key = state.activeConversationKey || 'default';
  return {
    ...state,
    messages: [],
    conversations: { ...(state.conversations || {}), [key]: [] },
  };
}

export function appendMessage(state, message) {
  const safeMessage = {
    role: message.role === 'assistant' ? 'assistant' : 'user',
    content: String(message.content || '').slice(0, 30_000),
  };
  const messages = [...(state.messages || []), safeMessage].slice(-12);
  const key = state.activeConversationKey || 'default';
  return {
    ...state,
    messages,
    conversations: { ...(state.conversations || {}), [key]: messages },
  };
}

export function buildChatPayload(state, { message, action = 'chat' }) {
  return {
    message: String(message || ''),
    action,
    topic: state.topic,
    difficulty: state.difficulty,
    problem: state.problem,
    code: state.code,
    weakPoints: state.weakPoints,
    history: (state.messages || []).slice(-12).map(({ role, content }) => ({ role, content })),
  };
}
