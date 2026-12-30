"""Small client for the LightNVR HTTP API."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote

import aiohttp

TIMEOUT = aiohttp.ClientTimeout(total=20)
STREAM_TIMEOUT = aiohttp.ClientTimeout(total=None, sock_connect=10, sock_read=60)


class LightNVRError(Exception):
    """LightNVR could not be reached or returned an error."""


class LightNVRAuthError(LightNVRError):
    """LightNVR rejected the API key."""


def _iso(timestamp: int) -> str:
    return datetime.fromtimestamp(timestamp, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


class LightNVRClient:
    """Talks to one LightNVR server. The API key never leaves this class."""

    def __init__(self, session: aiohttp.ClientSession, url: str, api_key: str) -> None:
        self._session = session
        self.url = url.rstrip("/")
        self._headers = {"X-API-Key": api_key}
        self._names: dict[str, str] = {}

    async def _json(self, path: str, params: dict[str, Any] | None = None) -> Any:
        try:
            async with self._session.get(
                self.url + path, params=params, headers=self._headers, timeout=TIMEOUT
            ) as resp:
                if resp.status in (401, 403):
                    raise LightNVRAuthError(f"LightNVR refused access to {path}")
                if resp.status != 200:
                    raise LightNVRError(f"LightNVR returned {resp.status} for {path}")
                return await resp.json(content_type=None)
        except (aiohttp.ClientError, TimeoutError, ValueError) as err:
            raise LightNVRError(f"Cannot read {path} from LightNVR: {err}") from err

    async def cameras(self) -> list[dict[str, Any]]:
        """Return every camera this API key may see."""
        cameras: list[dict[str, Any]] = []
        page = 1
        while True:
            data = await self._json(
                "/api/streams", {"summary": "true", "page": page, "page_size": 100}
            )
            if not isinstance(data, dict) or not isinstance(data.get("streams"), list):
                raise LightNVRError("Unexpected camera list from LightNVR")
            cameras.extend(
                {
                    "id": item["camera_uuid"],
                    "name": item["name"],
                    "width": item.get("width"),
                    "height": item.get("height"),
                    "enabled": item.get("enabled", True),
                }
                for item in data["streams"]
            )
            if page >= int(data.get("total_pages") or 1):
                break
            page += 1
        self._names = {camera["id"]: camera["name"] for camera in cameras}
        return cameras

    async def camera_name(self, camera_id: str) -> str:
        """Return the stream name for a camera id."""
        if camera_id not in self._names:
            await self.cameras()
        if camera_id not in self._names:
            raise LightNVRError("Unknown camera")
        return self._names[camera_id]

    async def timeline(self, camera_id: str, start: int, end: int) -> dict[str, Any]:
        """Return recorded files and detections between two Unix times."""
        data = await self._json(
            "/api/timeline/segments",
            {"camera_uuid": camera_id, "start": _iso(start), "end": _iso(end)},
        )
        segments = sorted(
            (
                {
                    # Ids are strings: they can be larger than JavaScript numbers.
                    "id": str(item["id"]),
                    "start": int(item["start_timestamp"]),
                    "end": int(item["end_timestamp"]),
                    "ready": not item.get("in_progress", False),
                    "event": bool(item.get("has_detection")),
                }
                for item in data.get("segments", [])
            ),
            key=lambda item: item["start"],
        )
        events = [
            (int(item["start_timestamp"]), int(item["end_timestamp"]), "motion")
            for item in data.get("detection_intervals", [])
        ]
        try:
            name = quote(await self.camera_name(camera_id), safe="")
            found = await self._json(
                f"/api/detection/results/{name}", {"start": start, "end": end}
            )
            events.extend(
                (int(d["timestamp"]), int(d["end_timestamp"]), str(d["label"]))
                for d in found.get("detections", [])
            )
        except LightNVRError:
            # Footage is still useful if the key cannot read detections.
            pass
        return {"segments": segments, "events": _merge_events(events)}

    async def open(
        self,
        path: str,
        *,
        params: dict[str, str] | None = None,
        headers: dict[str, str] | None = None,
    ) -> aiohttp.ClientResponse:
        """Open a media response. The caller must release it."""
        try:
            return await self._session.get(
                self.url + path,
                params=params,
                headers={**self._headers, **(headers or {})},
                timeout=STREAM_TIMEOUT,
            )
        except (aiohttp.ClientError, TimeoutError) as err:
            raise LightNVRError(f"Cannot open {path}: {err}") from err

    def live(self, name: str) -> Any:
        """Return a WebSocket context manager for a camera's live video."""
        return self._session.ws_connect(
            f"{self.url}/go2rtc/api/ws",
            params={"src": name},
            headers=self._headers,
            max_msg_size=0,
            timeout=aiohttp.ClientWSTimeout(ws_close=5),
        )


def _merge_events(
    events: list[tuple[int, int, str]], gap: int = 30
) -> list[dict[str, Any]]:
    """Join detections less than `gap` seconds apart into one event."""
    merged: list[dict[str, Any]] = []
    for start, end, label in sorted(events):
        end = max(start, end)
        if merged and start - merged[-1]["end"] <= gap:
            merged[-1]["end"] = max(merged[-1]["end"], end)
            if label not in merged[-1]["labels"]:
                merged[-1]["labels"].append(label)
        else:
            merged.append({"start": start, "end": end, "labels": [label]})
    return merged
