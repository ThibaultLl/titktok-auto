"""Shared game state and live event queue."""
from __future__ import annotations

import asyncio
import os
import time
from collections import deque
from dataclasses import dataclass
from typing import Any
from uuid import uuid4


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
        self.queue: asyncio.Queue[Participant] = asyncio.Queue(
            maxsize=max(1, int(os.getenv("QUEUE_MAX_SIZE", "20")))
        )
        self.priority: deque[Participant] = deque()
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
        self.honors: deque[str] = deque(maxlen=5)
        self.revolt_until = 0.0
        self.dropped = 0
        self.simulation = os.getenv("SIMULATION_MODE", "true").lower() == "true"
        self.tiktok_status = "connecting" if os.getenv("TIKTOK_USERNAME", "").strip() else "not_configured"
        self.tiktok_error = ""
        self.laws = ["Tout sujet peut demander audience.", "Le roi a le dernier mot."]
        self.law_gift_goal = max(1, int(os.getenv("LAW_GIFT_GOAL", "30")))
        self.law_credits: dict[str, int] = {}

    def queue_size(self) -> int:
        return len(self.priority) + self.queue.qsize()

    def upcoming(self) -> list[dict]:
        items = list(self.priority) + list(self.queue._queue)
        return [{"id": p.id, "username": p.username, "message": p.message, "vip": p.vip}
                for p in items[:4]]

    def snapshot(self) -> dict:
        now = time.time()
        if self.sovereign["until"] and self.sovereign["until"] <= now:
            self.sovereign = {"name": "Roi Théobald", "avatar": "", "until": 0}
        return {
            "likes": self.likes, "like_goal": self.like_goal,
            "graced": self.graced, "jailed": self.jailed,
            "current": self.current, "queue": self.upcoming(),
            "prisoner": self.prisoner,
            "queue_count": self.queue_size(), "honors": list(self.honors),
            "sovereign": self.sovereign,
            "usurper_seconds": max(0, int(self.sovereign["until"] - now)),
            "revolt": self.revolt_until > now,
            "simulation": self.simulation,
            "tiktok_status": self.tiktok_status,
            "tiktok_error": self.tiktok_error,
            "laws": list(self.laws),
            "law_gift_goal": self.law_gift_goal,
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
        if self.queue_size() >= self.queue.maxsize:
            self.dropped += 1
            await self.publish("queue_full", {"dropped": self.dropped})
            return False
        if priority or person.vip:
            self.priority.append(person)
        else:
            await self.queue.put(person)
        self.wakeup.set()
        await self.publish("state")
        return True

    async def next_person(self) -> Participant:
        while True:
            if self.priority:
                return self.priority.popleft()
            try:
                return self.queue.get_nowait()
            except asyncio.QueueEmpty:
                self.wakeup.clear()
                await self.wakeup.wait()
