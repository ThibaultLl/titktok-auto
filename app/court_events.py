"""Short chat challenges between audiences."""
from dataclasses import dataclass, field
from uuid import uuid4


@dataclass(frozen=True)
class Challenge:
    key: str
    title: str
    commands: tuple[str, ...]
    instruction: str
    target: int = 0
    effect: tuple[str, int] | None = None
    starts_on_timeout: bool = False


CHALLENGES = (
    Challenge("chickens", "Les poules s’échappent", ("!poules",), "Ouvre l’enclos avant la fin du compte à rebours.",
              1, ("Les poules envahissent la place !", 9), starts_on_timeout=True),
    Challenge("parade", "Parade royale", ("!parade",), "Trois sujets peuvent lancer la parade.",
              3, ("La parade royale commence !", 8)),
    Challenge("barrels", "Tonneaux en cavale", ("!tonneaux",), "Lâche les tonneaux avant la fin du compte à rebours.",
              1, ("Attention aux tonneaux en cavale !", 9), starts_on_timeout=True),
    Challenge("escape", "Évasion du cachot", ("!liberte",), "Trois sujets peuvent libérer le prisonnier.", 3),
    Challenge("light", "Choisis l’ambiance", ("!or", "!nuit"), "Soleil doré ou nuit bleue ?"),
)
EVENT_COMMANDS = {command for challenge in CHALLENGES for command in challenge.commands}


@dataclass
class CourtEvents:
    challenge: Challenge | None = None
    id: str = ""
    deadline: float = 0
    next_at: float = 0
    rotation: int = 0
    votes: dict[str, str] = field(default_factory=dict)
    result: str = ""
    result_until: float = 0
    effect: str = ""
    effect_started_at: float = 0
    effect_until: float = 0

    def start(self, now: float, has_prisoner: bool) -> bool:
        if self.challenge or self.result_until > now:
            return False
        challenge = CHALLENGES[self.rotation % len(CHALLENGES)]
        if challenge.key == "escape" and not has_prisoner:
            self.rotation += 1
            challenge = CHALLENGES[self.rotation % len(CHALLENGES)]
        self.rotation += 1
        self.challenge = challenge
        self.id = uuid4().hex[:8]
        self.deadline = now + 22
        self.votes.clear()
        return True

    def vote(self, username_key: str, command: str, now: float) -> bool:
        if (self.challenge is None or now >= self.deadline or not username_key
                or command not in self.challenge.commands or username_key in self.votes):
            return False
        self.votes[username_key] = command
        return True

    def finish_if_ready(self, now: float, has_prisoner: bool) -> str:
        challenge = self.challenge
        if not challenge:
            return ""
        reached = bool(challenge.target and len(self.votes) >= challenge.target)
        if not reached and now < self.deadline:
            return ""

        outcome = "no_result"
        self.result = "Le défi de la cour est terminé."
        if challenge.key == "escape":
            if reached and has_prisoner:
                self.result = "Le chat a libéré le prisonnier !"
                outcome = "escape"
            elif not has_prisoner:
                self.result = "Le cachot est déjà vide."
        elif challenge.effect and (reached or challenge.starts_on_timeout):
            self.result, duration = challenge.effect
            self.effect = outcome = challenge.key
            self.effect_until = now + duration
        elif challenge.key == "light" and self.votes:
            gold = sum(vote == "!or" for vote in self.votes.values())
            blue = len(self.votes) - gold
            if gold != blue:
                self.effect = "gold" if gold > blue else "night"
                self.result = "La cour prend des couleurs d’or !" if gold > blue else "La nuit tombe sur la cour !"
                self.effect_until = now + 25
                outcome = self.effect
            else:
                self.result = "Égalité. La cour garde ses couleurs."

        self.challenge = None
        if outcome == self.effect:
            self.effect_started_at = now
        self.result_until = now + 5
        self.next_at = now + 48
        return outcome

    def snapshot(self, now: float) -> dict | None:
        if self.challenge:
            challenge = self.challenge
            return {"id": self.id, "title": challenge.title, "instruction": challenge.instruction,
                    "commands": challenge.commands,
                    "counts": [sum(vote == command for vote in self.votes.values())
                               for command in challenge.commands],
                    "target": challenge.target, "seconds": max(0, int(self.deadline - now + .99))}
        if now < self.result_until:
            return {"id": self.id, "result": self.result}
        return None
