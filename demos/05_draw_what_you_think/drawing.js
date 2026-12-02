export const CANVAS = Object.freeze({ width: 900, height: 600 });

export function applyDrawingTool(shapes, tool, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Provide a shape object.');
  const fields = tool === 'remove_element' ? ['id'] : tool === 'draw_circle'
    ? ['id', 'x', 'y', 'radius', 'strokeWidth', 'stroke', 'fill', 'filled']
    : tool === 'draw_rectangle' ? ['id', 'x', 'y', 'width', 'height', 'strokeWidth', 'stroke', 'fill', 'filled'] : null;
  if (!fields) throw new Error(`Unknown drawing tool: ${tool}`);
  if (Object.keys(input).length !== fields.length || fields.some(field => !Object.hasOwn(input, field))) throw new Error(`Provide exactly: ${fields.join(', ')}.`);
  if (typeof input.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(input.id)) throw new Error('Use a descriptive ID containing 1–80 letters, numbers, underscores, or hyphens.');
  const existing = shapes.findIndex(shape => shape.id === input.id);
  if (tool === 'remove_element') {
    if (existing === -1) throw new Error(`No element with ID ${input.id}.`);
    return shapes.filter(shape => shape.id !== input.id);
  }
  if (existing !== -1) throw new Error(`ID ${input.id} already exists. Remove it before replacing it.`);
  for (const field of fields.filter(field => ['x', 'y', 'width', 'height', 'radius', 'strokeWidth'].includes(field))) {
    if (typeof input[field] !== 'number' || !Number.isFinite(input[field])) throw new Error(`${field} must be a finite number.`);
  }
  if (typeof input.filled !== 'boolean') throw new Error('filled must be true or false.');
  for (const field of ['stroke', 'fill']) {
    if (typeof input[field] !== 'string' || !/^#[0-9a-f]{6}$/i.test(input[field])) throw new Error(`${field} must be a six-digit hex color, such as #224466.`);
  }
  if (input.strokeWidth < 0 || input.strokeWidth > 40) throw new Error('strokeWidth must be between 0 and 40.');
  const circle = tool === 'draw_circle';
  if (circle && input.radius <= 0) throw new Error('radius must be positive.');
  if (!circle && (input.width <= 0 || input.height <= 0)) throw new Error('width and height must be positive.');
  const left = circle ? input.x - input.radius : input.x;
  const top = circle ? input.y - input.radius : input.y;
  const right = circle ? input.x + input.radius : input.x + input.width;
  const bottom = circle ? input.y + input.radius : input.y + input.height;
  if (left < 0 || top < 0 || right > CANVAS.width || bottom > CANVAS.height) throw new Error('Keep shape geometry inside the 900 × 600 canvas.');
  return [...shapes, { ...input, type: circle ? 'circle' : 'rectangle' }];
}

export function renderDrawing(canvas, shapes) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const shape of shapes) {
    context.beginPath();
    if (shape.type === 'circle') context.arc(shape.x, shape.y, shape.radius, 0, Math.PI * 2);
    else context.rect(shape.x, shape.y, shape.width, shape.height);
    context.fillStyle = shape.fill;
    context.strokeStyle = shape.stroke;
    context.lineWidth = shape.strokeWidth;
    if (shape.filled) context.fill();
    if (shape.strokeWidth > 0) context.stroke();
  }
}

export function createDrawingTools(execute) {
  const shared = {
    id: { type: 'string', description: 'Unique descriptive ID, e.g. car-left-wheel.' },
    x: { type: 'number' }, y: { type: 'number' },
    strokeWidth: { type: 'number', minimum: 0, maximum: 40 },
    stroke: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
    fill: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
    filled: { type: 'boolean' },
  };
  return [
    ['draw_circle', 'Draw circle', 'Add a circle. x/y are its center. Shapes are layered in creation order.', { ...shared, radius: { type: 'number', exclusiveMinimum: 0 } }],
    ['draw_rectangle', 'Draw rectangle', 'Add a rectangle. x/y are its top-left corner. Shapes are layered in creation order.', { ...shared, width: { type: 'number', exclusiveMinimum: 0 }, height: { type: 'number', exclusiveMinimum: 0 } }],
    ['remove_element', 'Remove element', 'Remove a shape by its exact ID. To edit, remove then redraw; the replacement becomes the top layer.', { id: shared.id }],
  ].map(([id, name, description, properties]) => ({
    id, name, description,
    parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
    execute: (input, context) => execute(id, input, context),
  }));
}
