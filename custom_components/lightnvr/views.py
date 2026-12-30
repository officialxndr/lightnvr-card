"""Routes that pass LightNVR footage to the card.

Every route needs a Home Assistant login. Video tags and WebSockets cannot send
one, so the card asks Home Assistant to sign those addresses first.
"""

from __future__ import annotations

import asyncio
import re

import aiohttp
from aiohttp import web

from homeassistant.components.http import KEY_HASS, HomeAssistantView
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant

from .api import LightNVRClient, LightNVRError
from .const import DOMAIN

CHUNK = 64 * 1024
MAX_RANGE = 8 * 86400
NUMBER = re.compile(r"^\d{1,20}$")
PASS_HEADERS = (
    "Accept-Ranges",
    "Content-Length",
    "Content-Range",
    "Content-Type",
    "ETag",
    "Last-Modified",
    "Retry-After",
)


class LightNVRView(HomeAssistantView):
    """Shared helpers."""

    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    def client(self, entry_id: str) -> LightNVRClient:
        """Return the server for an entry id, or the first one for `default`."""
        for entry in self.hass.config_entries.async_entries(DOMAIN):
            if entry.state is ConfigEntryState.LOADED and entry_id in (
                "default",
                entry.entry_id,
            ):
                return entry.runtime_data
        raise web.HTTPServiceUnavailable(text="LightNVR is not connected")

    async def relay(
        self,
        request: web.Request,
        client: LightNVRClient,
        path: str,
        params: dict[str, str] | None = None,
        cache: str = "no-store",
    ) -> web.StreamResponse:
        """Stream a LightNVR response to the browser, keeping seek support."""
        headers = {k: request.headers[k] for k in ("Range", "If-Range") if k in request.headers}
        try:
            upstream = await client.open(path, params=params, headers=headers)
        except LightNVRError as err:
            raise web.HTTPBadGateway(text=str(err)) from err
        try:
            # A 401 here is about the LightNVR key, not the person's login.
            status = 502 if upstream.status == 401 else upstream.status
            response = web.StreamResponse(status=status)
            for name in PASS_HEADERS:
                if name in upstream.headers:
                    response.headers[name] = upstream.headers[name]
            response.headers["Cache-Control"] = (
                cache if status in (200, 206) else "no-store"
            )
            await response.prepare(request)
            try:
                async for chunk in upstream.content.iter_chunked(CHUNK):
                    await response.write(chunk)
                await response.write_eof()
            except (aiohttp.ClientError, ConnectionError, TimeoutError):
                # Browsers drop video requests on every seek. If LightNVR ended
                # early, closing the connection makes the browser retry.
                if request.transport is not None:
                    request.transport.close()
            return response
        finally:
            upstream.close()


class CamerasView(LightNVRView):
    """List cameras."""

    url = "/api/lightnvr/{entry_id}/cameras"
    name = "api:lightnvr:cameras"

    async def get(self, request: web.Request, entry_id: str) -> web.Response:
        try:
            return self.json(await self.client(entry_id).cameras())
        except LightNVRError as err:
            return self.json_message(str(err), 502)


class TimelineView(LightNVRView):
    """List recorded files and events for a camera."""

    url = "/api/lightnvr/{entry_id}/timeline/{camera_id}"
    name = "api:lightnvr:timeline"

    async def get(
        self, request: web.Request, entry_id: str, camera_id: str
    ) -> web.Response:
        try:
            start, end = int(request.query["start"]), int(request.query["end"])
        except (KeyError, ValueError):
            return self.json_message("start and end must be Unix times", 400)
        if start <= 0 or not 0 < end - start <= MAX_RANGE:
            return self.json_message("Invalid time range", 400)
        try:
            return self.json(await self.client(entry_id).timeline(camera_id, start, end))
        except (LightNVRError, KeyError, TypeError, ValueError) as err:
            return self.json_message(str(err), 502)


class PlayView(LightNVRView):
    """Stream one recorded file."""

    url = "/api/lightnvr/{entry_id}/play/{recording_id}"
    name = "api:lightnvr:play"

    async def get(
        self, request: web.Request, entry_id: str, recording_id: str
    ) -> web.StreamResponse:
        if not NUMBER.match(recording_id):
            raise web.HTTPBadRequest(text="Invalid recording")
        params = {k: "1" for k in ("transcode", "prepare") if request.query.get(k) == "1"}
        return await self.relay(
            request, self.client(entry_id), f"/api/recordings/play/{recording_id}", params
        )


class StillView(LightNVRView):
    """Return a picture from a point inside a recorded file."""

    url = "/api/lightnvr/{entry_id}/still/{recording_id}/{offset}"
    name = "api:lightnvr:still"

    async def get(
        self, request: web.Request, entry_id: str, recording_id: str, offset: str
    ) -> web.StreamResponse:
        if not NUMBER.match(recording_id) or not NUMBER.match(offset):
            raise web.HTTPBadRequest(text="Invalid still")
        return await self.relay(
            request,
            self.client(entry_id),
            f"/api/investigations/thumbnail/{recording_id}/{int(offset) * 1000}",
            cache="private, max-age=86400",
        )


class LiveView(LightNVRView):
    """Relay live video over a WebSocket."""

    url = "/api/lightnvr/{entry_id}/live/{camera_id}"
    name = "api:lightnvr:live"

    async def get(
        self, request: web.Request, entry_id: str, camera_id: str
    ) -> web.WebSocketResponse:
        client = self.client(entry_id)
        try:
            name = await client.camera_name(camera_id)
        except LightNVRError as err:
            raise web.HTTPNotFound(text=str(err)) from err
        browser = web.WebSocketResponse(heartbeat=30, max_msg_size=64 * 1024)
        await browser.prepare(request)
        hass = request.app[KEY_HASS]
        try:
            async with client.live(name) as camera:

                async def from_browser() -> None:
                    async for msg in browser:
                        if msg.type is aiohttp.WSMsgType.TEXT:
                            await camera.send_str(msg.data)

                async def from_camera() -> None:
                    async for msg in camera:
                        if msg.type is aiohttp.WSMsgType.BINARY:
                            await browser.send_bytes(msg.data)
                        elif msg.type is aiohttp.WSMsgType.TEXT:
                            await browser.send_str(msg.data)

                tasks = [
                    hass.async_create_background_task(from_browser(), "lightnvr live in"),
                    hass.async_create_background_task(from_camera(), "lightnvr live out"),
                ]
                try:
                    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                finally:
                    for task in tasks:
                        task.cancel()
                    await asyncio.gather(*tasks, return_exceptions=True)
        except (aiohttp.ClientError, ConnectionError, TimeoutError):
            pass
        if not browser.closed:
            await browser.close()
        return browser


VIEWS = (CamerasView, TimelineView, PlayView, StillView, LiveView)
