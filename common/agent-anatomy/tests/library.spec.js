import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/demos/06_agent_anatomy/');
});

test('example shows panels, thinking, response and tool activity', async ({ page }) => {
  for (const name of ['LLM', 'Agent', 'Tools', 'Playground']) await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Think', exact: true }).click();
  await expect(page.getByText('Thinking', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Show response' }).click();
  await expect(page.locator('.aa-response')).toContainText('The goal is to the right');
  await page.getByRole('button', { name: 'Call move' }).click();
  await expect(page.locator('.aa-tool[data-active="true"]')).toContainText('move');
  await expect(page.locator('.cell').nth(1)).toHaveAttribute('data-player', 'true');
});

test('keyboard toggles remove tools from availability and retain focus', async ({ page }) => {
  const toggle = page.getByRole('switch', { name: 'Enable move', exact: true });
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeFocused();
  await expect(page.getByRole('button', { name: 'Call move' })).toBeDisabled();
});

test('public API supports lifecycle, snapshots, validation and safe text', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { createAgentAnatomy } = await import('/common/agent-anatomy/dist/index.js');
    const host = document.createElement('div');
    document.body.append(host);
    const events = [];
    const ui = createAgentAnatomy(host, { onToolsChange: tools => events.push(tools) });
    ui.addTool({ id: 'test', name: '<img src=x>', description: 'Test tool' });
    ui.setActiveTool('test');
    ui.setToolEnabled('test', false);
    const disabled = ui.getTools()[0];
    const snapshot = ui.getTools();
    snapshot[0].enabled = true;
    const isolated = !ui.getTools()[0].enabled;
    let errors = 0;
    for (const action of [() => ui.setActiveTool('test'), () => ui.addTool({ id: 'test', name: 'Duplicate' }), () => ui.removeTool('missing')]) {
      try { action(); } catch { errors++; }
    }
    ui.setLLMResponse('<script>bad</script>');
    ui.appendLLMResponse(' streamed');
    const safe = !host.querySelector('img, script') && host.querySelector('.aa-response').textContent.endsWith(' streamed');
    const content = document.createElement('button');
    ui.setPlayground(content);
    const mounted = ui.playground.firstChild === content;
    ui.reset();
    const preserved = !ui.getTools()[0].enabled && ui.playground.firstChild === content;
    ui.removeTool('test');
    const empty = ui.getTools().length === 0;
    ui.destroy();
    ui.destroy();
    try { ui.setLLMThinking(true); } catch { errors++; }
    return { disabled, isolated, errors, safe, mounted, preserved, empty, removed: host.children.length === 0, events: events.length };
  });
  expect(result).toMatchObject({ disabled: { enabled: false, active: false }, isolated: true, errors: 4, safe: true, mounted: true, preserved: true, empty: true, removed: true, events: 5 });
});

test('browser script exposes the same API and instances stay isolated', async ({ page }) => {
  await page.addScriptTag({ url: '/common/agent-anatomy/dist/agent-anatomy.global.js' });
  expect(await page.evaluate(() => {
    const a = window.AgentAnatomy.createAgentAnatomy(document.body);
    const b = window.AgentAnatomy.createAgentAnatomy(document.body);
    a.setLLMResponse('Only A');
    const isolated = !b.element.textContent.includes('Only A');
    a.destroy();
    const remains = b.element.isConnected;
    b.destroy();
    return isolated && remains;
  })).toBe(true);
});

test('fits a narrow viewport and respects reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Think', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.locator('.aa-status').first().evaluate(el => getComputedStyle(el, '::before').animationName)).toBe('none');
});
