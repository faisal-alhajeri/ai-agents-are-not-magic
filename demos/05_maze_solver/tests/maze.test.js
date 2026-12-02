import test from 'node:test';
import assert from 'node:assert/strict';
import { createMaze, observe, move, chooseDepthFirstMove } from '../maze.js';
import { createSearchModel, createLlmModel, toChatMessages } from '../models.js';

test('maze generation is reproducible and observations reveal only local paths', () => {
  const maze = createMaze(42);
  assert.deepEqual(maze, createMaze(42));
  assert.notDeepEqual(maze.cells, createMaze(43).cells);
  assert.deepEqual(Object.keys(observe(maze, maze.start)), ['position', 'openPaths', 'reachedGoal']);
  assert.throws(() => createMaze(42, 6));
  assert.throws(() => move(maze, maze.start, 'up'), /blocked/);
  assert.throws(() => move(maze, maze.start, 'diagonal'), /Direction/);
  assert.throws(() => move(maze, maze.start, 'toString'), /Direction/);
});

test('depth-first search solves 100 mazes using only observations within the turn budget', () => {
  for (let seed = 0; seed < 100; seed++) {
    const maze = createMaze(seed);
    let position = maze.start;
    const observations = [observe(maze, position)];
    let moves = 0;
    while (!observations.at(-1).reachedGoal && moves < 399) {
      const action = chooseDepthFirstMove(observations);
      assert.ok(action.direction, `No move at seed ${seed}`);
      position = move(maze, position, action.direction);
      observations.push(observe(maze, position));
      moves++;
    }
    assert.ok(observations.at(-1).reachedGoal, `Seed ${seed} exceeded turn budget`);
    assert.equal(chooseDepthFirstMove(observations).direction, undefined);
  }
});

test('search backtracks from a dead end and handles an unreachable exit', () => {
  const observations = [
    { position: { x: 1, y: 1 }, openPaths: ['right', 'down'], reachedGoal: false },
    { position: { x: 2, y: 1 }, openPaths: ['left'], reachedGoal: false },
  ];
  assert.equal(chooseDepthFirstMove(observations).direction, 'left');
  observations.push(observations[0]);
  assert.equal(chooseDepthFirstMove(observations).direction, 'down');
  assert.match(chooseDepthFirstMove([{ position: { x: 1, y: 1 }, openPaths: [], reachedGoal: false }]).text, /No exit/);
});

test('search adapter respects disabled tools and cancellation', async () => {
  const model = createSearchModel(() => {});
  const request = {
    messages: [{ role: 'user', text: JSON.stringify(observe(createMaze(42), { x: 1, y: 1 })) }],
    tools: [], signal: new AbortController().signal,
  };
  assert.match((await model.generate(request)).text, /Enable/);
  const result = await model.generate({ ...request, tools: [{ id: 'move' }] });
  assert.equal(result.toolCalls[0].toolId, 'move');
  await assert.rejects(model.generate({ ...request, signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('provider translation preserves tool call IDs, arguments and failures', () => {
  assert.deepEqual(toChatMessages([
    { role: 'system', text: 'Find the exit' },
    { role: 'assistant', text: '', toolCalls: [{ id: 'a', toolId: 'move', input: { direction: 'up' } }] },
    { role: 'tool', callId: 'a', error: true, result: 'Blocked' },
  ]), [
    { role: 'system', content: 'Find the exit' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: 'move', arguments: '{"direction":"up"}' } }] },
    { role: 'tool', tool_call_id: 'a', content: '{"error":true,"result":"Blocked"}' },
  ]);
});

test('LLM adapter sends only enabled tools, parses calls and records usage', async () => {
  const originalFetch = globalThis.fetch;
  const updates = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer local-test');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'test/model');
    assert.equal(body.tools[0].function.name, 'move');
    return new Response(JSON.stringify({
      choices: [{ message: { content: 'Go right.', tool_calls: [{ id: 'call-a', function: { name: 'move', arguments: '{"direction":"right"}' } }] } }],
      usage: { total_tokens: 123, cost: 0.001 },
    }));
  };
  try {
    const model = createLlmModel(() => ({ apiKey: 'local-test', model: 'test/model' }), update => updates.push(update));
    const result = await model.generate({ messages: [{ role: 'user', text: '{}' }], tools: [{ id: 'move', parameters: {} }], signal: new AbortController().signal });
    assert.deepEqual(result.toolCalls, [{ id: 'call-a', toolId: 'move', input: { direction: 'right' } }]);
    assert.equal(updates[0].apiCalls, 1);
    assert.equal(updates.at(-1).tokens, 123);
    assert.equal(updates.at(-1).cost, 0.001);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('LLM adapter surfaces provider errors', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'Invalid key' } }), { status: 401 });
  try {
    const model = createLlmModel(() => ({ apiKey: 'bad', model: 'test' }), () => {});
    await assert.rejects(model.generate({ messages: [], tools: [], signal: new AbortController().signal }), /Invalid key/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
