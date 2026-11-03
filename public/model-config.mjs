export function createModelConfig({ elements, request, onUpdated = () => {}, showToast = () => {} }) {
  let current = null;
  let saving = false;
  let pendingLoads = 0;
  let publicRevision = 0;
  let loadToken = 0;
  let returnFocus = false;
  const { openButton, panel, baseUrl, model, apiKey, keyStatus, error, cancelButton, saveButton } = elements;
  const defaultSaveLabel = saveButton.textContent || '保存';
  openButton.disabled = true;

  function updateOpenButton() {
    openButton.disabled = saving || pendingLoads > 0;
    if (returnFocus && !openButton.disabled) {
      returnFocus = false;
      openButton.focus?.();
    }
  }

  function applyPublic(config) {
    publicRevision += 1;
    apiKey.value = '';
    current = {
      baseUrl: config?.baseUrl ?? '',
      model: config?.model ?? '',
      configured: Boolean(config?.configured),
      ...(typeof config?.message === 'string' ? { message: config.message } : {}),
    };
    baseUrl.value = current.baseUrl;
    model.value = current.model;
    keyStatus.textContent = current.configured ? '已配置密钥' : '尚未配置密钥';
    onUpdated(current);
    return current;
  }

  function restoreFields() {
    if (current) {
      baseUrl.value = current.baseUrl;
      model.value = current.model;
    }
  }

  async function load() {
    const revision = publicRevision;
    const token = ++loadToken;
    pendingLoads += 1;
    updateOpenButton();
    try {
      const config = await request('/api/config');
      if (revision !== publicRevision || token !== loadToken) return current;
      return applyPublic(config);
    } catch (cause) {
      if (revision !== publicRevision || token !== loadToken) return current;
      error.textContent = cause?.message || '无法读取模型配置';
      throw cause;
    } finally {
      pendingLoads -= 1;
      updateOpenButton();
    }
  }

  function open() {
    if (saving || pendingLoads > 0) return;
    panel.hidden = false;
    returnFocus = false;
    openButton.setAttribute('aria-expanded', 'true');
    restoreFields();
    apiKey.value = '';
    error.textContent = '';
    baseUrl.focus?.();
  }

  function close() {
    if (saving) return;
    closePanel();
  }

  function closePanel() {
    panel.hidden = true;
    openButton.setAttribute('aria-expanded', 'false');
    apiKey.value = '';
    error.textContent = '';
    restoreFields();
    returnFocus = true;
    updateOpenButton();
  }

  async function save() {
    if (saving) return null;
    saving = true;
    for (const control of [openButton, cancelButton, saveButton, baseUrl, model, apiKey]) control.disabled = true;
    saveButton.textContent = '正在更新…';
    error.textContent = '';
    try {
      const result = await request('/api/config', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ baseUrl: baseUrl.value, model: model.value, apiKey: apiKey.value }),
      });
      const updated = applyPublic(result);
      closePanel();
      showToast(typeof result?.message === 'string' && result.message ? result.message : '模型配置已更新');
      return updated;
    } catch (cause) {
      error.textContent = cause?.message || '无法更新模型配置';
      return null;
    } finally {
      saving = false;
      for (const control of [openButton, cancelButton, saveButton, baseUrl, model, apiKey]) control.disabled = false;
      saveButton.textContent = defaultSaveLabel;
      updateOpenButton();
    }
  }

  function bind() {
    openButton.addEventListener('click', open);
    cancelButton.addEventListener('click', close);
    saveButton.addEventListener('click', (event) => {
      event?.preventDefault?.();
      return save();
    });
    return controller;
  }

  const controller = { load, open, close, save, bind };
  return controller;
}
