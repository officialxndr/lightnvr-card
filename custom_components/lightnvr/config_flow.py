"""Setup screens for LightNVR."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from yarl import URL

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_API_KEY, CONF_URL, CONF_VERIFY_SSL
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)

from .api import LightNVRAuthError, LightNVRClient, LightNVRError
from .const import DOMAIN


def _schema(url: str = "", verify_ssl: bool = True) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(CONF_URL, default=url or vol.UNDEFINED): TextSelector(
                TextSelectorConfig(type=TextSelectorType.URL)
            ),
            vol.Required(CONF_API_KEY): TextSelector(
                TextSelectorConfig(type=TextSelectorType.PASSWORD)
            ),
            vol.Required(CONF_VERIFY_SSL, default=verify_ssl): bool,
        }
    )


class LightNVRConfigFlow(ConfigFlow, domain=DOMAIN):
    """Ask for the LightNVR address and API key."""

    VERSION = 1

    async def _check(self, data: dict[str, Any]) -> str | None:
        """Tidy the address, try the key, and return an error name if it fails."""
        try:
            url = URL(data[CONF_URL].strip())
            if url.scheme not in ("http", "https") or not url.host:
                return "invalid_url"
        except ValueError:
            return "invalid_url"
        data[CONF_URL] = str(url.with_query(None).with_fragment(None)).rstrip("/")
        data[CONF_API_KEY] = data[CONF_API_KEY].strip()
        client = LightNVRClient(
            async_get_clientsession(self.hass, verify_ssl=data[CONF_VERIFY_SSL]),
            data[CONF_URL],
            data[CONF_API_KEY],
        )
        try:
            await client.cameras()
        except LightNVRAuthError:
            return "invalid_auth"
        except LightNVRError:
            return "cannot_connect"
        return None

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Add a server."""
        errors: dict[str, str] = {}
        if user_input is not None:
            if error := await self._check(user_input):
                errors["base"] = error
            else:
                self._async_abort_entries_match({CONF_URL: user_input[CONF_URL]})
                return self.async_create_entry(
                    title=URL(user_input[CONF_URL]).host or "LightNVR", data=user_input
                )
        return self.async_show_form(
            step_id="user",
            data_schema=_schema(
                (user_input or {}).get(CONF_URL, ""),
                (user_input or {}).get(CONF_VERIFY_SSL, True),
            ),
            errors=errors,
        )

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change the address or replace the key."""
        entry = self._get_reconfigure_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            if error := await self._check(user_input):
                errors["base"] = error
            else:
                return self.async_update_reload_and_abort(entry, data=user_input)
        return self.async_show_form(
            step_id="reconfigure",
            data_schema=_schema(entry.data[CONF_URL], entry.data[CONF_VERIFY_SSL]),
            errors=errors,
        )
