import os
import unittest
from unittest.mock import patch

from app.game_state import GameState, Participant


class GameStateTests(unittest.IsolatedAsyncioTestCase):
    async def test_respects_capacity_and_prioritizes_vip(self):
        with patch.dict(os.environ, {"QUEUE_MAX_SIZE": "2"}):
            state = GameState()
        self.assertTrue(await state.add(Participant("Premier", "Bonjour")))
        self.assertTrue(await state.add(Participant("VIP", "Salut", vip=True)))
        self.assertFalse(await state.add(Participant("En trop", "Attente")))
        self.assertEqual((await state.next_person()).username, "VIP")
        self.assertEqual((await state.next_person()).username, "Premier")


if __name__ == "__main__":
    unittest.main()
