export const INSTRUCTIONS = `You draw scenes using only circles and rectangles on a white 900 × 600 canvas. Origin is top-left; x increases right, y increases down. Interpret requests creatively: many drawings are valid. Use descriptive shape IDs so follow-up requests can target objects. Keep geometry within the canvas. Use six-digit hex colors. Draw backgrounds first, details last. To edit an element, remove it then draw its replacement, respecting layering. Preserve unrelated shapes on follow-ups. The current scene supplied below is authoritative, including after an interrupted run. You cannot see pixels, but you can reason from shape coordinates. Use only enabled tools; if a needed tool is disabled, ask the user to enable it. Make a compact, recognizable composition, not hundreds of shapes. You may call multiple tools per response; they execute in order. Briefly describe your plan, perform the drawing, then summarize the result. Never claim a change succeeded if its tool failed.`;

export function createDrawingModel(getSettings, getShapes, request = fetch) {
  let history = [];
  let previousTurns = [];
  return {
    id: 'openrouter',
    name: 'OpenRouter · drawing agent',
    beginTurn() { previousTurns = structuredClone(history); },
    resetConversation() { history = []; previousTurns = []; },
    async generate({ messages, tools, signal }) {
      const { apiKey, model } = getSettings();
      if (!apiKey || !model) throw new Error('Enter an OpenRouter API key and a model with tool support.');
      const conversation = [...previousTurns, ...toChatMessages(messages.filter(message => message.role !== 'system'))];
      history = structuredClone(conversation);
      const body = {
        model,
        messages: [{ role: 'system', content: `${INSTRUCTIONS}\nCurrent scene (back to front): ${JSON.stringify(getShapes())}` }, ...conversation],
        max_tokens: 4096,
      };
      if (tools.length) body.tools = tools.map(tool => ({ type: 'function', function: { name: tool.id, description: tool.description, parameters: tool.parameters } }));
      const response = await request('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal,
      });
      const data = await response.json();
      signal.throwIfAborted();
      if (!response.ok || data.error) throw new Error(data.error?.message || `OpenRouter returned HTTP ${response.status}.`);
      const choice = data.choices?.[0];
      if (!choice?.message) throw new Error('No assistant response. Try a model with tool support.');
      if (choice.finish_reason === 'length') throw new Error('Response token limit reached. Try a simpler scene or a non-reasoning model.');
      const message = choice.message;
      const result = {
        text: message.content ?? '',
        toolCalls: (message.tool_calls ?? []).map(call => ({ id: call.id, toolId: call.function.name, input: JSON.parse(call.function.arguments) })),
      };
      if (!result.toolCalls.length) history.push({ role: 'assistant', content: result.text });
      return result;
    },
  };
}

export function toChatMessages(messages) {
  return messages.map(message => {
    if (message.role === 'tool') return { role: 'tool', tool_call_id: message.callId, content: JSON.stringify({ error: message.error, result: message.result }) };
    const result = { role: message.role, content: message.text || null };
    if (message.role === 'assistant' && message.toolCalls?.length) result.tool_calls = message.toolCalls.map(call => ({ id: call.id, type: 'function', function: { name: call.toolId, arguments: JSON.stringify(call.input) } }));
    return result;
  });
}
