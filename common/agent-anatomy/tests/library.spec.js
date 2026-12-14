import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('agent-anatomy.openrouter-api-key', 'test-key');
    window.mockCompletion = async ({ tools, messages }) => {
      if (!tools.some(tool => tool.id === 'move')) return { text: 'The move tool is disabled.' };
      const moves = messages.filter(message => message.role === 'tool').length;
      if (moves === 4) return { text: 'The player reached the goal.' };
      return { text: 'Moving', toolCalls: [{ id: `move-${moves}`, toolId: 'move', input: { direction: 'right' } }] };
    };
    window.fetch = async (url, options) => {
      if (url === 'https://openrouter.ai/api/v1/models') return Response.json({ data: [{ id: 'openai/gpt-4.1' }] });
      if (url !== 'https://openrouter.ai/api/v1/chat/completions') throw new Error(`Unexpected URL: ${url}`);
      const body = JSON.parse(options.body);
      const result = await window.mockCompletion({
        ...body, signal: options.signal, tools: (body.tools ?? []).map(tool => ({ id: tool.function.name })),
      });
      return Response.json({ choices: [{ message: {
        content: result.text, tool_calls: result.toolCalls?.map(call => ({ id: call.id, function: { name: call.toolId, arguments: JSON.stringify(call.input) } })),
      } }] });
    };
  });
  await page.goto('/example/');
});

test('validates model additions, persists them and lets users clear the key', async ({ page }) => {
  const model = page.locator('.aa-model');
  await page.getByText('Add model', { exact: true }).click();
  const input = page.getByLabel('OpenRouter model ID');
  for (const id of ['depth first', 'fake/model']) {
    await input.fill(id);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText(/Model not found/)).toBeVisible();
    await expect(model.locator('option')).toHaveCount(2);
  }
  await input.fill('openai/gpt-4.1');
  await input.press('Enter');
  await expect(model).toHaveValue('openai/gpt-4.1');
  await page.reload();
  await model.selectOption('openai/gpt-4.1');
  await page.locator('.aa-key summary').click();
  const key = page.getByLabel('OpenRouter API key');
  await key.fill('');
  await page.getByRole('button', { name: 'Run agent' }).click();
  await expect(key).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('agent-anatomy.openrouter-api-key'))).toBeNull();
  await key.fill('replacement');
  expect(await page.evaluate(() => localStorage.getItem('agent-anatomy.openrouter-api-key'))).toBe('replacement');
});

test('library runs the model and tools and updates every panel', async ({ page }) => {
  for (const name of ['LLM', 'Agent', 'Tools', 'Playground']) await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Model' }).selectOption('openai/gpt-4.1-mini');
  await page.getByRole('button', { name: 'Run agent' }).click();
  await expect(page.getByRole('combobox', { name: 'Model' })).toBeDisabled();
  await expect(page.getByText('Thinking', { exact: true })).toBeVisible();
  await expect(page.locator('.aa-agent')).toHaveAttribute('data-active', 'false');
  await expect(page.locator('.aa-agent .aa-status')).toHaveText('Waiting');
  await expect(page.locator('.aa-tool[data-active="true"]')).toContainText('move');
  await expect(page.locator('.aa-response')).toHaveText('The player reached the goal.', { timeout: 15000 });
  await expect(page.locator('.cell').nth(4)).toHaveAttribute('data-player', 'true');
  await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Model' })).toBeEnabled();
  await expect(page.locator('.aa-tool[data-active="true"]')).toHaveCount(0);
});

test('tool toggles control actual model availability and retain focus', async ({ page }) => {
  const toggle = page.getByRole('switch', { name: 'Enable move', exact: true });
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeFocused();
  await page.getByRole('button', { name: 'Run agent' }).click();
  await expect(page.locator('.aa-response')).toContainText('The move tool is disabled.', { timeout: 10000 });
  await expect(page.locator('.cell').first()).toHaveAttribute('data-player', 'true');
});

