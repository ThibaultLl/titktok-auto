"""Shared game state and live event queue."""
from __future__ import annotations

import asyncio
import os
import time
from collections import deque
from dataclasses import asdict, dataclass
from typing import Any
from uuid import uuid4

from .audience_queue import AudienceQueue
from .court_events import CourtEvents

VISIBLE_QUEUE_SIZE = 6


@dataclass
class Participant:
    username: str
    message: str
    avatar: str = ""
    vip: bool = False
    forced_noble: bool = False
    id: str = ""
    viewer_id: str = ""

    def __post_init__(self):
        if not self.id:
            self.id = uuid4().hex[:10]


class GameState:
    def __init__(self):
        self.queue = AudienceQueue(os.getenv("QUEUE_DB_PATH", ":memory:"))
        self.queue_max_size = max(1, int(os.getenv("QUEUE_MAX_SIZE", "300")))
        self.listeners: set[asyncio.Queue] = set()
        self.lock = asyncio.Lock()
        self.wakeup = asyncio.Event()
        self.like_goal = max(1, int(os.getenv("LIKE_GOAL", "500")))
        self.likes = 0
        self.graced = 0
        self.jailed = 0
        self.current: dict[str, Any] | None = None
        self.prisoner: dict[str, str] | None = None
        self.sovereign = {"name": "Roi Théobald", "avatar": "", "until": 0}
        self.coup: dict[str, Any] | None = None
        self.guards: list[dict[str, str] | None] = [None, None]
        self.next_guard_slot = 0
        self.honors: deque[str] = deque(maxlen=5)
        self.revolt_until = 0.0
        self.dropped = 0
        self.enqueued = 0
        self.processed = 0
        self.simulation = os.getenv("SIMULATION_MODE", "true").lower() == "true"
        self.tiktok_status = "connecting" if os.getenv("TIKTOK_USERNAME", "").strip() else "not_configured"
        self.tiktok_error = ""
        self.laws = ["Tout sujet peut demander audience.", "Le roi a le dernier mot."]
        self.law_gift_goal = max(1, int(os.getenv("LAW_GIFT_GOAL", "30")))
        self.law_credits: dict[str, int] = {}
        self.banquet_goal = max(1, int(os.getenv("BANQUET_GIFT_GOAL", "5")))
        self.banquet_progress = 0
        self.banquet_until = 0.0
        self.last_gift: dict[str, Any] | None = None
        self.court_events = CourtEvents()

    def record_gift(self, username: str, gift: str, count: int):
        now = time.time()
        completed, self.banquet_progress = divmod(self.banquet_progress + count, self.banquet_goal)
        if completed:
            self.banquet_until = now + 6
        self.last_gift = {"username": username, "gift": gift, "count": count, "until": now + 8}

    def queue_size(self) -> int:
        return self.queue.size()

    def dethrone(self, username: str, avatar: str):
        now = time.time()
        self.coup = {"id": uuid4().hex[:12], "from": self.sovereign["name"], "to": username,
                     "outgoing_usurper": self.sovereign["until"] > now, "started_at": now}
        self.sovereign = {"name": username, "avatar": avatar, "until": now + 180}

    def recruit_guard(self, person: Participant):
        self.guards[self.next_guard_slot] = {"id": person.id, "username": person.username,
                                             "viewer_id": person.viewer_id}
        self.next_guard_slot = (self.next_guard_slot + 1) % len(self.guards)

    def upcoming(self) -> list[dict]:
        return [{key: person[key] for key in ("id", "username", "message", "vip")}
                for person in self.queue.upcoming(VISIBLE_QUEUE_SIZE)]

    def snapshot(self) -> dict:
        now = time.time()
        if self.sovereign["until"] and self.sovereign["until"] <= now:
            self.sovereign = {"name": "Roi Théobald", "avatar": "", "until": 0}
        return {
            "snapshot_at": now,
            "likes": self.likes, "like_goal": self.like_goal,
            "graced": self.graced, "jailed": self.jailed,
            "current": self.current, "queue": self.upcoming(),
            "prisoner": self.prisoner,
            "queue_count": self.queue_size(), "honors": list(self.honors),
            "queue_dropped": self.dropped,
            "sovereign": self.sovereign,
            "coup": self.coup if self.coup and now - self.coup["started_at"] < 4 else None,
            "guards": [{"id": guard["id"], "username": guard["username"]} if guard else None
                       for guard in self.guards],
            "usurper_seconds": max(0, int(self.sovereign["until"] - now)),
            "revolt": self.revolt_until > now,
            "simulation": self.simulation,
            "tiktok_status": self.tiktok_status,
            "tiktok_error": self.tiktok_error,
            "laws": list(self.laws),
            "law_gift_goal": self.law_gift_goal,
            "banquet_goal": self.banquet_goal,
            "banquet_progress": self.banquet_progress,
            "banquet_active": self.banquet_until > now,
            "last_gift": self.last_gift if self.last_gift and self.last_gift["until"] > now else None,
            "court_event": self.court_events.snapshot(now),
            "court_effect": self.court_events.effect if self.court_events.effect_until > now else "",
            "court_effect_elapsed": max(0, now - self.court_events.effect_started_at),
        }

    async def publish(self, event: str, data: Any | None = None):
        payload = {"event": event, "data": self.snapshot() if data is None else data}
        for listener in tuple(self.listeners):
            try:
                listener.put_nowait(payload)
            except asyncio.QueueFull:
                try:
                    listener.get_nowait()
                    listener.put_nowait(payload)
                except (asyncio.QueueEmpty, asyncio.QueueFull):
                    pass

    async def add(self, person: Participant, priority: bool = False):
        if self.queue_size() >= self.queue_max_size:
            self.dropped += 1
            await self.publish("queue_full", self.snapshot())
            return False
        self.queue.add(asdict(person), priority or person.vip)
        self.enqueued += 1
        self.wakeup.set()
        await self.publish("state")
        return True

    async def next_person(self) -> Participant:
        while True:
            person = self.queue.take()
            if person is not None:
                return Participant(**person)
            self.wakeup.clear()
            await self.wakeup.wait()

    def complete_audience(self, audience_id: str):
        self.queue.complete(audience_id)
        self.processed += 1
