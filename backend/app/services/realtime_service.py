import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set
from fastapi import WebSocket

logger = logging.getLogger("mediclear.realtime")


class ConnectionManager:
    """Manages active WebSocket connections and broadcasts real-time events."""

    def __init__(self) -> None:
        self._connections: List[Dict[str, Any]] = []

    @property
    def active_count(self) -> int:
        return len(self._connections)

    async def connect(
        self,
        websocket: WebSocket,
        user_id: Optional[str] = None,
        username: Optional[str] = None,
        role: Optional[str] = None,
    ) -> None:
        await websocket.accept()
        self._connections.append(
            {
                "ws": websocket,
                "user_id": user_id,
                "username": username,
                "role": role,
            }
        )
        logger.info(f"WebSocket connected: user={username or 'anon'} role={role or 'public'} (total={len(self._connections)})")

    def disconnect(self, websocket: WebSocket) -> None:
        self._connections = [c for c in self._connections if c["ws"] is not websocket]
        logger.info(f"WebSocket disconnected (remaining={len(self._connections)})")

    async def broadcast(
        self,
        event_type: str,
        payload: Dict[str, Any],
        roles: Optional[Set[str]] = None,
        user_ids: Optional[Set[str]] = None,
    ) -> None:
        if not self._connections:
            return

        message = {
            "type": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": payload,
        }

        dead: List[WebSocket] = []
        for conn in list(self._connections):
            conn_role = conn.get("role")
            conn_uid = conn.get("user_id")

            if roles is not None and conn_role not in roles:
                if user_ids is None or conn_uid not in user_ids:
                    continue
            elif user_ids is not None and conn_uid not in user_ids:
                continue

            try:
                await conn["ws"].send_json(message)
            except Exception:
                dead.append(conn["ws"])

        for ws in dead:
            self.disconnect(ws)


realtime_manager = ConnectionManager()