test('model selection changes subsequent runs and state setters are not public', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { createAgentAnatomy } = await import('/dist/index.js');
    const host = document.createElement('div');
    document.body.append(host);
    window.mockCompletion = ({ model }) => ({ text: model === 'openai/gpt-4o-mini' ? '<a>' : '<b>' });
    const ui = createAgentAnatomy(host);
    const first = await ui.run('hello');
    host.querySelector('select').value = 'openai/gpt-4.1-mini';
    host.querySelector('select').dispatchEvent(new Event('change'));
    const second = await ui.run('hello');
    const selected = ui.getModel();
    let invalid = false;
    try { ui.setModel('missing'); } catch { invalid = true; }
    const safe = !host.querySelector('b') && host.querySelector('.aa-response').textContent === '<b>';
    const noSetters = ['setLLMThinking', 'setLLMResponse', 'appendLLMResponse', 'setAgentState', 'setActiveTool'].every(key => !(key in ui));
    ui.destroy();
    return { first, second, selected, invalid, safe, noSetters };
  });
  expect(result).toEqual({ first: '<a>', second: '<b>', selected: 'openai/gpt-4.1-mini', invalid: true, safe: true, noSetters: true });
});

test('disabled and unknown tools cannot execute; tool errors return to model', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { createAgentAnatomy } = await import('/dist/index.js');
    let executed = 0;
    let offered;
    let received;
    let turn = 0;
    window.mockCompletion = ({ messages, tools }) => {
        if (turn++ === 0) {
          offered = tools.map(tool => tool.id);
          return { text: 'Calling', toolCalls: ['disabled', 'unknown', 'broken'].map(toolId => ({ id: toolId, toolId, input: {} })) };
        }
        received = messages.filter(message => message.role === 'tool').map(message => JSON.parse(message.content));
        return { text: 'Recovered' };
    };
    const ui = createAgentAnatomy(document.body, {
      tools: [
        { id: 'disabled', name: 'Disabled', enabled: false, parameters: {}, execute() { executed++; return null; } },
        { id: 'broken', name: 'Broken', parameters: {}, execute() { throw new Error('Tool failed'); } },
      ],
    });
    const answer = await ui.run('go');
    const active = ui.getTools().some(tool => tool.active);
    ui.destroy();
    return { executed, offered, received, answer, active };
  });
  expect(result.executed).toBe(0);
  expect(result.offered).toEqual(['broken']);
  expect(result.received.map(message => message.error)).toEqual([true, true, true]);
  expect(result.received[2].result).toBe('Tool failed');
  expect(result.answer).toBe('Recovered');
  expect(result.active).toBe(false);
});

test('stopping releases a pending model and ignores late responses', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { createAgentAnatomy } = await import('/dist/index.js');
    let finish;
    let signal;
    const ui = createAgentAnatomy(document.body);
    window.mockCompletion = request => {
      signal = request.signal;
      return new Promise(resolve => { finish = resolve; });
    };
    const run = ui.run('go').catch(error => error.name);
    while (!signal) await new Promise(resolve => setTimeout(resolve, 5));
    let blocked = 0;
    for (const action of [() => ui.setModel(ui.getModel()), () => ui.reset(), () => ui.addTool({ id: 'x', name: 'X', parameters: {}, execute: () => null })]) {
      try { action(); } catch { blocked++; }
    }
    const concurrent = await ui.run('again').catch(error => error.message);
    ui.stop();
    const error = await run;
    ui.reset();
    finish({ text: 'late' });
    await new Promise(resolve => setTimeout(resolve, 0));
    const empty = ui.element.querySelector('.aa-response').textContent === '';
    const enabled = !ui.element.querySelector('select').disabled;
    ui.destroy();
    return { blocked, concurrent, error, empty, enabled, aborted: signal.aborted };
  });
  expect(result).toMatchObject({ blocked: 3, error: 'AbortError', empty: true, enabled: true, aborted: true });
  expect(result.concurrent).toContain('already active');
});

