import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import httpx
from openai import OpenAI

import main
from memory import Conversation, Turn, load_conversations, save_conversation


class ConversationTests(unittest.TestCase):
    def test_missing_directory_has_no_conversations(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            self.assertEqual(load_conversations(Path(directory) / "missing"), [])

    def test_save_and_reload_all_turns(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "conversations" / "session.json"
            conversation = Conversation(turns=[Turn(user="My name is Ada", assistant="Hello Ada")])
            save_conversation(path, conversation)
            conversation.turns.append(Turn(user="I like tea", assistant="Noted"))
            save_conversation(path, conversation)
            self.assertEqual(load_conversations(path.parent), [conversation])
            self.assertEqual(len(list(path.parent.iterdir())), 1)

    def test_empty_conversation_is_not_saved(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "empty.json"
            save_conversation(path, Conversation())
            self.assertFalse(path.exists())

    def test_bad_files_are_skipped(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            (path / "bad.json").write_text('{"turns": "invalid"}')
            save_conversation(path / "good.json", Conversation(turns=[Turn(user="Hi", assistant="Hello")]))
            with redirect_stdout(io.StringIO()):
                self.assertEqual(len(load_conversations(path)), 1)

    def test_cli_loads_history_and_saves_before_interrupt(self) -> None:
        requests: list[httpx.Request] = []

        def respond(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            return httpx.Response(200, json={
                "id": "test", "object": "chat.completion", "created": 0, "model": "test",
                "choices": [{"index": 0, "message": {"role": "assistant", "content": "Hello Ada"},
                             "finish_reason": "stop"}],
            })

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            save_conversation(root / "conversations" / "past.json", Conversation(
                turns=[Turn(user="My name is Ada", assistant="Noted")]
            ))
            with OpenAI(api_key="test", http_client=httpx.Client(transport=httpx.MockTransport(respond))) as client:
                with (
                    patch.object(main, "__file__", str(root / "main.py")),
                    patch.object(main, "load_dotenv"),
                    patch.object(main, "OpenAI", return_value=client),
                    patch.dict(os.environ, {"OPENROUTER_API_KEY": "test"}, clear=True),
                    patch("builtins.input", side_effect=["Hello", KeyboardInterrupt]),
                    redirect_stdout(io.StringIO()),
                ):
                    main.main()
            self.assertEqual(len(load_conversations(root / "conversations")), 2)
            self.assertIn("My name is Ada", json.loads(requests[0].content)["messages"][1]["content"])

    def test_failed_request_is_not_saved(self) -> None:
        def respond(request: httpx.Request) -> httpx.Response:
            return httpx.Response(400, json={"error": {"message": "Bad request"}})

        with tempfile.TemporaryDirectory() as directory:
            with OpenAI(api_key="test", http_client=httpx.Client(transport=httpx.MockTransport(respond))) as client:
                with (
                    patch.object(main, "__file__", str(Path(directory) / "main.py")),
                    patch.object(main, "load_dotenv"),
                    patch.object(main, "OpenAI", return_value=client),
                    patch.dict(os.environ, {"OPENROUTER_API_KEY": "test"}, clear=True),
                    patch("builtins.input", side_effect=["Hello", "/quit"]),
                    redirect_stdout(io.StringIO()),
                ):
                    main.main()
            self.assertEqual(load_conversations(Path(directory) / "conversations"), [])


if __name__ == "__main__":
    unittest.main()
