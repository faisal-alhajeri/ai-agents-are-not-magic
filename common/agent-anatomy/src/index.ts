import { createView } from './view.js';
import { runAgent } from './runtime.js';
import type { AgentAnatomy, AgentAnatomyOptions, ToolDefinition, ToolState } from './types.js';
export type { AgentAnatomy, AgentAnatomyOptions, ToolDefinition, ToolState, ToolInput, ToolCall, JsonValue, AgentMessage, ModelDefinition, ModelRequest, ModelResponse } from './types.js';

export function createAgentAnatomy(target: HTMLElement, options: AgentAnatomyOptions): AgentAnatomy {
  const models = new Map(options.models.map(model => [model.id, model]));
  if (!models.size || models.size !== options.models.length || options.models.some(model => !model.id.trim() || !model.name.trim())) {
    throw new Error('Provide models with unique, non-empty IDs and names.');
  }
  let modelId = options.defaultModel ?? options.models[0]!.id;
  if (!models.has(modelId)) throw new Error(`Unknown model: ${modelId}`);
  const maxTurns = options.maxTurns ?? 20;
  if (!Number.isInteger(maxTurns) || maxTurns < 1) throw new Error('maxTurns must be a positive integer.');
  const tools = new Map<string, { definition: ToolDefinition; enabled: boolean }>();
  for (const tool of options.tools ?? []) insertTool(tool);
  let destroyed = false;
  let activeTool: string | null = null;
  let controller: AbortController | null = null;
  const view = createView(target.ownerDocument, (id, enabled) => api.setToolEnabled(id, enabled), id => api.setModel(id));
  const api: AgentAnatomy = {
    element: view.root,
    playground: view.playground,
    async run(input) {
      assertMounted();
      if (controller) throw new Error('An agent run is already active.');
      if (!input.trim()) throw new Error('An instruction is required.');
      const run = new AbortController();
      controller = run;
      view.setRunning(true);
      view.setAgent('working');
      try {
        const response = await runAgent({
          model: models.get(modelId)!, input, instructions: options.instructions ?? '', maxTurns, signal: run.signal,
          getTools: () => Array.from(tools.values()).filter(tool => tool.enabled).map(tool => tool.definition),
          onThinking() {
            view.response.textContent = '';
            view.setThinking(true);
            view.setAgent('working', 'Waiting for the model…');
          },
          onText: chunk => view.response.append(target.ownerDocument.createTextNode(chunk)),
          onResponse(text) {
            view.response.textContent = text;
            view.setThinking(false);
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
          view.setRunning(false);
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
      if (!models.has(id)) throw new Error(`Unknown model: ${id}`);
      modelId = id;
      view.selectModel(id);
    },
    getModel() {
      assertMounted();
      return modelId;
    },
    setPlayground(content) {
      assertMounted();
      view.playground.replaceChildren(...(content ? [content] : []));
    },
    reset() {
      assertIdle();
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
  view.renderModels(options.models, modelId);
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
