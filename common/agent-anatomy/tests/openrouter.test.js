import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({ entryPoints: ['src/openrouter.ts'], bundle: true, format: 'esm', platform: 'node', write: false });
const { createConversation } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

function fixture(t, replies) {
  const requests = [];
  const shapes = [];
  const updates = [];
  const model = createConversation({
    rememberConversation: true, instructions: () => `Current scene: ${JSON.stringify(shapes)}`,
    onDecision: update => updates.push(update),
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    requests.push(JSON.parse(options.body));
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return Response.json({ choices: [{ message: reply }], usage: { total_tokens: 123, cost: 0.001 } });
  });
  let turn;
  const begin = () => { turn = model.begin('openai/gpt-4o-mini', 'test-key'); };
  const generate = messages => turn.generate({ messages, tools: [], signal: new AbortController().signal });
  return { model, requests, shapes, generate, begin, updates };
}

const user = text => ({ role: 'user', text });
const call = { id: 'call-1', toolId: 'draw_circle', input: { id: 'wheel' } };
const toolReply = { content: 'Drawing a wheel.', tool_calls: [{ id: call.id, function: { name: call.toolId, arguments: JSON.stringify(call.input) } }] };

test('follow-ups preserve messages and tool results; reset clears conversation', async t => {
  const f = fixture(t, [toolReply, { content: 'Done.' }, { content: 'Changed.' }, { content: 'Fresh.' }]);
  f.begin();
  const result = await f.generate([user('Draw a car')]);
  assert.deepEqual(result.toolCalls, [call]);
  assert.equal(f.updates[0].apiCalls, 1);
  assert.deepEqual(f.updates.at(-1), { tokens: 123, cost: 0.001 });
  f.shapes.push({ id: 'wheel' });
  await f.generate([user('Draw a car'), { role: 'assistant', text: 'Drawing a wheel.', toolCalls: [call] }, { role: 'tool', callId: call.id, result: { id: 'wheel' }, error: false }]);
  f.begin();
  await f.generate([user('Make the wheel bigger')]);
  const messages = f.requests[2].messages;
  assert.deepEqual(messages.slice(1).map(message => message.role), ['user', 'assistant', 'tool', 'assistant', 'user']);
  assert.match(messages[0].content, /Current scene.*wheel/);
  assert.equal(messages[3].tool_call_id, 'call-1');
  assert.equal(messages[2].tool_calls[0].function.arguments, JSON.stringify(call.input));
  f.model.reset();
  f.begin();
  await f.generate([user('A house')]);
  assert.equal(f.requests[3].messages.length, 2);
});

test('interrupted tool batches leave no dangling tool calls in the next request', async t => {
  const f = fixture(t, [toolReply, { content: 'Continuing.' }]);
  f.begin();
  await f.generate([user('Draw a car')]);
  f.shapes.push({ id: 'partially-drawn-wheel' });
  f.begin();
  await f.generate([user('Continue')]);
  assert.deepEqual(f.requests[1].messages.map(message => message.role), ['system', 'user', 'user']);
  assert.match(f.requests[1].messages[0].content, /partially-drawn-wheel/);
});

test('network failures can be retried with the previous request preserved', async t => {
  const f = fixture(t, [new Error('Offline'), { content: 'Done.' }]);
  f.begin();
  await assert.rejects(f.generate([user('Draw a car')]), /Offline/);
  f.begin();
  await f.generate([user('Try again')]);
  assert.equal(f.requests[1].messages[1].content, 'Draw a car');
});
