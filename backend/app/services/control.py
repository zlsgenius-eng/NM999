import re
import secrets
import string
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from app.errors import ApiError
from app.models import ControlTelemetry

SESSION_ID_PATTERN = re.compile(r"^[A-Z0-9]{6}$")
SESSION_TTL_SECONDS = 60 * 60
PHONE_ONLINE_SECONDS = 5.0


@dataclass
class ControlSession:
    session_id: str
    created_ts: float = field(default_factory=time.time)
    updated_ts: float = field(default_factory=time.time)
    last_phone_ts: float = 0.0
    telemetry: dict = field(default_factory=dict)
    commands: deque = field(default_factory=deque)


class ControlSessionStore:
    def __init__(self):
        self._sessions: dict[str, ControlSession] = {}
        self._lock = Lock()

    def reset(self):
        with self._lock:
            self._sessions.clear()

    def _prune(self, now: float):
        expired = [
            session_id
            for session_id, session in self._sessions.items()
            if now - session.updated_ts > SESSION_TTL_SECONDS
        ]
        for session_id in expired:
            self._sessions.pop(session_id, None)

    def _validate(self, session_id: str) -> str:
        normalized = session_id.upper()
        if not SESSION_ID_PATTERN.match(normalized):
            raise ApiError(400, "INVALID_SESSION_ID", "配对编号必须是 6 位大写字母或数字。")
        return normalized

    def create(self) -> dict:
        alphabet = string.ascii_uppercase + string.digits
        with self._lock:
            now = time.time()
            self._prune(now)
            while True:
                session_id = "".join(secrets.choice(alphabet) for _ in range(6))
                if session_id not in self._sessions:
                    break
            session = ControlSession(session_id=session_id, created_ts=now, updated_ts=now)
            self._sessions[session_id] = session
        return self.get(session_id)

    def _get_or_create(self, session_id: str) -> ControlSession:
        normalized = self._validate(session_id)
        now = time.time()
        self._prune(now)
        session = self._sessions.get(normalized)
        if session is None:
            session = ControlSession(session_id=normalized, created_ts=now, updated_ts=now)
            self._sessions[normalized] = session
        return session

    def get(self, session_id: str) -> dict:
        normalized = self._validate(session_id)
        now = time.time()
        with self._lock:
            self._prune(now)
            session = self._sessions.get(normalized)
            if session is None:
                raise ApiError(404, "CONTROL_SESSION_NOT_FOUND", "控制会话不存在或已过期，请重新生成二维码。")
            return self._serialize(session, now)

    def ingest(self, session_id: str, telemetry: ControlTelemetry) -> dict:
        normalized = self._validate(session_id)
        now = time.time()
        with self._lock:
            self._prune(now)
            session = self._get_or_create(normalized)
            session.last_phone_ts = now
            session.updated_ts = now
            session.telemetry = telemetry.model_dump(mode="json", exclude={"ack_command_ids"})
            if telemetry.ack_command_ids:
                ack_ids = set(telemetry.ack_command_ids)
                session.commands = deque(
                    command for command in session.commands if command["id"] not in ack_ids
                )
            pending = list(session.commands)
        return {
            "ok": True,
            "server_time": datetime.now(timezone.utc).isoformat(),
            "commands": pending,
        }

    def enqueue(self, session_id: str, action: str) -> dict:
        normalized = self._validate(session_id)
        command = {
            "id": str(uuid4()),
            "action": action,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        now = time.time()
        with self._lock:
            self._prune(now)
            session = self._sessions.get(normalized)
            if session is None:
                raise ApiError(404, "CONTROL_SESSION_NOT_FOUND", "控制会话不存在或已过期，请重新生成二维码。")
            if len(session.commands) >= 20:
                session.commands.popleft()
            session.commands.append(command)
            session.updated_ts = now
        return command

    def _serialize(self, session: ControlSession, now: float) -> dict:
        return {
            "session_id": session.session_id,
            "phone_online": now - session.last_phone_ts <= PHONE_ONLINE_SECONDS,
            "phone_last_seen_at": (
                datetime.fromtimestamp(session.last_phone_ts, timezone.utc).isoformat()
                if session.last_phone_ts else None
            ),
            "telemetry": session.telemetry,
            "pending_command_count": len(session.commands),
            "created_at": datetime.fromtimestamp(session.created_ts, timezone.utc).isoformat(),
        }


control_store = ControlSessionStore()
