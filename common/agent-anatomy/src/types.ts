export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type ToolInput = Readonly<Record<string, JsonValue>>;

export interface ToolDefinition {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly parameters: ToolInput;
  readonly enabled?: boolean;
  execute(input: ToolInput, context: { readonly signal: AbortSignal }): JsonValue | Promise<JsonValue>;
}

export interface ToolState {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly enabled: boolean;
  readonly active: boolean;
}

export interface ToolCall {
  readonly id: string;
  readonly toolId: string;
  readonly input: ToolInput;
}

export type AgentMessage =
  | { readonly role: 'system' | 'user'; readonly text: string }
  | { readonly role: 'assistant'; readonly text: string; readonly toolCalls?: readonly ToolCall[] }
  | { readonly role: 'tool'; readonly callId: string; readonly toolId: string; readonly result: JsonValue; readonly error: boolean };

export interface ModelRequest {
  readonly messages: readonly AgentMessage[];
  readonly tools: readonly { readonly id: string; readonly name: string; readonly description?: string; readonly parameters: ToolInput }[];
  readonly signal: AbortSignal;
  readonly onText: (chunk: string) => void;
}

export interface ModelResponse {
  readonly text: string;
  readonly toolCalls?: readonly ToolCall[];
}

export interface ModelDefinition {
  generate(request: ModelRequest): Promise<ModelResponse>;
}

export interface AgentAnatomyOptions {
  readonly instructions?: string | (() => string);
  readonly rememberConversation?: boolean;
  readonly maxTokens?: number;
  readonly parallelToolCalls?: boolean;
  readonly onDecision?: (update: { apiCalls?: number; milliseconds?: number; tokens?: number; cost?: number | null }) => void;
  readonly maxTurns?: number;
  readonly tools?: readonly ToolDefinition[];
  readonly playground?: Node;
}

export interface AgentAnatomy {
  readonly element: HTMLElement;
  readonly playground: HTMLElement;
  checkConnection(): boolean;
  run(input: string): Promise<string>;
  stop(): void;
  addTool(tool: ToolDefinition): void;
  removeTool(id: string): void;
  setToolEnabled(id: string, enabled: boolean): void;
  getTools(): ToolState[];
  getEnabledTools(): ToolState[];
  setModel(id: string): void;
  getModel(): string;
  setPlayground(content: Node | null): void;
  reset(): void;
  destroy(): void;
}
