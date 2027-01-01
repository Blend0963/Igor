"""AI Task platform for Igor.

Exposes Igor as a Home Assistant AI Task provider so automations/scripts can
call `ai_task.generate_data` for text or structured (JSON) output, reasoned with
the user's Igor memory. Supports image attachments (e.g. a camera snapshot) for
vision-capable models.
"""

from __future__ import annotations

import base64
import logging

import aiohttp
import voluptuous as vol

# Home Assistant 2026.9 dropped voluptuous_openapi from Core's dependencies and
# converts schemas with probatio instead, which it now ships. Same call shape.
# Prefer the current one, fall back to the old one on earlier Cores, and load
# either way: a missing schema converter must cost the structured-output feature
# alone, not the conversation agent. A bare module-level import here is what
# took the whole integration down the day 2026.9 arrived.
try:
    from probatio import to_openapi as _schema_to_openapi
except ImportError:  # pragma: no cover - depends on the Core version
    try:
        from voluptuous_openapi import convert as _schema_to_openapi
    except ImportError:
        _schema_to_openapi = None

from homeassistant.components import ai_task, conversation
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr, llm
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util.json import json_loads

from . import IgorConfigEntry
from .link import report_status
from .const import AI_TASK_CUSTOM_PROMPT, API_CHAT_ENDPOINT, DEFAULT_TIMEOUT

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(
    hass: HomeAssistant,
    config_entry: IgorConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up the Igor AI Task entity from a config entry."""
    async_add_entities([IgorAITaskEntity(hass, config_entry)])


class IgorAITaskEntity(ai_task.AITaskEntity):
    """Igor AI Task provider (text + structured data generation)."""

    _attr_has_entity_name = True
    _attr_name = "AI Task"
    _attr_supported_features = (
        ai_task.AITaskEntityFeature.GENERATE_DATA
        | ai_task.AITaskEntityFeature.SUPPORT_ATTACHMENTS
    )

    def __init__(self, hass: HomeAssistant, entry: IgorConfigEntry) -> None:
        """Initialize the AI Task entity."""
        self.hass = hass
        self.entry = entry
        self._session = async_get_clientsession(hass)

        self._attr_unique_id = f"{entry.entry_id}_ai_task"
        self._attr_device_info = dr.DeviceInfo(
            identifiers={(entry.domain, entry.entry_id)},
            name="Igor",
            manufacturer="Igor",
            model="AI Assistant",
            entry_type=dr.DeviceEntryType.SERVICE,
        )

    async def _async_generate_data(
        self,
        task: ai_task.GenDataTask,
        chat_log: conversation.ChatLog,
    ) -> ai_task.GenDataTaskResult:
        """Generate data (text or structured) for an AI Task."""
        # Maison verrouillée (clé absente) : Igor ne fait rien, ici non plus.
        from .const import CONF_KEY_ENTITY
        from .security import is_locked, settings

        if is_locked(self.hass, settings(self.hass).get(CONF_KEY_ENTITY)):
            raise HomeAssistantError("Igor est verrouillé : la clé n'est pas là.")
        message = task.instructions

        # When a structured output is requested, describe the JSON schema in the
        # prompt and parse/validate the reply ourselves (the server has no native
        # JSON mode).
        if task.structure is not None:
            if _schema_to_openapi is None:
                raise HomeAssistantError(
                    "Igor cannot describe a structured output on this Home Assistant "
                    "version: no JSON schema converter is available. Plain text tasks "
                    "still work."
                )
            schema = _schema_to_openapi(
                task.structure, custom_serializer=llm.selector_serializer
            )
            message = (
                f"{task.instructions}\n\n"
                "Respond with ONLY a JSON object that matches this JSON schema. "
                "Do not wrap it in markdown code fences or add any text outside "
                f"the JSON object.\nSchema:\n{schema}"
            )

        images = await self._collect_images(task)
        response_text = await self._call_nives(message, images)

        if task.structure is None:
            return ai_task.GenDataTaskResult(
                conversation_id=chat_log.conversation_id,
                data=response_text,
            )

        # Structured: parse JSON, then coerce/validate against the requested schema.
        try:
            parsed = json_loads(_strip_code_fences(response_text))
        except ValueError as err:
            _LOGGER.error("Igor returned non-JSON for a structured task: %s", response_text)
            raise HomeAssistantError(
                "Igor did not return valid JSON for the requested structure."
            ) from err

        try:
            validated = task.structure(parsed)
        except vol.Invalid as err:
            raise HomeAssistantError(
                f"Igor JSON did not match the requested structure: {err}"
            ) from err

        return ai_task.GenDataTaskResult(
            conversation_id=chat_log.conversation_id,
            data=validated,
        )

    async def _collect_images(self, task: ai_task.GenDataTask) -> list[str]:
        """Turn image attachments into base64 data URLs for the Igor server.

        Reads file bytes off the event loop (blocking I/O). Non-image
        attachments are ignored. Vision needs a multimodal model on the
        configured tier/provider.
        """
        attachments = getattr(task, "attachments", None)
        if not attachments:
            return []

        images: list[str] = []
        for att in attachments:
            mime = getattr(att, "mime_type", "") or ""
            if not mime.startswith("image/"):
                continue
            try:
                raw = await self.hass.async_add_executor_job(att.path.read_bytes)
            except OSError as err:
                _LOGGER.warning("Could not read attachment %s: %s", att.path, err)
                continue
            b64 = base64.b64encode(raw).decode("ascii")
            images.append(f"data:{mime};base64,{b64}")
        return images

    async def _call_nives(self, message: str, images: list[str] | None = None) -> str:
        """POST a one-shot, memory-aware request to the Igor server.

        Stateless (no conversationId, so it never touches conversation history)
        and task-framed via a dedicated customPrompt. Mirrors the request shape
        in conversation.py.
        """
        data = self.entry.runtime_data
        url = f"{data.api_url}{API_CHAT_ENDPOINT}"

        payload: dict = {
            "message": message,
            "userId": data.user_id,
            "customPrompt": AI_TASK_CUSTOM_PROMPT,
        }
        if images:
            payload["images"] = images
        headers: dict = {}
        if data.api_token:
            headers["Authorization"] = f"Bearer {data.api_token}"

        try:
            async with self._session.post(
                url,
                json=payload,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=DEFAULT_TIMEOUT),
            ) as response:
                report_status(self.hass, response.status)
                if response.status == 401:
                    raise HomeAssistantError(
                        "Igor does not recognise Home Assistant: pair it again (Settings, Devices & services, Igor, Reconfigure)."
                    )
                if response.status == 402:
                    raise HomeAssistantError(
                        "Igor: the AI provider has run out of credit. Add credit to its account."
                    )
                if response.status != 200:
                    raise HomeAssistantError(
                        f"Igor server returned HTTP {response.status}."
                    )
                body = await response.json()
        except (aiohttp.ClientError, TimeoutError) as err:
            raise HomeAssistantError(
                f"Couldn't reach the Igor server: {err}"
            ) from err

        response_text = body.get("response")
        if response_text:
            return response_text

        error = body.get("error")
        if isinstance(error, dict) and error.get("hint"):
            raise HomeAssistantError(f"Igor could not complete the task: {error['hint']}")
        raise HomeAssistantError("Igor returned an empty response.")


def _strip_code_fences(text: str) -> str:
    """Remove a leading ```/```json fence and trailing ``` if present."""
    stripped = text.strip()
    if stripped.startswith("```"):
        # Drop the opening fence line (``` or ```json).
        stripped = stripped.split("\n", 1)[1] if "\n" in stripped else ""
        if stripped.rstrip().endswith("```"):
            stripped = stripped.rstrip()[:-3]
    return stripped.strip()
