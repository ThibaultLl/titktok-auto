import asyncio
import unittest
from unittest.mock import AsyncMock, patch

import httpx

from app.llm_service import judge


class JudgeTests(unittest.IsolatedAsyncioTestCase):
    async def test_keeps_one_short_sentence_spoken_by_the_king(self):
        words = "Je t’autorise à ouvrir ta taverne dans mon royaume !"
        response = httpx.Response(200, request=httpx.Request("POST", "http://model-runner/engines/v1/chat/completions"), json={
            "choices": [{"message": {"content": (
                '{"verdict":"grace","titre_sujet":"Le Tisserand",'
                f'"sentence":"{words} Ta requête est honorée."' + '}'
            )}}]
        })
        with patch("app.llm_service.random.random", return_value=0.1), \
                patch.object(httpx.AsyncClient, "post", new=AsyncMock(return_value=response)) as post:
            result = await judge("Agnès", "Je demande justice", "Roi Théobald")

        self.assertEqual(result["verdict"], "GRACE")
        self.assertEqual(result["titre_sujet"], "Le Tisserand")
        self.assertEqual(result["sentence"], words)
        self.assertTrue(post.await_args.args[0].endswith("/chat/completions"))
        self.assertEqual(post.await_args.kwargs["json"]["response_format"], {"type": "json_object"})

    async def test_connection_failure_returns_fallback_without_raising(self):
        with patch.object(httpx.AsyncClient, "post", new=AsyncMock(side_effect=httpx.ConnectError("offline"))):
            result = await judge("Agnès", "Bonjour", "Roi Théobald")

        self.assertIn(result["verdict"], {"GRACE", "CACHOT"})
        self.assertTrue(result["sentence"])

    async def test_deadline_uses_fallback(self):
        async def slow_post(*args, **kwargs):
            await asyncio.sleep(0.1)

        with patch.object(httpx.AsyncClient, "post", new=AsyncMock(side_effect=slow_post)):
            result = await judge("Agnès", "Bonjour", "Roi Théobald", timeout=0.01)

        self.assertIn(result["verdict"], {"GRACE", "CACHOT"})


if __name__ == "__main__":
    unittest.main()
