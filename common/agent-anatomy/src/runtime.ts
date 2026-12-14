import type { AgentMessage, ModelDefinition, ToolDefinition } from './types.js';

interface RunOptions {
  readonly model: ModelDefinition;
  readonly input: string;
  readonly instructions?: string;
  readonly maxTurns: number;
  readonly signal: AbortSignal;
  readonly getTools: () => readonly ToolDefinition[];
  readonly onThinking: () => void;
  readonly onText: (text: string) => void;
  readonly onResponse: (text: string) => void;
  readonly onTool: (id: string | null) => void;
}

export async function runAgent(options: RunOptions): Promise<string> {
  const { signal } = options;
  const messages: AgentMessage[] = [];
  if (options.instructions) messages.push({ role: 'system', text: options.instructions });
  messages.push({ role: 'user', text: options.input });
  await waitForActivity(performance.now(), signal);
  for (let turn = 0; turn < options.maxTurns; turn++) {
    signal.throwIfAborted();
    const available = options.getTools();
    options.onThinking();
    const thinkingStarted = performance.now();
    let acceptingText = true;
    const response = await abortable(Promise.resolve().then(() => {
      signal.throwIfAborted();
      return options.model.generate({
        messages: structuredClone(messages),
        tools: available.map(({ id, name, description, parameters }) => ({ id, name, description: description ?? '', parameters: structuredClone(parameters) })),
        signal,
        onText(chunk) {
          if (acceptingText && !signal.aborted) options.onText(chunk);
        },
      });
    }), signal).finally(() => { acceptingText = false; });
    signal.throwIfAborted();
    await waitForActivity(thinkingStarted, signal);
    options.onResponse(response.text);
    await waitForActivity(performance.now(), signal);
    const calls = response.toolCalls ?? [];
    messages.push({ role: 'assistant', text: response.text, toolCalls: calls });
    if (!calls.length) return response.text;
    for (const call of calls) {
      signal.throwIfAborted();
      const tool = options.getTools().find(tool => tool.id === call.toolId && available.some(offered => offered.id === tool.id));
      if (!tool) {
        messages.push({ role: 'tool', callId: call.id, toolId: call.toolId, result: `Tool unavailable: ${call.toolId}`, error: true });
        continue;
      }
      options.onTool(tool.id);
      const toolStarted = performance.now();
      try {
        const result = await abortable(Promise.resolve().then(() => {
          signal.throwIfAborted();
          return tool.execute(call.input, { signal });
        }), signal);
        signal.throwIfAborted();
        messages.push({ role: 'tool', callId: call.id, toolId: tool.id, result, error: false });
      } catch (error) {
        signal.throwIfAborted();
        messages.push({ role: 'tool', callId: call.id, toolId: tool.id, result: error instanceof Error ? error.message : String(error), error: true });
      } finally {
        if (!signal.aborted) {
          await waitForActivity(toolStarted, signal);
          options.onTool(null);
        }
      }
      await waitForActivity(performance.now(), signal);
    }
  }
  throw new Error('Agent exceeded the maximum number of model turns.');
}

function waitForActivity(started: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const remaining = Math.max(0, 300 - (performance.now() - started));
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, Math.ceil(remaining));
    signal.addEventListener('abort', abort, { once: true });
  });
}

function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}
