import { chooseDepthFirstMove } from './maze.js';

export const INSTRUCTIONS = 'Find the maze exit using the move tool. You see only your current coordinates and open neighboring paths, not the maze map or exit coordinates. Each move returns a new observation. Remember visited coordinates, explore unvisited neighbors, and backtrack from dead ends. Call move once per turn, with up, right, down, or left. Stop when reachedGoal is true. If move is unavailable, explain that it must be enabled. Keep explanations short.';

export function createSearchModel(onDecision) {
  return {
    id: 'search',
    name: 'Search · depth-first (no LLM)',
    async generate({ messages, tools, signal }) {
      signal.throwIfAborted();
      const start = performance.now();
      const observations = [JSON.parse(messages.find(message => message.role === 'user').text)];
      for (const message of messages) {
        if (message.role === 'tool' && !message.error) observations.push(message.result);
      }
      const action = chooseDepthFirstMove(observations);
      onDecision({ milliseconds: performance.now() - start });
      if (!tools.some(tool => tool.id === 'move') && action.direction) return { text: 'Enable the move tool, then run again.' };
      return {
        text: action.text,
        toolCalls: action.direction ? [{ id: `search-${messages.length}`, toolId: 'move', input: { direction: action.direction } }] : [],
      };
    },
  };
}

export function createLlmModel(getSettings, onDecision) {
  return {
    id: 'llm',
    name: 'LLM · OpenRouter',
    async generate({ messages, tools, signal }) {
      const { apiKey, model } = getSettings();
      if (!apiKey || !model) throw new Error('Enter an OpenRouter API key and model ID before running the LLM.');
      const start = performance.now();
      onDecision({ apiCalls: 1 });
      const body = { model, messages: toChatMessages(messages), max_tokens: 300 };
      if (tools.length) {
        body.tools = tools.map(tool => ({
          type: 'function',
          function: { name: tool.id, description: tool.description, parameters: tool.parameters },
        }));
        body.parallel_tool_calls = false;
      }
      let data;
      try {
        const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        });
        data = await response.json();
        if (!response.ok || data.error) throw new Error(data.error?.message || `OpenRouter returned HTTP ${response.status}.`);
      } finally {
        if (!signal.aborted) onDecision({ milliseconds: performance.now() - start });
      }
      signal.throwIfAborted();
      onDecision({ tokens: data.usage?.total_tokens ?? 0, cost: data.usage?.cost ?? null });
      const choice = data.choices?.[0];
      if (!choice?.message) throw new Error('The provider returned no assistant message. Try a model with tool support.');
      if (choice.finish_reason === 'length') throw new Error('The model hit the response token limit. Try a non-reasoning model.');
      const message = choice.message;
      return {
        text: message.content ?? '',
        toolCalls: (message.tool_calls ?? []).map(call => ({
          id: call.id,
          toolId: call.function.name,
          input: JSON.parse(call.function.arguments),
        })),
      };
    },
  };
}

export function toChatMessages(messages) {
  return messages.map(message => {
    if (message.role === 'tool') {
      return { role: 'tool', tool_call_id: message.callId, content: JSON.stringify({ error: message.error, result: message.result }) };
    }
    if (message.role !== 'assistant') return { role: message.role, content: message.text };
    const result = { role: 'assistant', content: message.text || null };
    if (message.toolCalls?.length) {
      result.tool_calls = message.toolCalls.map(call => ({
        id: call.id, type: 'function', function: { name: call.toolId, arguments: JSON.stringify(call.input) },
      }));
    }
    return result;
  });
}
