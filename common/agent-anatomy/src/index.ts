import { createConversation } from './openrouter.js';
import { createView } from './view.js';
import { runAgent } from './runtime.js';
import type { AgentAnatomy, AgentAnatomyOptions, ToolDefinition, ToolState } from './types.js';
export type { AgentAnatomy, AgentAnatomyOptions, ToolDefinition, ToolState, ToolInput, ToolCall, JsonValue, AgentMessage } from './types.js';

export function createAgentAnatomy(target: HTMLElement, options: AgentAnatomyOptions = {}): AgentAnatomy {
  const conversation = createConversation(options);
  const maxTurns = options.maxTurns ?? 20;
  if (!Number.isInteger(maxTurns) || maxTurns < 1) throw new Error('maxTurns must be a positive integer.');
  const tools = new Map<string, { definition: ToolDefinition; enabled: boolean }>();
  for (const tool of options.tools ?? []) insertTool(tool);
  let destroyed = false;
  let activeTool: string | null = null;
  let controller: AbortController | null = null;
  const view = createView(target.ownerDocument, (id, enabled) => api.setToolEnabled(id, enabled));
  const api: AgentAnatomy = {
    element: view.root,
    playground: view.playground,
    checkConnection() {
      assertMounted();
      return view.settings.checkConnection();
    },
    async run(input) {
      assertMounted();
      if (controller) throw new Error('An agent run is already active.');
      if (!input.trim()) throw new Error('An instruction is required.');
      if (!api.checkConnection()) throw new Error('Enter your OpenRouter API key in the LLM panel.');
      const run = new AbortController();
      controller = run;
      view.settings.setRunning(true);
      view.setAgent('working');
      try {
        const { model, apiKey } = await view.settings.connection(run.signal);
        run.signal.throwIfAborted();
        const response = await runAgent({
          model: conversation.begin(model, apiKey), input, maxTurns, signal: run.signal,
          getTools: () => Array.from(tools.values()).filter(tool => tool.enabled).map(tool => tool.definition),
          onThinking() {
            view.response.textContent = '';
            view.setThinking(true);
            view.setAgent('waiting', 'Waiting for the model…');
          },
          onText: chunk => view.response.append(target.ownerDocument.createTextNode(chunk)),
          onResponse(text) {
            view.response.textContent = text;
            view.setThinking(false);
            view.setAgent('working');
          },
          onTool(id) {
            activeTool = id;
            view.renderTools(api.getTools());
            view.setAgent('working', id ? `Calling ${requireTool(id).definition.name}` : 'Tool finished.');
          },
        });
        view.setAgent('completed', 'Run completed.');
        return response;
      } catch (error) {
        if (!destroyed) view.setAgent(run.signal.aborted ? 'idle' : 'failed', run.signal.aborted ? 'Run stopped.' : error instanceof Error ? error.message : String(error));
        throw error;
      } finally {
        controller = null;
        activeTool = null;
        if (!destroyed) {
          view.setThinking(false);
          view.settings.setRunning(false);
          view.renderTools(api.getTools());
        }
      }
    },
    stop() {
      assertMounted();
      controller?.abort(new DOMException('Agent run stopped.', 'AbortError'));
    },
    addTool(tool) {
      assertIdle();
      insertTool(tool);
      view.renderTools(api.getTools());
    },
    removeTool(id) {
      assertIdle();
      requireTool(id);
      tools.delete(id);
      view.renderTools(api.getTools());
    },
    setToolEnabled(id, enabled) {
      assertMounted();
      requireTool(id).enabled = enabled;
      view.renderTools(api.getTools());
    },
    getTools() {
      assertMounted();
      return Array.from(tools, ([id, tool]) => ({ id, name: tool.definition.name, description: tool.definition.description ?? '', enabled: tool.enabled, active: activeTool === id }));
    },
    getEnabledTools() {
      return api.getTools().filter(tool => tool.enabled);
    },
    setModel(id) {
      assertIdle();
      view.settings.setModel(id);
    },
    getModel() {
      assertMounted();
      return view.settings.getModel();
    },
    setPlayground(content) {
      assertMounted();
      view.playground.replaceChildren(...(content ? [content] : []));
    },
    reset() {
      assertIdle();
      conversation.reset();
      view.response.textContent = '';
      view.setThinking(false);
      view.setAgent('idle');
    },
    destroy() {
      if (destroyed) return;
      controller?.abort(new DOMException('Agent Anatomy destroyed.', 'AbortError'));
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
    if (typeof tool.execute !== 'function') throw new Error('Tool execute must be a function.');
    tools.set(tool.id, { definition: { ...tool, parameters: structuredClone(tool.parameters) }, enabled: tool.enabled ?? true });
  }

  function requireTool(id: string) {
    const tool = tools.get(id);
    if (!tool) throw new Error(`Unknown tool: ${id}`);
    return tool;
  }

  function assertMounted(): void {
    if (destroyed) throw new Error('Agent Anatomy has been destroyed.');
  }

  function assertIdle(): void {
    assertMounted();
    if (controller) throw new Error('Wait for the active run to finish.');
  }
}