test('model failures and turn limits clear activity', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { createAgentAnatomy } = await import('/dist/index.js');
    const outcomes = [];
    for (const fail of [true, false]) {
      const ui = createAgentAnatomy(document.body, { maxTurns: 1 });
      window.mockCompletion = () => {
        if (fail) throw new Error('Provider unavailable');
        return { text: '', toolCalls: [{ id: '1', toolId: 'missing', input: {} }] };
      };
      const error = await ui.run('go').catch(error => error.message);
      outcomes.push({ error, status: ui.element.querySelector('.aa-agent .aa-status').textContent, thinking: ui.element.querySelector('.aa-llm').dataset.active });
      ui.destroy();
    }
    return outcomes;
  });
  expect(result[0]).toEqual({ error: 'Provider unavailable', status: 'Failed', thinking: 'false' });
  expect(result[1].error).toContain('maximum');
  expect(result[1].status).toBe('Failed');
});

test('availability changes during a tool affect the next model turn', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { createAgentAnatomy } = await import('/dist/index.js');
    let release;
    let turn = 0;
    let offered;
    window.mockCompletion = ({ tools }) => {
      if (turn++ === 0) return { text: '', toolCalls: [{ id: '1', toolId: 'wait', input: {} }, { id: '2', toolId: 'wait', input: {} }] };
      offered = tools;
      return { text: 'Done' };
    };
    const ui = createAgentAnatomy(document.body, {
      tools: [{ id: 'wait', name: 'Wait', parameters: {}, execute: () => new Promise(resolve => { release = resolve; }) }],
    });
    const run = ui.run('go');
    while (!release) await new Promise(resolve => setTimeout(resolve, 0));
    ui.setToolEnabled('wait', false);
    const running = ui.getTools()[0].active;
    release(null);
    await run;
    ui.destroy();
    return { offered, running };
  });
  expect(result).toEqual({ offered: [], running: true });
});

test('registration, snapshots, playground and lifecycle remain isolated', async ({ page }) => {
  await page.addScriptTag({ url: '/dist/agent-anatomy.global.js' });
  expect(await page.evaluate(async () => {
    const { createAgentAnatomy } = window.AgentAnatomy;
    window.mockCompletion = () => ({ text: 'Only A' });
    const options = {};
    const a = createAgentAnatomy(document.body, options);
    const b = createAgentAnatomy(document.body, options);
    a.addTool({ id: 'test', name: '<img src=x>', parameters: {}, execute: () => null });
    const snapshot = a.getTools();
    snapshot[0].enabled = false;
    const isolated = a.getTools()[0].enabled && b.getTools().length === 0;
    let errors = 0;
    for (const action of [() => a.removeTool('missing'), () => a.addTool({ id: 'test', name: 'Duplicate', parameters: {}, execute: () => null })]) {
      try { action(); } catch { errors++; }
    }
    const node = document.createElement('button');
    a.setPlayground(node);
    a.setToolEnabled('test', false);
    await a.run('hello');
    a.reset();
    const preserved = a.playground.firstChild === node && !a.getTools()[0].enabled;
    const safe = !a.element.querySelector('img');
    a.removeTool('test');
    a.destroy();
    a.destroy();
    try { a.getModel(); } catch { errors++; }
    const remains = b.element.isConnected && !b.element.textContent.includes('Only A');
    b.destroy();
    return isolated && preserved && safe && remains && errors === 3;
  })).toBe(true);
});

test('destroy aborts a pending tool without subsequent UI updates', async ({ page }) => {
  expect(await page.evaluate(async () => {
    const { createAgentAnatomy } = await import('/dist/index.js');
    let signal;
    window.mockCompletion = () => ({ text: '', toolCalls: [{ id: '1', toolId: 'wait', input: {} }] });
    const ui = createAgentAnatomy(document.body, {
      tools: [{ id: 'wait', name: 'Wait', parameters: {}, execute(_, context) { signal = context.signal; return new Promise(() => {}); } }],
    });
    const run = ui.run('go').catch(error => error.name);
    while (!signal) await new Promise(resolve => setTimeout(resolve, 0));
    ui.destroy();
    return await run === 'AbortError' && signal.aborted && !ui.element.isConnected;
  })).toBe(true);
});

test('fits a narrow viewport and respects reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Run agent' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.locator('.aa-status').first().evaluate(el => getComputedStyle(el, '::before').animationName)).toBe('none');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
});
