import copy
import io
import unittest
from contextlib import redirect_stdout
from typing import cast
from unittest.mock import MagicMock, patch

from openai import APIConnectionError, OpenAI
from openai.types.chat import ChatCompletion, ChatCompletionMessageParam
import httpx

from main import MAX_TOOL_ROUNDS, main, run_turn
from tools import delegate_task, execute_tool


class DelegationTests(unittest.TestCase):
    def test_subagents_have_fresh_context_and_no_tools(self) -> None:
        client = MagicMock()
        requests = []

        def respond(**kwargs: object) -> ChatCompletion:
            requests.append(copy.deepcopy(kwargs))
            return completion("A focused answer")

        client.chat.completions.create.side_effect = respond
        for task in ["Analyze SQLite", "Analyze PostgreSQL"]:
            self.assertEqual(delegate_task(cast(OpenAI, client), "worker", task), "A focused answer")

        self.assertEqual([request["messages"][1]["content"] for request in requests], ["Analyze SQLite", "Analyze PostgreSQL"])
        for request in requests:
            self.assertEqual(len(request["messages"]), 2)
            self.assertEqual(request["model"], "worker")
            self.assertNotIn("tools", request)

    def test_main_receives_result_and_finishes(self) -> None:
        client = MagicMock()
        client.chat.completions.create.side_effect = [
            completion(None, delegate=True), completion("Worker result"), completion("Combined answer")
        ]
        messages: list[ChatCompletionMessageParam] = [{"role": "user", "content": "Compare databases"}]
        with redirect_stdout(io.StringIO()):
            answer = run_turn(cast(OpenAI, client), "leader", "worker", messages)

        self.assertEqual(answer, "Combined answer")
        self.assertEqual(messages[2], {"role": "tool", "tool_call_id": "call_1", "content": "Worker result"})
        self.assertEqual(client.chat.completions.create.call_args_list[1].kwargs["model"], "worker")

    def test_invalid_tool_inputs_do_not_call_model(self) -> None:
        client = MagicMock()
        cases = [
            ("unknown", '{}'),
            ("delegate_task", '{'),
            ("delegate_task", '[]'),
            ("delegate_task", '{"task": ""}'),
            ("delegate_task", '{"task": 42}'),
            ("delegate_task", '{"task": "work", "extra": true}'),
        ]
        for name, arguments in cases:
            with self.subTest(arguments=arguments):
                self.assertTrue(execute_tool(cast(OpenAI, client), "worker", name, arguments).startswith("Tool error:"))
        client.chat.completions.create.assert_not_called()

    def test_subagent_failure_returns_tool_result(self) -> None:
        client = MagicMock()
        client.chat.completions.create.side_effect = APIConnectionError(request=httpx.Request("POST", "https://example.com"))
        result = execute_tool(cast(OpenAI, client), "worker", "delegate_task", '{"task": "work"}')
        self.assertTrue(result.startswith("Subagent request failed:"))

    def test_round_limit_requests_final_answer_without_more_tools(self) -> None:
        client = MagicMock()
        client.chat.completions.create.side_effect = [
            response
            for _ in range(MAX_TOOL_ROUNDS)
            for response in [completion(None, delegate=True), completion("Worker result")]
        ] + [completion("Final answer")]
        with redirect_stdout(io.StringIO()):
            self.assertEqual(run_turn(cast(OpenAI, client), "leader", "worker", []), "Final answer")
        self.assertEqual(client.chat.completions.create.call_args.kwargs["tool_choice"], "none")

    def test_quit_does_not_call_model(self) -> None:
        with patch.dict("os.environ", {"OPENROUTER_API_KEY": "test"}), patch("builtins.input", return_value="/quit"), patch("main.OpenAI") as client, redirect_stdout(io.StringIO()):
            main()
        client.return_value.chat.completions.create.assert_not_called()


def completion(content: str | None, delegate: bool = False) -> ChatCompletion:
    return ChatCompletion.model_validate({
        "id": "test",
        "object": "chat.completion",
        "created": 0,
        "model": "test",
        "choices": [{
            "index": 0,
            "finish_reason": "tool_calls" if delegate else "stop",
            "message": {
                "role": "assistant",
                "content": content,
                "tool_calls": [{
                    "id": "call_1",
                    "type": "function",
                    "function": {"name": "delegate_task", "arguments": '{"task": "Analyze SQLite"}'},
                }] if delegate else None,
            },
        }],
    })


if __name__ == "__main__":
    unittest.main()
