import fs from 'node:fs/promises';
import { publicConfig, validateEditableConfig } from './config.mjs';

const editableKeys = ['AI_BASE_URL', 'AI_MODEL', 'AI_API_KEY'];

export function updateEnvText(source, editable) {
  const text = String(source ?? '');
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  while (lines.at(-1) === '') lines.pop();

  const values = {
    AI_BASE_URL: editable.baseUrl,
    AI_MODEL: editable.model,
    AI_API_KEY: editable.apiKey,
  };
  const seen = new Set();
  const output = lines.map(line => {
    const match = /^\s*(AI_BASE_URL|AI_MODEL|AI_API_KEY)\s*=/.exec(line);
    if (!match) return line;
    const key = match[1];
    seen.add(key);
    return `${key}=${JSON.stringify(String(values[key]))}`;
  });
  for (const key of editableKeys) {
    if (!seen.has(key)) output.push(`${key}=${JSON.stringify(String(values[key]))}`);
  }
  return `${output.join(newline)}${newline}`;
}

function snapshot(config) {
  return { ...config };
}

export function createConfigStore({ initialConfig, envPath, fileOps = fs }) {
  let current = snapshot(initialConfig);
  let queue = Promise.resolve();

  const update = input => {
    const operation = queue.then(async () => {
      const nextEditable = validateEditableConfig(input, current);
      const next = { ...current, ...nextEditable };
      const tempPath = `${envPath}.${process.pid}.tmp`;
      try {
        let source = '';
        try {
          source = await fileOps.readFile(envPath, 'utf8');
        } catch (error) {
          if (error?.code !== 'ENOENT') throw error;
        }
        const contents = updateEnvText(source, nextEditable);
        await fileOps.writeFile(tempPath, contents, { encoding: 'utf8', mode: 0o600 });
        await fileOps.rename(tempPath, envPath);
      } catch {
        try { await fileOps.rm(tempPath, { force: true }); } catch {}
        throw new Error('无法写入本机配置文件');
      }
      current = next;
      return publicConfig(current);
    });
    queue = operation.catch(() => {});
    return operation;
  };

  return {
    get: () => snapshot(current),
    getPublic: () => publicConfig(current),
    update,
  };
}

export function createMemoryConfigStore(initialConfig) {
  let current = snapshot(initialConfig);
  return {
    get: () => snapshot(current),
    getPublic: () => publicConfig(current),
    async update(input) {
      current = { ...current, ...validateEditableConfig(input, current) };
      return publicConfig(current);
    },
  };
}
