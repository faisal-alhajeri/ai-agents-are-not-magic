import { fetchModelIds } from './openrouter.js';

const defaults = ['openai/gpt-4o-mini', 'openai/gpt-4.1-mini'];
const keyName = 'agent-anatomy.openrouter-api-key';
const modelsName = 'agent-anatomy.openrouter-models';

export function createSettings(panel: HTMLElement) {
  panel.innerHTML = `
    <label class="aa-model-label">Model <select class="aa-model" aria-label="Model"></select></label>
    <details class="aa-add"><summary>Add model</summary>
      <form><input aria-label="OpenRouter model ID" placeholder="provider/model" required spellcheck="false"><button>Add</button></form>
      <div role="status"></div>
    </details>
    <details class="aa-key"><summary>OpenRouter API key</summary>
      <input type="password" aria-label="OpenRouter API key" autocomplete="off" spellcheck="false" placeholder="sk-or-…">
      <p>Saved unencrypted in this browser. Scripts on this origin can read it. Clear the field to remove it.</p>
    </details>
    <div class="aa-warning" role="status"></div>`;
  const select = panel.querySelector('select')!;
  const add = panel.querySelector<HTMLDetailsElement>('.aa-add')!;
  const form = panel.querySelector('form')!;
  const input = form.querySelector('input')!;
  const feedback = add.querySelector('[role=status]')!;
  const key = panel.querySelector<HTMLDetailsElement>('.aa-key')!;
  const password = key.querySelector('input')!;
  const warning = panel.querySelector('.aa-warning')!;
  const models = new Set(defaults);
  let selected = defaults[0]!;
  let catalog: Set<string> | undefined;
  let running = false;

  try {
    password.value = localStorage.getItem(keyName) ?? '';
    const saved = JSON.parse(localStorage.getItem(modelsName) ?? '[]');
    if (Array.isArray(saved)) {
      for (const id of saved) if (typeof id === 'string' && /^[^\s/]+\/[^\s]+$/.test(id)) models.add(id);
    }
  } catch {
    warning.textContent = 'Could not load saved OpenRouter settings.';
  }
  key.open = !password.value;
  for (const id of models) select.add(new Option(id, id));
  select.addEventListener('change', () => setModel(select.value));
  password.addEventListener('input', () => save(keyName, password.value.trim()));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const id = input.value.trim();
    if (!id || running || form.inert) return;
    feedback.textContent = 'Checking OpenRouter…';
    form.inert = true;
    try {
      catalog ??= await fetchModelIds();
      if (!catalog.has(id)) {
        feedback.textContent = 'Model not found. Enter an exact OpenRouter model ID.';
        return;
      }
      if (!models.has(id)) {
        models.add(id);
        select.add(new Option(id, id));
        save(modelsName, JSON.stringify([...models].filter(model => !defaults.includes(model))));
      }
      if (!running) setModel(id);
      feedback.textContent = '';
      input.value = '';
      add.open = false;
      select.focus();
    } catch {
      feedback.textContent = 'Could not check the OpenRouter catalog. Try again.';
    } finally {
      form.inert = false;
    }
  });

  return {
    setModel,
    getModel: () => selected,
    checkConnection() {
      if (password.value.trim()) return true;
      key.open = true;
      password.focus();
      return false;
    },
    async connection(signal: AbortSignal) {
      if (!defaults.includes(selected)) {
        catalog ??= await fetchModelIds(signal);
        if (!catalog.has(selected)) throw new Error('This model is no longer listed on OpenRouter. Select another model.');
      }
      return { model: selected, apiKey: password.value.trim() };
    },
    setRunning(value: boolean) {
      running = value;
      select.disabled = password.disabled = input.disabled = form.querySelector('button')!.disabled = value;
    },
  };

  function setModel(id: string) {
    if (!models.has(id)) throw new Error(`Unknown model: ${id}`);
    selected = select.value = id;
  }

  function save(name: string, value: string) {
    try {
      if (value) localStorage.setItem(name, value);
      else localStorage.removeItem(name);
      warning.textContent = '';
    } catch {
      warning.textContent = 'Storage unavailable. Changes apply only to this page.';
    }
  }
}
