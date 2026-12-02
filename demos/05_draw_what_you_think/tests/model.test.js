import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrawingModel } from '../model.js';

function fixture(replies) {
  const requests = [];
  const shapes = [];
  const model = createDrawingModel(() => ({ apiKey: 'test-key', model: 'test-model' }), () => shapes, async (_, options) => {
    requests.push(JSON.parse(options.body));
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return { ok: true, json: async () => ({ choices: [{ message: reply }] }) };
  });
  const generate = messages => model.generate({ messages, tools: [], signal: new AbortController().signal });
  return { model, requests, shapes, generate };
}

const user = text => ({ role: 'user', text });
const call = { id: 'call-1', toolId: 'draw_circle', input: { id: 'wheel' } };
const toolReply = { content: 'Drawing a wheel.', tool_calls: [{ id: call.id, function: { name: call.toolId, arguments: JSON.stringify(call.input) } }] };

test('follow-ups preserve messages and tool results; reset clears conversation', async () => {
  const f = fixture([toolReply, { content: 'Done.' }, { content: 'Changed.' }, { content: 'Fresh.' }]);
  f.model.beginTurn();
  await f.generate([user('Draw a car')]);
  f.shapes.push({ id: 'wheel' });
  await f.generate([user('Draw a car'), { role: 'assistant', text: 'Drawing a wheel.', toolCalls: [call] }, { role: 'tool', callId: call.id, result: { id: 'wheel' }, error: false }]);
  f.model.beginTurn();
  await f.generate([user('Make the wheel bigger')]);
  const messages = f.requests[2].messages;
  assert.deepEqual(messages.slice(1).map(message => message.role), ['user', 'assistant', 'tool', 'assistant', 'user']);
  assert.match(messages[0].content, /Current scene.*wheel/);
  assert.equal(messages[3].tool_call_id, 'call-1');
  f.model.resetConversation();
  f.model.beginTurn();
  await f.generate([user('A house')]);
  assert.equal(f.requests[3].messages.length, 2);
});

test('interrupted tool batches leave no dangling tool calls in the next request', async () => {
  const f = fixture([toolReply, { content: 'Continuing.' }]);
  f.model.beginTurn();
  await f.generate([user('Draw a car')]);
  f.shapes.push({ id: 'partially-drawn-wheel' });
  f.model.beginTurn();
  await f.generate([user('Continue')]);
  assert.deepEqual(f.requests[1].messages.map(message => message.role), ['system', 'user', 'user']);
  assert.match(f.requests[1].messages[0].content, /partially-drawn-wheel/);
});

test('network failures can be retried with the previous request preserved', async () => {
  const f = fixture([new Error('Offline'), { content: 'Done.' }]);
  f.model.beginTurn();
  await assert.rejects(f.generate([user('Draw a car')]), /Offline/);
  f.model.beginTurn();
  await f.generate([user('Try again')]);
  assert.equal(f.requests[1].messages[1].content, 'Draw a car');
});
