"""FIFO audience queue with durable pending and in-progress requests."""
import json
import sqlite3
from collections import deque
from pathlib import Path


class AudienceQueue:
    def __init__(self, path: str):
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.priority_streak = 0
        with self.db:
            self.db.execute("""
                CREATE TABLE IF NOT EXISTS audience (
                    seq INTEGER PRIMARY KEY,
                    id TEXT UNIQUE NOT NULL,
                    priority INTEGER NOT NULL,
                    active INTEGER NOT NULL DEFAULT 0,
                    payload TEXT NOT NULL
                )
            """)
            self.db.execute("UPDATE audience SET active = 0, priority = 2 WHERE active = 1")

    def add(self, person: dict, priority: bool):
        with self.db:
            self.db.execute(
                "INSERT INTO audience (id, priority, payload) VALUES (?, ?, ?)",
                (person["id"], int(priority), json.dumps(person, ensure_ascii=False)),
            )

    def size(self) -> int:
        return self.db.execute("SELECT COUNT(*) FROM audience WHERE active = 0").fetchone()[0]

    def _order(self, limit: int):
        priority = deque(self.db.execute(
            """SELECT id, priority, payload FROM audience WHERE active = 0 AND priority > 0
               ORDER BY priority DESC, seq LIMIT ?""", (limit,),
        ))
        regular = deque(self.db.execute(
            """SELECT id, priority, payload FROM audience WHERE active = 0 AND priority = 0
               ORDER BY seq LIMIT ?""", (limit,),
        ))
        streak = self.priority_streak
        for _ in range(limit):
            if priority and (not regular or streak < 2):
                streak += 1
                yield priority.popleft()
            elif regular:
                streak = 0
                yield regular.popleft()
            else:
                return

    def upcoming(self, limit: int) -> list[dict]:
        return [json.loads(row["payload"]) for row in self._order(limit)]

    def take(self) -> dict | None:
        with self.db:
            row = next(self._order(1), None)
            if row is None:
                return None
            self.db.execute("UPDATE audience SET active = 1 WHERE id = ?", (row["id"],))
            self.priority_streak = self.priority_streak + 1 if row["priority"] else 0
            return json.loads(row["payload"])

    def complete(self, audience_id: str):
        with self.db:
            self.db.execute("DELETE FROM audience WHERE id = ? AND active = 1", (audience_id,))
