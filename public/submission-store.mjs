function clone(value) {
  return structuredClone(value);
}

export function createMemorySubmissionBackend(initial = []) {
  let records = clone(initial);
  return {
    async getAll() { return clone(records); },
    async replaceAll(next) { records = clone(next); },
    async clear() { records = []; },
  };
}

export function createIndexedDbSubmissionBackend({
  indexedDBImpl = globalThis.indexedDB,
  databaseName = 'algorithm-workbench',
  storeName = 'submissions',
} = {}) {
  let databasePromise;

  function open() {
    if (!indexedDBImpl) throw new Error('当前浏览器不支持 IndexedDB');
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDBImpl.open(databaseName, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(storeName)) {
            request.result.createObjectStore(storeName, { keyPath: 'id' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('无法打开提交记录数据库'));
      });
    }
    return databasePromise;
  }

  async function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('提交记录数据库操作失败'));
    });
  }

  return {
    async getAll() {
      const db = await open();
      return requestResult(db.transaction(storeName, 'readonly').objectStore(storeName).getAll());
    },
    async replaceAll(records) {
      const db = await open();
      await new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite');
        const store = transaction.objectStore(storeName);
        store.clear();
        records.forEach((record) => store.put(record));
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error || new Error('保存提交记录失败'));
        transaction.onabort = () => reject(transaction.error || new Error('保存提交记录失败'));
      });
    },
    async clear() {
      const db = await open();
      await requestResult(db.transaction(storeName, 'readwrite').objectStore(storeName).clear());
    },
  };
}

function trimDiagnostics(cases, limit) {
  return (Array.isArray(cases) ? cases : []).map((item) => {
    const fields = Object.fromEntries(['input', 'expected', 'actual', 'error'].map((name) => {
      const value = String(item[name] ?? '');
      return [name, { value: value.slice(0, limit), truncated: value.length > limit }];
    }));
    return {
      ...item,
      input: fields.input.value,
      expected: fields.expected.value,
      actual: fields.actual.value,
      error: fields.error.value,
      truncatedFields: Object.entries(fields).filter(([, field]) => field.truncated).map(([name]) => name),
    };
  });
}

export function createSubmissionStore({
  backend = createIndexedDbSubmissionBackend(),
  limit = 200,
  diagnosticLimit = 8000,
  now = () => new Date().toISOString(),
} = {}) {
  let mutationQueue = Promise.resolve();

  function sorted(records) {
    return records
      .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
      .slice(0, limit);
  }

  function mutate(transform) {
    const operation = mutationQueue.then(async () => {
      const current = await backend.getAll();
      const next = await transform(current);
      await backend.replaceAll(next.records);
      return next.result;
    });
    mutationQueue = operation.catch(() => {});
    return operation;
  }

  async function list() {
    await mutationQueue;
    const records = await backend.getAll();
    return sorted(records);
  }

  async function add(input) {
    const createdAt = input.createdAt || now();
    const record = {
      ...clone(input),
      id: input.id || `${createdAt}-${Math.random().toString(36).slice(2)}`,
      createdAt,
      cases: trimDiagnostics(input.cases, diagnosticLimit),
    };
    await mutate((records) => ({
      records: sorted([record, ...records.filter((item) => item.id !== record.id)]),
      result: record,
    }));
    return clone(record);
  }

  async function deleteMany(ids) {
    const requested = new Set(Array.from(ids || [], String));
    if (!requested.size) return 0;
    return mutate((records) => {
      const remaining = records.filter((item) => !requested.has(String(item.id)));
      return { records: remaining, result: records.length - remaining.length };
    });
  }

  function deleteOne(id) {
    return deleteMany([id]);
  }

  function clearFailed() {
    return mutate((records) => {
      const remaining = records.filter((item) => item.summary?.status === 'accepted');
      return { records: remaining, result: records.length - remaining.length };
    });
  }

  function clear() {
    return mutate((records) => ({ records: [], result: records.length }));
  }

  return { list, add, delete: deleteOne, deleteMany, clearFailed, clear };
}

