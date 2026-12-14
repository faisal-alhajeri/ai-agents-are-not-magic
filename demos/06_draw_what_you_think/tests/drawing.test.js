import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDrawingTool, createDrawingTools, renderDrawing } from '../drawing.js';

const wheel = { id: 'left-wheel', x: 100, y: 200, radius: 30, strokeWidth: 2, stroke: '#112233', fill: '#334455', filled: true };
const road = { id: 'road', x: 0, y: 200, width: 900, height: 100, sides: 4, strokeWidth: 0, stroke: '#112233', fill: '#334455', filled: false };

test('creates, removes, and replaces named shapes without mutating the scene', () => {
  const original = [];
  const first = applyDrawingTool(original, 'draw_polygon', road);
  const second = applyDrawingTool(first, 'draw_circle', wheel);
  const removed = applyDrawingTool(second, 'remove_element', { id: wheel.id });
  const edited = applyDrawingTool(removed, 'draw_circle', { ...wheel, radius: 40 });
  assert.deepEqual(original, []);
  assert.equal(first.length, 1);
  assert.equal(first[0].type, 'polygon');
  assert.equal(second[1].radius, 30);
  assert.equal(edited[1].radius, 40);
  assert.deepEqual(edited[0], second[0]);
});

test('rejects invalid geometry, duplicate IDs, unknown tools and invalid styles', () => {
  for (const patch of [{ radius: -1 }, { x: 0 }, { x: NaN }, { x: '100' }, { y: 600 }, { strokeWidth: 41 }, { filled: 'yes' }, { fill: 'red' }, { id: '<script>' }, { unexpected: true }]) {
    assert.throws(() => applyDrawingTool([], 'draw_circle', { ...wheel, ...patch }));
  }
  assert.throws(() => applyDrawingTool([], 'draw_circle', null));
  assert.throws(() => applyDrawingTool([], 'unknown', wheel));
  assert.throws(() => applyDrawingTool([], 'remove_element', { id: 'missing' }));
  assert.throws(() => applyDrawingTool(applyDrawingTool([], 'draw_circle', wheel), 'draw_circle', wheel));
  for (const patch of [{ width: 0 }, { height: -1 }, { x: -1 }, { y: 550 }, { sides: 2 }, { sides: 3.5 }, { sides: '4' }, { sides: NaN }, { sides: Infinity }, { sides: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.throws(() => applyDrawingTool([], 'draw_polygon', { ...road, ...patch }));
  }
  assert.throws(() => applyDrawingTool([], 'draw_rectangle', road));
});

test('tool schemas match validated inputs and execute through the supplied handler', () => {
  const calls = [];
  const tools = createDrawingTools((...args) => calls.push(args));
  assert.equal(tools.length, 3);
  for (const tool of tools) assert.deepEqual(tool.parameters.required, Object.keys(tool.parameters.properties));
  assert.equal(tools[1].id, 'draw_polygon');
  assert.deepEqual(tools[1].parameters.properties.sides, { type: 'integer', minimum: 3 });
  tools[1].execute(road, { signal: 'signal' });
  assert.deepEqual(calls.pop(), ['draw_polygon', road, { signal: 'signal' }]);
  tools[0].execute(wheel, { signal: 'signal' });
  assert.deepEqual(calls[0], ['draw_circle', wheel, { signal: 'signal' }]);
});

test('polygons render the requested number of sides within their bounding box', () => {
  for (const sides of [3, 4, 5, 6, 12]) {
    const calls = [];
    const context = new Proxy({}, { get: (_, key) => (...args) => calls.push([key, ...args]), set: () => true });
    const polygon = { ...road, x: 20, y: 30, width: 200, height: 100, sides };
    const shapes = applyDrawingTool([], 'draw_polygon', polygon);
    renderDrawing({ width: 900, height: 600, getContext: () => context }, shapes);
    const vertices = calls.filter(([method]) => method === 'moveTo' || method === 'lineTo');
    assert.equal(vertices.length, sides);
    assert.equal(calls.filter(([method]) => method === 'closePath').length, 1);
    assert.equal(Math.min(...vertices.map(([, x]) => x)), 20);
    assert.equal(Math.max(...vertices.map(([, x]) => x)), 220);
    assert.equal(Math.min(...vertices.map(([, , y]) => y)), 30);
    assert.equal(Math.max(...vertices.map(([, , y]) => y)), 130);
    if (sides === 4) {
      for (const [, x, y] of vertices) {
        assert.ok(Math.min(Math.abs(x - 20), Math.abs(x - 220)) < 1e-10);
        assert.ok(Math.min(Math.abs(y - 30), Math.abs(y - 130)) < 1e-10);
      }
    }
  }
});

test('canvas renders in layer order, honors fill and does not stroke at width zero', () => {
  const calls = [];
  const context = new Proxy({}, { get: (_, key) => (...args) => calls.push([key, ...args]), set: () => true });
  const shapes = applyDrawingTool(applyDrawingTool([], 'draw_polygon', road), 'draw_circle', wheel);
  renderDrawing({ width: 900, height: 600, getContext: () => context }, shapes);
  assert.equal(calls.filter(call => call[0] === 'fill').length, 1);
  assert.equal(calls.filter(call => call[0] === 'stroke').length, 1);
  assert.ok(calls.findIndex(call => call[0] === 'closePath') < calls.findIndex(call => call[0] === 'arc'));
});
