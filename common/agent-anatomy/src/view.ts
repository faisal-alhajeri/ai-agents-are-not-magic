import { styles } from './styles.js';
import type { ModelDefinition, ToolState } from './types.js';

export function createView(document: Document, onToggle: (id: string, enabled: boolean) => void, onModelChange: (id: string) => void) {
  const root = document.createElement('div');
  root.className = 'agent-anatomy';
  root.innerHTML = `<style>${styles}</style>
    <div class="aa-stack">
      <section class="aa-panel aa-llm" aria-label="LLM">
        <header class="aa-header"><h2>LLM</h2><span class="aa-status" role="status">Idle</span></header>
        <p class="aa-caption">Model activity & response</p>
        <label class="aa-model-label">Model <select class="aa-model" aria-label="Model"></select></label>
        <div class="aa-response" aria-live="polite" aria-busy="false"></div>
      </section>
      <section class="aa-panel aa-agent" aria-label="Agent">
        <header class="aa-header"><h2>Agent</h2><span class="aa-status" role="status">Idle</span></header>
        <p class="aa-caption">Coordinates the next action</p>
        <p class="aa-message" role="status">Waiting for an instruction.</p>
      </section>
      <section class="aa-panel aa-tools" aria-label="Tools">
        <header class="aa-header"><h2>Tools</h2><span class="aa-count"></span></header>
        <p class="aa-caption">Choose what the agent can use</p>
        <div class="aa-tool-list"></div>
        <p class="aa-empty">No tools yet. Add a tool to get started.</p>
      </section>
    </div>
    <section class="aa-panel aa-stage" aria-label="Playground">
      <header class="aa-header"><h2>Playground</h2><span class="aa-caption">Your environment</span></header>
      <div class="aa-playground"></div>
    </section>`;
  const response = find<HTMLElement>('.aa-response');
  const playground = find<HTMLElement>('.aa-playground');
  const toolList = find<HTMLElement>('.aa-tool-list');
  const modelSelect = find<HTMLSelectElement>('.aa-model');
  modelSelect.addEventListener('change', () => onModelChange(modelSelect.value));
  const rows = new Map<string, { element: HTMLElement; input: HTMLInputElement }>();
  return {
    root,
    response,
    playground,
    renderModels(models: readonly ModelDefinition[], selected: string) {
      modelSelect.replaceChildren(...models.map(model => {
        const option = document.createElement('option');
        option.value = model.id;
        option.textContent = model.name;
        return option;
      }));
      modelSelect.value = selected;
    },
    selectModel(id: string) {
      modelSelect.value = id;
    },
    setRunning(running: boolean) {
      modelSelect.disabled = running;
    },
    setThinking(thinking: boolean) {
      find('.aa-llm').setAttribute('data-active', String(thinking));
      find('.aa-llm .aa-status').textContent = thinking ? 'Thinking' : 'Idle';
      response.setAttribute('aria-busy', String(thinking));
    },
    setAgent(state: 'idle' | 'working' | 'completed' | 'failed', message?: string) {
      find('.aa-agent').setAttribute('data-active', String(state === 'working'));
      find('.aa-agent .aa-status').textContent = state.charAt(0).toUpperCase() + state.slice(1);
      find('.aa-message').textContent = message ?? (state === 'working' ? 'Choosing the next action…' : 'Waiting for an instruction.');
    },
    renderTools(tools: readonly ToolState[]) {
      const ids = new Set(tools.map(tool => tool.id));
      for (const [id, row] of rows) {
        if (ids.has(id)) continue;
        row.element.remove();
        rows.delete(id);
      }
      for (const tool of tools) {
        let row = rows.get(tool.id);
        if (!row) {
          const element = document.createElement('label');
          element.className = 'aa-tool';
          const text = document.createElement('span');
          text.className = 'aa-tool-text';
          const name = document.createElement('strong');
          name.textContent = tool.name;
          const description = document.createElement('span');
          description.textContent = tool.description ?? '';
          text.append(name, description);
          const input = document.createElement('input');
          input.type = 'checkbox';
          input.setAttribute('role', 'switch');
          input.setAttribute('aria-label', `Enable ${tool.name}`);
          input.addEventListener('change', () => onToggle(tool.id, input.checked));
          element.append(text, input);
          row = { element, input };
          rows.set(tool.id, row);
          toolList.append(element);
        }
        row.element.dataset.active = String(tool.active);
        row.element.dataset.enabled = String(tool.enabled);
        row.input.checked = tool.enabled;
      }
      find<HTMLElement>('.aa-empty').hidden = tools.length > 0;
      find('.aa-count').textContent = `${tools.filter(tool => tool.enabled).length} / ${tools.length} enabled`;
      find('.aa-tools').setAttribute('data-active', String(tools.some(tool => tool.active)));
    },
  };

  function find<T extends Element = HTMLElement>(selector: string): T {
    return root.querySelector<T>(selector)!;
  }
}
