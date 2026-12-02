import { createView } from './view.js';
export type { AgentAnatomy, AgentAnatomyOptions, ToolDefinition, ToolState } from './types.js';
import type { AgentAnatomy, AgentAnatomyOptions, ToolDefinition, ToolState } from './types.js';

export function createAgentAnatomy(target: HTMLElement, options: AgentAnatomyOptions = {}): AgentAnatomy {
  const tools = new Map<string, ToolState>();
  for (const tool of options.tools ?? []) insertTool(tool);
  let destroyed = false;
  const view = createView(target.ownerDocument, (id, enabled) => api.setToolEnabled(id, enabled));
  const api: AgentAnatomy = {
    element: view.root,
    playground: view.playground,
    setLLMThinking(thinking) {
      assertMounted();
      view.setThinking(thinking);
    },
    setLLMResponse(response) {
      assertMounted();
      view.response.textContent = response;
      view.setThinking(false);
    },
    appendLLMResponse(chunk) {
      assertMounted();
      view.response.append(target.ownerDocument.createTextNode(chunk));
    },
    setAgentState(state, message) {
      assertMounted();
      view.setAgent(state, message);
    },
    addTool(tool) {
      assertMounted();
      insertTool(tool);
      changed();
    },
    removeTool(id) {
      assertMounted();
      requireTool(id);
      tools.delete(id);
      changed();
    },
    setToolEnabled(id, enabled) {
      assertMounted();
      const tool = requireTool(id);
      if (tool.enabled === enabled) return;
      tools.set(id, { ...tool, enabled, active: enabled && tool.active });
      changed();
    },
    setActiveTool(id) {
      assertMounted();
      if (id !== null && !requireTool(id).enabled) throw new Error(`Tool is disabled: ${id}`);
      for (const [key, tool] of tools) tools.set(key, { ...tool, active: key === id });
      changed();
    },
    getTools() {
      assertMounted();
      return Array.from(tools.values(), tool => ({ ...tool }));
    },
    getEnabledTools() {
      return api.getTools().filter(tool => tool.enabled);
    },
    setPlayground(content) {
      assertMounted();
      view.playground.replaceChildren(...(content ? [content] : []));
    },
    reset() {
      assertMounted();
      view.response.textContent = '';
      view.setThinking(false);
      view.setAgent('idle');
      api.setActiveTool(null);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      view.root.remove();
    },
  };
  view.renderTools(api.getTools());
  if (options.playground) api.setPlayground(options.playground);
  target.append(view.root);
  return api;

  function insertTool(tool: ToolDefinition): void {
    if (!tool.id.trim() || !tool.name.trim()) throw new Error('Tool id and name must not be empty.');
    if (tools.has(tool.id)) throw new Error(`Duplicate tool: ${tool.id}`);
    tools.set(tool.id, { ...tool, enabled: tool.enabled ?? true, active: false });
  }

  function requireTool(id: string): ToolState {
    const tool = tools.get(id);
    if (!tool) throw new Error(`Unknown tool: ${id}`);
    return tool;
  }

  function assertMounted(): void {
    if (destroyed) throw new Error('Agent Anatomy has been destroyed.');
  }

  function changed(): void {
    const snapshot = api.getTools();
    view.renderTools(snapshot);
    options.onToolsChange?.(snapshot);
  }
}
