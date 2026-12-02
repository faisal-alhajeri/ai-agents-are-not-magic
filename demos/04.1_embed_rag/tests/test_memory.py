import io
import json
import math
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import httpx
import lancedb
from openai import OpenAI
from pydantic import ValidationError

import main
from memory import Turn, embed_texts, extract_memories, retrieve_memories, save_memories


class MemoryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.database = lancedb.connect(self.directory.name)
        self.requests: list[httpx.Request] = []
        self.extraction = '{"memories": ["The user likes coffee", "The user writes Python"]}'
        self.client = OpenAI(
            api_key="test",
            http_client=httpx.Client(transport=httpx.MockTransport(self.respond)),
        )
        self.addCleanup(self.client.close)

    def respond(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        body = json.loads(request.content)
        if request.url.path.endswith("/embeddings"):
            vectors = [
                {"index": index, "object": "embedding",
                 "embedding": [1.0, 0.0, 0.0] if "coffee" in text else [0.0, 1.0, 0.0]}
                for index, text in enumerate(body["input"])
            ]
            return httpx.Response(200, json={"object": "list", "model": "test", "data": vectors})

        content = self.extraction if "response_format" in body else "Hello"
        return httpx.Response(200, json={
            "id": "test", "object": "chat.completion", "created": 0, "model": "test",
            "choices": [{"index": 0, "message": {"role": "assistant", "content": content},
                         "finish_reason": "stop"}],
        })

    def test_empty_database_skips_embedding_request(self) -> None:
        self.assertEqual(retrieve_memories(self.client, self.database, "embedding", "Hello"), [])
        self.assertEqual(self.requests, [])

    def test_save_reopen_and_retrieve_nearest_memory(self) -> None:
        count = save_memories(self.client, self.database, "chat", "embedding", [
            Turn(user="I like coffee and write Python", assistant="Noted")
        ])
        self.assertEqual(count, 2)
        reopened = lancedb.connect(self.directory.name)
        memories = retrieve_memories(self.client, reopened, "embedding", "Which coffee?", limit=1)
        self.assertEqual(memories, ["The user likes coffee"])

    def test_retrieval_filters_unrelated_memories(self) -> None:
        save_memories(self.client, self.database, "chat", "embedding", [
            Turn(user="I like coffee and write Python", assistant="Noted")
        ])
        memories = retrieve_memories(self.client, self.database, "embedding", "coffee")
        self.assertEqual(memories, ["The user likes coffee"])

    def test_default_threshold_accepts_name_match_below_point_three(self) -> None:
        self.extraction = '{"memories": ["The user likes coffee", "The user\'s name is Faisal"]}'
        save_memories(self.client, self.database, "chat", "embedding", [
            Turn(user="My name is Faisal and I like coffee", assistant="Noted")
        ])
        query_vector = [0.1, 0.2976, math.sqrt(1 - 0.1 ** 2 - 0.2976 ** 2)]
        with patch("memory.embed_texts", return_value=[query_vector]):
            memories = retrieve_memories(self.client, self.database, "embedding", "what is my name")
        self.assertEqual(memories, ["The user's name is Faisal"])

    def test_retrieval_can_return_no_relevant_memories(self) -> None:
        self.extraction = '{"memories": ["The user likes coffee"]}'
        save_memories(self.client, self.database, "chat", "embedding", [
            Turn(user="I like coffee", assistant="Noted")
        ])
        memories = retrieve_memories(self.client, self.database, "embedding", "Python")
        self.assertEqual(memories, [])

    def test_retrieval_defaults_to_at_most_fifteen_relevant_memories(self) -> None:
        self.extraction = json.dumps({"memories": [f"coffee preference {index}" for index in range(20)]})
        save_memories(self.client, self.database, "chat", "embedding", [
            Turn(user="I like coffee", assistant="Noted")
        ])
        memories = retrieve_memories(self.client, self.database, "embedding", "coffee")
        self.assertEqual(len(memories), 15)

    def test_similarity_threshold_can_be_changed(self) -> None:
        save_memories(self.client, self.database, "chat", "embedding", [
            Turn(user="I like coffee and write Python", assistant="Noted")
        ])
        memories = retrieve_memories(
            self.client, self.database, "embedding", "coffee", min_similarity=0.0
        )
        self.assertEqual(len(memories), 2)

    def test_invalid_retrieval_settings_are_rejected(self) -> None:
        for threshold in (-1.1, 1.1, float("nan")):
            with self.subTest(threshold=threshold), self.assertRaises(ValueError):
                retrieve_memories(self.client, self.database, "embedding", "coffee", min_similarity=threshold)
        with self.assertRaises(ValueError):
            retrieve_memories(self.client, self.database, "embedding", "coffee", limit=0)
        self.assertEqual(self.requests, [])

    def test_empty_transcript_makes_no_requests(self) -> None:
        self.assertEqual(save_memories(self.client, self.database, "chat", "embedding", []), 0)
        self.assertEqual(self.requests, [])

    def test_nothing_useful_skips_embedding_and_storage(self) -> None:
        self.extraction = '{"memories": []}'
        count = save_memories(self.client, self.database, "chat", "embedding", [
            Turn(user="Hello", assistant="Hi")
        ])
        self.assertEqual(count, 0)
        self.assertEqual(len(self.requests), 1)
        self.assertEqual(self.database.list_tables().tables, [])

    def test_extraction_trims_and_deduplicates(self) -> None:
        self.extraction = '{"memories": [" Coffee ", "Coffee", " "]}'
        memories = extract_memories(self.client, "chat", [Turn(user="Coffee", assistant="Yes")])
        self.assertEqual(memories, ["Coffee"])

    def test_malformed_extraction_does_not_write(self) -> None:
        self.extraction = "not JSON"
        with self.assertRaises(ValidationError):
            save_memories(self.client, self.database, "chat", "embedding", [
                Turn(user="Hi", assistant="Hello")
            ])
        self.assertEqual(self.database.list_tables().tables, [])

    def test_embedding_models_have_separate_memories(self) -> None:
        save_memories(self.client, self.database, "chat", "first-model", [
            Turn(user="I like coffee", assistant="Noted")
        ])
        request_count = len(self.requests)
        self.assertEqual(retrieve_memories(self.client, self.database, "other-model", "coffee"), [])
        self.assertEqual(len(self.requests), request_count)

    def test_missing_embeddings_are_rejected(self) -> None:
        def respond(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={
                "object": "list", "model": "test",
                "data": [{"index": 0, "object": "embedding", "embedding": [1.0, 0.0]}],
            })

        with OpenAI(api_key="test", http_client=httpx.Client(transport=httpx.MockTransport(respond))) as client:
            with self.assertRaisesRegex(ValueError, "one vector per input"):
                embed_texts(client, "embedding", ["Hello", "Second input"])

    def test_cli_extracts_on_all_normal_exit_paths(self) -> None:
        for exit_input in ("/quit", EOFError, KeyboardInterrupt):
            with self.subTest(exit_input=exit_input), tempfile.TemporaryDirectory() as directory:
                with (
                    patch.object(main, "__file__", str(Path(directory) / "main.py")),
                    patch.object(main, "load_dotenv"),
                    patch.object(main, "OpenAI", return_value=self.client),
                    patch.dict(os.environ, {"OPENROUTER_API_KEY": "test"}, clear=True),
                    patch("builtins.input", side_effect=["I like coffee", exit_input]),
                    redirect_stdout(io.StringIO()),
                    patch.object(self.client, "close"),
                ):
                    main.main()
                database = lancedb.connect(str(Path(directory) / "memory.lancedb"))
                self.assertEqual(len(database.list_tables().tables), 1)

    def test_cli_does_not_keep_retrieved_context_in_chat_history(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            with (
                patch.object(main, "__file__", str(Path(directory) / "main.py")),
                patch.object(main, "load_dotenv"),
                patch.object(main, "OpenAI", return_value=self.client),
                patch.dict(os.environ, {"OPENROUTER_API_KEY": "test"}, clear=True),
                patch.object(main, "retrieve_memories", side_effect=[["Old coffee preference"], []]),
                patch("builtins.input", side_effect=["Coffee?", "New question", "/quit"]),
                redirect_stdout(io.StringIO()),
            ):
                main.main()
            first = json.loads(self.requests[0].content)["messages"]
            second = json.loads(self.requests[1].content)["messages"]
            self.assertIn("Old coffee preference", first[1]["content"])
            self.assertFalse(any("Old coffee preference" in message["content"] for message in second))


if __name__ == "__main__":
    unittest.main()
