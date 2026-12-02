import json
from contextlib import AsyncExitStack
from dataclasses import dataclass, field
from datetime import timedelta

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from openai.types.chat import ChatCompletionToolParam


@dataclass(frozen=True)
class ToolBinding:
    session: ClientSession
    name: str


@dataclass
class ToolCatalog:
    tools: list[ChatCompletionToolParam] = field(default_factory=list)
    bindings: dict[str, ToolBinding] = field(default_factory=dict)

    async def add_server(
        self, name: str, server: StdioServerParameters, stack: AsyncExitStack
    ) -> None:
        read, write = await stack.enter_async_context(stdio_client(server))
        session = await stack.enter_async_context(
            ClientSession(read, write, read_timeout_seconds=timedelta(seconds=120))
        )
        await session.initialize()

        cursor = None
        while True:
            result = await session.list_tools(cursor=cursor)
            for tool in result.tools:
                tool_name = f"{name}__{tool.name}"
                self.tools.append(
                    {
                        "type": "function",
                        "function": {
                            "name": tool_name,
                            "description": tool.description or tool.name,
                            "parameters": tool.inputSchema,
                        },
                    }
                )
                self.bindings[tool_name] = ToolBinding(session, tool.name)
            cursor = result.nextCursor
            if not cursor:
                return

    async def execute_tool(self, name: str, arguments: str) -> str:
        binding = self.bindings.get(name)
        if binding is None:
            return f"Tool error: unknown tool '{name}'."

        try:
            parameters = json.loads(arguments)
        except json.JSONDecodeError:
            return "Tool error: arguments must be valid JSON."
        if not isinstance(parameters, dict):
            return "Tool error: arguments must be a JSON object."

        try:
            result = await binding.session.call_tool(binding.name, arguments=parameters)
        except Exception as error:
            return f"Tool error: {error}"

        return result.model_dump_json(exclude_none=True)
