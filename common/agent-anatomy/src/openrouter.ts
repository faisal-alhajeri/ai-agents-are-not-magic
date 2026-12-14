import type { AgentAnatomyOptions, AgentMessage, ModelDefinition, ModelRequest } from './types.js';

const endpoint = 'https://openrouter.ai/api/v1';

interface Completion {
  error?: { message: string };
  usage?: { total_tokens?: number; cost?: number };
  choices?: { finish_reason: string; message: {
    content: string | null;
    tool_calls?: { id: string; function: { name: string; arguments: string } }[];
  } }[];
}

export function createConversation(options: AgentAnatomyOptions) {
  let history: AgentMessage[] = [];
  return {
    reset() { history = []; },
    begin(model: string, apiKey: string): ModelDefinition {
      const previous = history;
      return {
        async generate(request) {
          const messages = [...previous, ...request.messages];
          if (options.rememberConversation) history = messages;
          const instructions = typeof options.instructions === 'function' ? options.instructions() : options.instructions;
          const context: AgentMessage[] = instructions ? [{ role: 'system', text: instructions }, ...messages] : messages;
          const result = await complete(model, apiKey, { ...request, messages: context }, options);
          request.signal.throwIfAborted();
          if (options.rememberConversation && !result.toolCalls.length) history.push({ role: 'assistant', text: result.text });
          return result;
        },
      };
    },
  };
}

export async function fetchModelIds(signal?: AbortSignal): Promise<Set<string>> {
  const response = await fetch(`${endpoint}/models`, { signal: signal ?? null });
  if (!response.ok) throw new Error('OpenRouter catalog unavailable.');
  const catalog: { data: { id: string }[] } = await response.json();
  return new Set(catalog.data.map(model => model.id));
}

async function complete(model: string, apiKey: string, { messages, tools, signal }: ModelRequest, options: AgentAnatomyOptions) {
  const body = {
    model, messages: messages.map(toChatMessage), max_tokens: options.maxTokens,
    tools: tools.length ? tools.map(tool => ({
      type: 'function', function: { name: tool.id, description: tool.description, parameters: tool.parameters },
    })) : undefined,
    parallel_tool_calls: tools.length ? options.parallelToolCalls : undefined,
  };
  const start = performance.now();
  options.onDecision?.({ apiCalls: 1 });
  let data: Completion;
  try {
    const response = await fetch(`${endpoint}/chat/completions`, {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal,
    });
    data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error?.message || `OpenRouter returned HTTP ${response.status}.`);
  } finally {
    if (!signal.aborted) options.onDecision?.({ milliseconds: performance.now() - start });
  }
  signal.throwIfAborted();
  options.onDecision?.({ tokens: data.usage?.total_tokens ?? 0, cost: data.usage?.cost ?? null });
  const choice = data.choices?.[0];
  if (!choice?.message) throw new Error('No assistant response. Try a model with tool support.');
  if (choice.finish_reason === 'length') throw new Error('Response token limit reached. Try a non-reasoning model.');
  return {
    text: choice.message.content ?? '',
    toolCalls: (choice.message.tool_calls ?? []).map(call => ({
      id: call.id, toolId: call.function.name, input: JSON.parse(call.function.arguments),
    })),
  };
}

function toChatMessage(message: AgentMessage) {
  if (message.role === 'tool') return { role: 'tool', tool_call_id: message.callId, content: JSON.stringify({ error: message.error, result: message.result }) };
  const calls = message.role === 'assistant' ? message.toolCalls : undefined;
  return {
    role: message.role, content: message.text || null,
    tool_calls: calls?.length ? calls.map(call => ({
      id: call.id, type: 'function', function: { name: call.toolId, arguments: JSON.stringify(call.input) },
    })) : undefined,
  };
}
