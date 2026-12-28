# SPDX-License-Identifier: AGPL-3.0-only
# Copyright 2026-present the Unsloth AI Inc. team. All rights reserved. See /studio/LICENSE.AGPL-3.0

"""continue_final_message must drop once the conversation no longer ends on an assistant turn."""

import asyncio
import json
import threading

import httpx
import pytest

from core.inference import external_provider as ep_mod
from core.inference.external_provider import ExternalProviderClient
from core.inference.external_tool_transport import OAICompatTransport


def _drive(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


def _transport(
    monkeypatch,
    captured: dict,
    provider_type = "vllm",
):
    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            200,
            content = b'data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n',
            headers = {"content-type": "text/event-stream"},
        )

    monkeypatch.setattr(
        ep_mod, "_http_client", httpx.AsyncClient(transport = httpx.MockTransport(handler))
    )
    client = ExternalProviderClient(
        provider_type = provider_type,
        base_url = "http://self-hosted.example/v1",
        api_key = "",
    )
    return client, OAICompatTransport(client, model = "local-model", continue_final_message = True)


_ASSISTANT_TAIL = [
    {"role": "user", "content": "search the docs"},
    {"role": "assistant", "content": "Sure, let me"},
]
_TOOL_TAIL = _ASSISTANT_TAIL + [
    {
        "role": "assistant",
        "content": "Sure, let me",
        "tool_calls": [
            {"id": "c1", "type": "function", "function": {"name": "web_search", "arguments": "{}"}}
        ],
    },
    {"role": "tool", "tool_call_id": "c1", "content": "result text"},
]
_USER_TAIL = _TOOL_TAIL + [{"role": "user", "content": "That tool could not run."}]


@pytest.mark.parametrize(
    "messages, expected",
    [(_ASSISTANT_TAIL, True), (_TOOL_TAIL, False), (_USER_TAIL, False)],
)
def test_continuation_flags_track_the_trailing_role(monkeypatch, messages, expected):
    captured: dict = {}
    client, transport = _transport(monkeypatch, captured)

    async def run():
        async for _ in transport.stream(
            messages = messages,
            tools = None,
            tool_choice = "auto",
            cancel_event = threading.Event(),
        ):
            pass
        await client.close()

    _drive(run())
    assert captured["body"].get("continue_final_message", False) is expected
    assert ("add_generation_prompt" in captured["body"]) is expected


@pytest.mark.parametrize(
    "provider_type, override, expected",
    [
        ("custom", None, False),
        ("custom", True, True),
        ("custom", False, False),
        ("vllm", True, True),
        ("anthropic", None, True),
        ("anthropic", False, False),
        ("openai", None, False),
    ],
)
def test_tool_result_only_continuation_follows_the_opt_in(provider_type, override, expected):
    client = ExternalProviderClient(
        provider_type = provider_type,
        base_url = "http://self-hosted.example/v1",
        api_key = "",
    )
    transport = OAICompatTransport(
        client, model = "local-model", tool_result_only_continuation = override
    )
    assert transport.tool_result_only_continuation is expected


def test_tool_result_only_continuation_folds_a_user_turn_into_the_last_tool_result(monkeypatch):
    bodies = []

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(request.content.decode("utf-8")))
        return httpx.Response(
            200,
            content = b'data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n',
            headers = {"content-type": "text/event-stream"},
        )

    monkeypatch.setattr(
        ep_mod, "_http_client", httpx.AsyncClient(transport = httpx.MockTransport(handler))
    )
    client = ExternalProviderClient(
        provider_type = "custom", base_url = "http://self-hosted.example/v1", api_key = ""
    )
    transport = OAICompatTransport(
        client, model = "local-model", tool_result_only_continuation = True
    )

    async def run():
        async for _ in transport.stream(
            messages = [{"role": "user", "content": "search the docs"}],
            tools = None,
            tool_choice = "auto",
            cancel_event = threading.Event(),
        ):
            pass
        async for _ in transport.stream(
            messages = _USER_TAIL,
            tools = None,
            tool_choice = "auto",
            cancel_event = threading.Event(),
        ):
            pass
        await client.close()

    _drive(run())
    assert [message["role"] for message in bodies[1]["messages"]] == [
        "user",
        "assistant",
        "assistant",
        "tool",
    ]
    assert bodies[1]["messages"][-1]["content"] == [
        {"type": "text", "text": "result text"},
        {"type": "text", "text": "That tool could not run."},
    ]


def test_every_round_is_fitted_again(monkeypatch):
    bodies: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(request.content.decode("utf-8")))
        return httpx.Response(
            200,
            content = b'data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n',
            headers = {"content-type": "text/event-stream"},
        )

    monkeypatch.setattr(
        ep_mod, "_http_client", httpx.AsyncClient(transport = httpx.MockTransport(handler))
    )
    client = ExternalProviderClient(
        provider_type = "vllm", base_url = "http://self-hosted.example/v1", api_key = ""
    )

    async def fitter(messages, tools = None):
        return messages[1:], 7, None

    transport = OAICompatTransport(
        client, model = "local-model", max_tokens = 64, message_fitter = fitter
    )

    async def run():
        for messages in (_ASSISTANT_TAIL, _TOOL_TAIL):
            async for _ in transport.stream(
                messages = messages, tools = None, tool_choice = "auto", cancel_event = threading.Event()
            ):
                pass
        await client.close()

    _drive(run())
    assert [len(body["messages"]) for body in bodies] == [
        len(_ASSISTANT_TAIL) - 1,
        len(_TOOL_TAIL) - 1,
    ]
    assert [body["max_tokens"] for body in bodies] == [7, 7]
