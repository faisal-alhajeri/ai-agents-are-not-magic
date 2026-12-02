import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({ entryPoints: ['src/runtime.ts'], bundle: true, format: 'esm', platform: 'node', write: false });
const { runAgent } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

function options(generate, extra = {}) {
  return {
    model: { id: 'test', name: 'Test', generate }, input: 'go', maxTurns: 4,
    signal: new AbortController().signal, getTools: () => [],
    onThinking() {}, onText() {}, onResponse() {}, onTool() {}, ...extra,
  };
}

const tool = (id, execute) => ({ id, name: id, parameters: { type: 'object' }, execute });
const call = toolId => ({ id: `call-${toolId}`, toolId, input: {} });

test('runtime streams, executes a tool and supplies its result to the model', async () => {
  let turn = 0;
  const activity = [];
  const text = [];
  const result = await runAgent(options(async request => {
    if (turn++ === 0) {
      assert.deepEqual(request.tools.map(tool => tool.id), ['move']);
      request.onText('Moving');
      return { text: 'Moving', toolCalls: [call('move')] };
    }
    assert.deepEqual(request.messages.at(-1), { role: 'tool', callId: 'call-move', toolId: 'move', result: { position: 1 }, error: false });
    return { text: 'Done' };
  }, { getTools: () => [tool('move', () => ({ position: 1 }))], onTool: id => activity.push(id), onText: chunk => text.push(chunk) }));
  assert.equal(result, 'Done');
  assert.deepEqual(activity, ['move', null]);
  assert.deepEqual(text, ['Moving']);
});

test('unknown tools and tool failures produce error results', async () => {
  let turn = 0;
  await runAgent(options(async ({ messages }) => {
    if (turn++ === 0) return { text: '', toolCalls: [call('missing'), call('broken')] };
    assert.deepEqual(messages.filter(message => message.role === 'tool').map(message => [message.error, message.result]), [[true, 'Tool unavailable: missing'], [true, 'broken']]);
    return { text: 'Recovered' };
  }, { getTools: () => [tool('broken', () => { throw new Error('broken'); })] }));
});

test('disabling a tool prevents further calls and removes it from the next request', async () => {
  let enabled = true;
  let executed = 0;
  let turn = 0;
  await runAgent(options(async ({ tools }) => {
    if (turn++ === 0) return { text: '', toolCalls: [call('move'), { ...call('move'), id: 'second' }] };
    assert.deepEqual(tools, []);
    return { text: 'Done' };
  }, { getTools: () => enabled ? [tool('move', () => { executed++; enabled = false; return null; })] : [] }));
  assert.equal(executed, 1);
});

test('cancellation rejects pending generation and blocks late streaming', async () => {
  const controller = new AbortController();
  const text = [];
  let emit;
  let finish;
  const run = runAgent(options(({ onText }) => {
    emit = onText;
    return new Promise(resolve => { finish = resolve; });
  }, { signal: controller.signal, onText: chunk => text.push(chunk) }));
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  await assert.rejects(run, { name: 'AbortError' });
  emit('late');
  finish({ text: 'late' });
  assert.deepEqual(text, []);
});

test('already aborted runs never call the model', async () => {
  const controller = new AbortController();
  controller.abort();
  let called = false;
  await assert.rejects(runAgent(options(async () => { called = true; return { text: '' }; }, { signal: controller.signal })), { name: 'AbortError' });
  assert.equal(called, false);
});

test('cancellation reaches a pending tool and clears execution', async () => {
  const controller = new AbortController();
  let toolSignal;
  const run = runAgent(options(async () => ({ text: '', toolCalls: [call('wait')] }), {
    signal: controller.signal,
    getTools: () => [tool('wait', (_, { signal }) => { toolSignal = signal; return new Promise(() => {}); })],
  }));
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  await assert.rejects(run, { name: 'AbortError' });
  assert.equal(toolSignal.aborted, true);
});

test('provider failures and model turn limits reject', async () => {
  await assert.rejects(runAgent(options(async () => { throw new Error('Provider unavailable'); })), /Provider unavailable/);
  await assert.rejects(runAgent(options(async () => ({ text: '', toolCalls: [call('missing')] }), { maxTurns: 1 })), /maximum/);
});
