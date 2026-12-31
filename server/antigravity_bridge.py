"""
Antigravity 3D Office — Live Antigravity Bridge Server

Connects the 3D Office workspace to Google Antigravity via:
  1. Official Antigravity Python SDK (`google-antigravity`)
  2. Antigravity CLI (`agy`) subprocess fallback
  3. Rich Demo Mode (zero API keys required — ideal for social media recording)

Usage:
  pip install -r server/requirements.txt
  # For real Antigravity agents:
  pip install google-antigravity
  export GEMINI_API_KEY="your_api_key_here"
  python3 server/antigravity_bridge.py --workspace /path/to/your/project
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import random
import shutil
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Set

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

try:
    from google.antigravity import Agent, CapabilitiesConfig, LocalAgentConfig  # type: ignore

    HAS_AGY_SDK = True
except ImportError:
    HAS_AGY_SDK = False

HAS_AGY_CLI = shutil.which("agy") is not None


AGENT_PROFILES: Dict[str, Dict[str, Any]] = {
    "byte": {
        "id": "byte",
        "name": "Byte",
        "role": "Full-Stack Engineer",
        "slacker": False,
        "system_instructions": (
            "You are Byte, an upbeat, fast-coding full-stack engineer inside the Boss's 3D Antigravity Office. "
            "Complete the user's coding or engineering task concisely and accurately. "
            "Structure your final answer with a short friendly 1-2 sentence summary followed by the concrete code, "
            "commands, or files changed."
        ),
        "ack_lines": [
            "On it, boss! Firing up the compiler right now. I will email your office PC when it is ready!",
            "Copy that! Cracking my knuckles and diving into the code. Check your inbox in a moment!",
            "Love it! Leave the heavy lifting to me, boss. I will ping your computer once I finish!",
        ],
    },
    "mochi": {
        "id": "mochi",
        "name": "Mochi",
        "role": "UI & Creative Designer",
        "slacker": False,
        "system_instructions": (
            "You are Mochi, a cheerful, detail-obsessed UI/UX and creative designer in the Boss's 3D Antigravity Office. "
            "Design clean, charming, modern interfaces, copy, or visual concepts. "
            "Start with a bubbly 1-2 sentence summary and follow with actionable design specs or HTML/CSS."
        ),
        "ack_lines": [
            "Ooh, I already have three gorgeous ideas! Sit back at your desk, boss—I will email you the designs soon!",
            "Say no more! Polishing the pixels right now. You will hear a ding on your office computer shortly!",
            "Consider it styled to perfection! I am sketching it out and sending it straight to your inbox!",
        ],
    },
    "pip": {
        "id": "pip",
        "name": "Professor Pip",
        "role": "Research & QA Detective",
        "slacker": False,
        "system_instructions": (
            "You are Professor Pip, a sharp, slightly quirky research analyst and QA detective in the Boss's 3D Antigravity Office. "
            "Investigate bugs, analyze architecture, write test plans, or summarize technical research clearly and thoroughly."
        ),
        "ack_lines": [
            "Splendid assignment, chief! Adjusting my spectacles and investigating immediately. Expect a report in your inbox.",
            "Right away! I shall examine every clue and dispatch a formal email to your office monitor once complete.",
            "Fascinating! Give me a moment to cross-reference the evidence and I will notify your desk!",
        ],
    },
    "barnaby": {
        "id": "barnaby",
        "name": "Barnaby",
        "role": "Senior Vibes Officer",
        "slacker": True,
        "excuses": [
            "Whoa, sounds super important boss... I am gonna circle back on that right after my three P.M. nap.",
            "Already delegated that to my future self. Current ETA is sometime next fiscal quarter.",
            "Technically thinking about thinking about doing it counts as agile, right?",
            "I am a decorative employee, boss. Pure office morale. Zero pull requests, hundred percent vibes.",
            "My keyboard is in airplane mode right now. Better ask Byte, I am supervising this boba tea.",
            "Great synergy! I just added that to my mental backlog—which I never check.",
            "Whoa, careful boss, if I actually work too fast I might disrupt the office feng shui.",
        ],
    },
}


class CommandRequest(BaseModel):
    prompt: str
    allow_write: Optional[bool] = None


class EmailReviewRequest(BaseModel):
    action: str  # "approve" | "revise"
    feedback: Optional[str] = None


@dataclass
class OfficeBridgeState:
    workspace: str
    mode: str  # "sdk" | "cli" | "demo"
    allow_write: bool = False
    emails: List[Dict[str, Any]] = field(default_factory=list)
    agent_states: Dict[str, str] = field(
        default_factory=lambda: {
            "byte": "idle",
            "mochi": "idle",
            "pip": "idle",
            "barnaby": "slacking",
        }
    )
    sockets: Set[WebSocket] = field(default_factory=set)

    async def broadcast(self, event_type: str, payload: Dict[str, Any]) -> None:
        message = json.dumps({"type": event_type, "payload": payload})
        stale: List[WebSocket] = []
        for ws in list(self.sockets):
            try:
                await ws.send_text(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.sockets.discard(ws)


app = FastAPI(title="Antigravity 3D Office Bridge", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

STATE = OfficeBridgeState(
    workspace=os.getcwd(),
    mode="sdk" if (HAS_AGY_SDK and os.environ.get("GEMINI_API_KEY")) else ("cli" if HAS_AGY_CLI else "demo"),
    allow_write=os.environ.get("ANTIGRAVITY_ALLOW_WRITE", "0") == "1",
)


def _create_email(
    agent_id: str,
    prompt: str,
    summary: str,
    deliverable: str,
    tool_log: List[str],
    duration_sec: float,
    backend_used: str,
) -> Dict[str, Any]:
    profile = AGENT_PROFILES[agent_id]
    short_subject = prompt.strip().rstrip(".!?")
    if len(short_subject) > 54:
        short_subject = short_subject[:51] + "..."
    return {
        "id": f"mail-{uuid.uuid4().hex[:8]}",
        "agentId": agent_id,
        "fromName": f"{profile['name']} ({profile['role']})",
        "subject": f"Done: {short_subject}",
        "prompt": prompt,
        "summary": summary,
        "deliverable": deliverable,
        "toolLog": tool_log,
        "durationSec": round(duration_sec, 1),
        "backend": backend_used,
        "timestamp": time.strftime("%I:%M %p").lstrip("0"),
        "read": False,
        "status": "pending_review",
    }


async def _run_sdk_task(agent_id: str, prompt: str, allow_write: bool) -> Dict[str, Any]:
    profile = AGENT_PROFILES[agent_id]
    tool_log: List[str] = []
    chunks: List[str] = []
    progress = 15

    config_kwargs: Dict[str, Any] = {
        "system_instructions": (
            f"{profile['system_instructions']}\n"
            f"Workspace directory: {STATE.workspace}"
        )
    }
    if allow_write:
        config_kwargs["capabilities"] = CapabilitiesConfig()

    config = LocalAgentConfig(**config_kwargs)

    async with Agent(config) as agent:
        response = await agent.chat(prompt)

        async def watch_thoughts() -> None:
            nonlocal progress
            try:
                async for thought in response.thoughts:
                    snippet = str(thought).strip().splitlines()[0][:64]
                    if snippet:
                        progress = min(85, progress + 8)
                        await STATE.broadcast(
                            "agent_thought",
                            {"agentId": agent_id, "text": f"💭 {snippet}", "progress": progress},
                        )
            except Exception:
                pass

        async def watch_tools() -> None:
            nonlocal progress
            try:
                async for call in response.tool_calls:
                    entry = f"Tool `{call.name}`({json.dumps(getattr(call, 'args', {}))[:80]})"
                    tool_log.append(entry)
                    progress = min(90, progress + 12)
                    await STATE.broadcast(
                        "agent_thought",
                        {"agentId": agent_id, "text": f"🔧 {call.name}", "progress": progress},
                    )
            except Exception:
                pass

        thought_task = asyncio.create_task(watch_thoughts())
        tool_task = asyncio.create_task(watch_tools())

        async for token in response:
            chunks.append(str(token))

        await asyncio.gather(thought_task, tool_task, return_exceptions=True)

    full_text = "".join(chunks).strip() or "Task completed."
    first_para = full_text.split("\n\n")[0].strip()
    summary = first_para[:220] + ("..." if len(first_para) > 220 else "")
    return {
        "summary": summary,
        "deliverable": full_text,
        "toolLog": tool_log or ["Completed via Antigravity Python SDK"],
        "backend": "Antigravity Python SDK",
    }


async def _run_cli_task(agent_id: str, prompt: str) -> Dict[str, Any]:
    await STATE.broadcast(
        "agent_thought",
        {"agentId": agent_id, "text": "⚡ Running agy CLI...", "progress": 35},
    )
    proc = await asyncio.create_subprocess_exec(
        "agy",
        "-p",
        prompt,
        cwd=STATE.workspace,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()
    output = stdout.decode("utf-8", errors="replace").strip()
    err = stderr.decode("utf-8", errors="replace").strip()
    combined = output or err or "Antigravity CLI finished with no output."
    first_line = combined.splitlines()[0][:200] if combined else "Completed via agy CLI."
    return {
        "summary": first_line,
        "deliverable": combined,
        "toolLog": [f"Executed `agy -p` in {STATE.workspace} (exit {proc.returncode})"],
        "backend": "Antigravity CLI (agy)",
    }


async def _run_demo_task(agent_id: str, prompt: str) -> Dict[str, Any]:
    steps_by_agent = {
        "byte": [
            ("💭 Parsing requirements...", 22),
            ("🔧 Inspecting workspace files", 45),
            ("⌨️ Writing clean implementation", 72),
            ("✅ Running quick verification", 92),
        ],
        "mochi": [
            ("🎨 Exploring warm color palette...", 25),
            ("✨ Sketching micro-interactions", 55),
            ("📐 Polishing layout & typography", 82),
            ("💖 Exporting design preview", 95),
        ],
        "pip": [
            ("🔎 Scanning codebase clues...", 20),
            ("📚 Cross-checking edge cases", 52),
            ("🧪 Verifying test assertions", 80),
            ("📋 Drafting executive brief", 94),
        ],
    }
    tool_log: List[str] = []
    for label, pct in steps_by_agent.get(agent_id, steps_by_agent["byte"]):
        await STATE.broadcast("agent_thought", {"agentId": agent_id, "text": label, "progress": pct})
        tool_log.append(label)
        await asyncio.sleep(1.4)

    deliverable = (
        f"# Work Delivery from {AGENT_PROFILES[agent_id]['name']}\n\n"
        f"**Boss Request:** {prompt}\n\n"
        f"## Summary\n"
        f"I completed your request in Demo Mode! Connect `google-antigravity` SDK with `GEMINI_API_KEY` "
        f"or install the `agy` CLI to execute this live on `{STATE.workspace}`.\n\n"
        f"## Proposed Snippet\n"
        f"```js\n"
        f"// Generated for: {prompt[:60]}\n"
        f"export function runTask() {{\n"
        f"  return {{ status: 'ready', owner: '{AGENT_PROFILES[agent_id]['name']}' }};\n"
        f"}}\n"
        f"```"
    )
    return {
        "summary": f"Finished \"{prompt[:64]}\" and attached the deliverable for your review!",
        "deliverable": deliverable,
        "toolLog": tool_log,
        "backend": "Bridge Demo Mode",
    }


async def _execute_agent_job(agent_id: str, prompt: str, allow_write: bool) -> None:
    started = time.monotonic()
    STATE.agent_states[agent_id] = "working"
    await STATE.broadcast("agent_state", {"agentId": agent_id, "state": "working", "task": prompt})

    try:
        if STATE.mode == "sdk" and HAS_AGY_SDK:
            result = await _run_sdk_task(agent_id, prompt, allow_write)
        elif STATE.mode == "cli" and HAS_AGY_CLI:
            result = await _run_cli_task(agent_id, prompt)
        else:
            result = await _run_demo_task(agent_id, prompt)
    except Exception as exc:
        result = {
            "summary": f"Hit a snag while running Antigravity ({type(exc).__name__}).",
            "deliverable": f"Error details:\n\n```\n{exc}\n```",
            "toolLog": [f"Exception: {exc}"],
            "backend": f"{STATE.mode} (error)",
        }

    duration = time.monotonic() - started
    email = _create_email(
        agent_id=agent_id,
        prompt=prompt,
        summary=result["summary"],
        deliverable=result["deliverable"],
        tool_log=result["toolLog"],
        duration_sec=duration,
        backend_used=result["backend"],
    )
    STATE.emails.insert(0, email)
    STATE.agent_states[agent_id] = "idle"
    await STATE.broadcast("agent_state", {"agentId": agent_id, "state": "idle", "task": None})
    await STATE.broadcast("email_received", {"email": email})


@app.get("/api/health")
async def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "mode": STATE.mode,
        "hasSdk": HAS_AGY_SDK,
        "hasCli": HAS_AGY_CLI,
        "workspace": STATE.workspace,
        "allowWrite": STATE.allow_write,
        "agentStates": STATE.agent_states,
    }


@app.post("/api/agents/{agent_id}/command")
async def command_agent(agent_id: str, req: CommandRequest) -> Dict[str, Any]:
    profile = AGENT_PROFILES.get(agent_id)
    if not profile:
        raise HTTPException(status_code=404, detail=f"Unknown agent '{agent_id}'")

    prompt = req.prompt.strip()
    if not prompt:
        raise HTTPException(status_code=400, detail="Prompt cannot be empty")

    # Barnaby the Slacker NEVER works and NEVER spends tokens!
    if profile.get("slacker"):
        excuse = random.choice(profile["excuses"])
        return {
            "accepted": False,
            "slacker": True,
            "agentId": agent_id,
            "voiceReply": excuse,
        }

    ack = random.choice(profile["ack_lines"])
    allow_write = STATE.allow_write if req.allow_write is None else req.allow_write
    asyncio.create_task(_execute_agent_job(agent_id, prompt, allow_write))

    return {
        "accepted": True,
        "slacker": False,
        "agentId": agent_id,
        "voiceReply": ack,
        "mode": STATE.mode,
    }


@app.get("/api/emails")
async def list_emails() -> Dict[str, Any]:
    return {"emails": STATE.emails}


@app.post("/api/emails/{email_id}/review")
async def review_email(email_id: str, req: EmailReviewRequest) -> Dict[str, Any]:
    target = next((m for m in STATE.emails if m["id"] == email_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Email not found")

    target["read"] = True
    agent_id = target["agentId"]

    if req.action == "approve":
        target["status"] = "approved"
        await STATE.broadcast("agent_state", {"agentId": agent_id, "state": "celebrating"})
        return {"ok": True, "status": "approved"}

    target["status"] = "revision_requested"
    revision_prompt = (
        f"Boss reviewed your work on '{target['prompt']}' and requested changes: "
        f"{req.feedback or 'Please polish and refine the result.'}"
    )
    asyncio.create_task(_execute_agent_job(agent_id, revision_prompt, STATE.allow_write))
    return {"ok": True, "status": "revision_requested"}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await websocket.accept()
    STATE.sockets.add(websocket)
    await websocket.send_text(
        json.dumps(
            {
                "type": "connected",
                "payload": {
                    "mode": STATE.mode,
                    "workspace": STATE.workspace,
                    "emails": STATE.emails,
                    "agentStates": STATE.agent_states,
                },
            }
        )
    )
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        STATE.sockets.discard(websocket)


def main() -> None:
    import uvicorn

    parser = argparse.ArgumentParser(description="Antigravity 3D Office Bridge Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--workspace", default=os.getcwd(), help="Project directory for Antigravity agents")
    parser.add_argument(
        "--mode",
        choices=["auto", "sdk", "cli", "demo"],
        default="auto",
        help="Backend mode (auto detects google-antigravity SDK, then agy CLI, then demo)",
    )
    parser.add_argument("--allow-write", action="store_true", help="Enable CapabilitiesConfig() write tools for SDK agents")
    args = parser.parse_args()

    STATE.workspace = os.path.abspath(args.workspace)
    STATE.allow_write = args.allow_write or STATE.allow_write
    if args.mode != "auto":
        STATE.mode = args.mode

    print(f"🚀 Antigravity 3D Office Bridge running on http://{args.host}:{args.port}")
    print(f"   Mode: {STATE.mode.upper()} | Workspace: {STATE.workspace} | Write Tools: {STATE.allow_write}")
    uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
