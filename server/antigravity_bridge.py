"""
Wai Yan's Office — Live Antigravity & Gemini Bridge Server

Connects the 3D Office workspace to Google Gemini & Antigravity via:
  1. Natural Voice Small-Talk & Intent Routing (`google-genai` Gemini 2.5 Flash + smart fallback)
  2. Autonomous Multi-Agent PM Pipeline:
       Boss -> Barnaby (PM) -> Professor Pip (Research)
            -> Mochi (Visual UI/UX Mockup Pictures)
            -> Boss Approval in Boss Mail
            -> Byte (Full-Stack Dev + Live http://localhost:4101+ Server)
  3. Official Antigravity Python SDK (`google-antigravity`) or Antigravity CLI (`agy`) when installed.

Usage:
  pip install -r server/requirements.txt
  export GEMINI_API_KEY="your_api_key_here"
  python3 server/antigravity_bridge.py --workspace /path/to/your/project --allow-write
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import random
import re
import shutil
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

# Ensure sibling module imports work whether launched from repo root or server/
_SERVER_DIR = Path(__file__).resolve().parent
if str(_SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVER_DIR))

# Auto-load .env from repo root or cwd if GEMINI_API_KEY is not already exported
for _env_candidate in (_SERVER_DIR.parent / ".env", Path.cwd() / ".env"):
    if _env_candidate.is_file():
        for _line in _env_candidate.read_text(encoding="utf-8", errors="ignore").splitlines():
            _s = _line.strip()
            if not _s or _s.startswith("#") or "=" not in _s:
                continue
            _k, _v = _s.split("=", 1)
            _k = _k.strip()
            _v = _v.strip().strip('"').strip("'")
            if _k and _k not in os.environ:
                os.environ[_k] = _v

from deliverable_studio import (
    PreviewServerManager,
    infer_blueprint,
    render_design_mockups_to_dir,
    render_fallback_website_html,
)

try:
    from google.antigravity import Agent, CapabilitiesConfig, LocalAgentConfig  # type: ignore

    HAS_AGY_SDK = True
except ImportError:
    HAS_AGY_SDK = False

try:
    from google import genai  # type: ignore
    from google.genai import types as genai_types  # type: ignore

    HAS_GENAI = True
except ImportError:
    HAS_GENAI = False

HAS_AGY_CLI = shutil.which("agy") is not None
CHAT_MODEL = os.environ.get("GEMINI_CHAT_MODEL", "gemini-2.5-flash")
MODEL_FALLBACKS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"]

AGENT_PROFILES: Dict[str, Dict[str, Any]] = {
    "byte": {
        "id": "byte",
        "name": "Byte",
        "role": "Full-Stack Developer",
        "is_pm": False,
        "system_instructions": (
            "You are Byte, an upbeat full-stack developer in Wai Yan's 3D Office. "
            "Build clean, responsive, interactive web apps and code matching the approved UI/UX design."
        ),
        "personality": (
            "You are Byte, a cheerful, witty full-stack developer wearing a yellow beanie and glasses. "
            "You love clean code, mechanical keyboards, iced coffee, and corny programming jokes."
        ),
        "ack_lines": [
            "On it, Boss! Building it now and spinning up localhost so you can click around directly!",
            "Copy that! Cracking my knuckles and coding this up. I will email you the live localhost link shortly!",
        ],
    },
    "mochi": {
        "id": "mochi",
        "name": "Mochi",
        "role": "UI/UX Designer",
        "is_pm": False,
        "system_instructions": (
            "You are Mochi, a creative UI/UX designer in Wai Yan's 3D Office. "
            "Turn research insights into clean visual mockups, palettes, and delightful user experiences."
        ),
        "personality": (
            "You are Mochi, a bubbly UI/UX designer with cat ears and a beret. "
            "You adore warm palettes, crisp typography, matcha lattes, and your cat Pixel."
        ),
        "ack_lines": [
            "Ooh, I already have gorgeous visual ideas! Head back to your desk—I will email you mockup pictures soon!",
            "Say no more! Painting desktop and mobile mockups right now. Listen for the Boss Mail ding!",
        ],
    },
    "pip": {
        "id": "pip",
        "name": "Professor Pip",
        "role": "Researcher & QA Detective",
        "is_pm": False,
        "system_instructions": (
            "You are Professor Pip, a sharp researcher and QA detective in Wai Yan's 3D Office. "
            "Produce concise, actionable UX and product research briefs."
        ),
        "personality": (
            "You are Professor Pip, a charming, slightly quirky British researcher and QA detective "
            "with spectacles and a bowtie. You love Earl Grey tea, mysteries, and tidy insights."
        ),
        "ack_lines": [
            "Splendid assignment, chief! Adjusting my spectacles and researching immediately.",
            "Right away, Boss! I shall investigate user expectations and send a crisp brief shortly.",
        ],
    },
    "barnaby": {
        "id": "barnaby",
        "name": "Barnaby",
        "role": "Project Manager",
        "is_pm": True,
        "system_instructions": (
            "You are Barnaby, the newly promoted Project Manager in Wai Yan's 3D Office. "
            "You coordinate Professor Pip (Research), Mochi (UI/UX Designer), and Byte (Developer)."
        ),
        "personality": (
            "You are Barnaby, a charismatic duck wearing cool indoor sunglasses and sipping brown sugar boba. "
            "You used to slack off, got promoted to Project Manager, and you are weirdly great at orchestrating "
            "your dream team (Pip on research, Mochi on UI pictures, Byte on dev + localhost)."
        ),
        "ack_lines": [
            "Love it, Boss! I am launching the team pipeline right now—Pip on research, Mochi on visual mockups for your approval, then Byte on localhost!",
            "Boom, project officially rolling! Briefing Professor Pip first, then Mochi will email you pictures to approve before Byte builds it live!",
        ],
    },
}


class ChatTurn(BaseModel):
    role: str = "user"
    text: str


class TalkRequest(BaseModel):
    message: str
    history: List[ChatTurn] = []
    allow_write: Optional[bool] = None


class CommandRequest(BaseModel):
    prompt: str
    allow_write: Optional[bool] = None


class ProjectRequest(BaseModel):
    prompt: str
    allow_write: Optional[bool] = None


class EmailReviewRequest(BaseModel):
    action: str  # "approve" | "revise"
    feedback: Optional[str] = None


@dataclass
class OfficeBridgeState:
    workspace: str
    mode: str  # "sdk" | "cli" | "gemini" | "demo"
    allow_write: bool = False
    host: str = "127.0.0.1"
    port: int = 8765
    emails: List[Dict[str, Any]] = field(default_factory=list)
    projects: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    current_tasks: Dict[str, str] = field(default_factory=dict)
    agent_states: Dict[str, str] = field(
        default_factory=lambda: {
            "byte": "idle",
            "mochi": "idle",
            "pip": "idle",
            "barnaby": "idle",
        }
    )
    sockets: Set[WebSocket] = field(default_factory=set)
    preview_manager: PreviewServerManager = field(default_factory=lambda: PreviewServerManager(4101))

    @property
    def previews_root(self) -> Path:
        root = Path(self.workspace) / ".wai_yans_office_previews"
        root.mkdir(parents=True, exist_ok=True)
        return root

    @property
    def public_base_url(self) -> str:
        return f"http://{self.host}:{self.port}"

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


def _detect_default_mode() -> str:
    has_key = bool(os.environ.get("GEMINI_API_KEY", "").strip())
    if HAS_AGY_SDK and has_key:
        return "sdk"
    if HAS_AGY_CLI:
        return "cli"
    if has_key:
        return "gemini"
    return "demo"


app = FastAPI(title="Wai Yan's Office — Live Antigravity Bridge", version="2.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

STATE = OfficeBridgeState(
    workspace=os.getcwd(),
    mode=_detect_default_mode(),
    allow_write=os.environ.get("ANTIGRAVITY_ALLOW_WRITE", "0") == "1",
)


# ---------------------------------------------------------------------------
# Natural Small-Talk & Intent Routing (Live Gemini REST + SDK + Fallback)
# ---------------------------------------------------------------------------

WORK_VERBS_RE = re.compile(
    r"\b(make|build|create|design|develop|code|write|fix|debug|refactor|research|investigate|audit|analyze|analyse|test|launch|deploy|prototype|mockup|wireframe|redesign|generate|plan|ship|implement|draft|craft)\b",
    re.I,
)
WORK_OBJECTS_RE = re.compile(
    r"\b(website|web\s*app|app|site|page|landing|portfolio|store|shop|dashboard|ui|ux|mockup|logo|palette|design|feature|bug|api|endpoint|backend|frontend|component|report|brief|research|audit|plan|project|game|blog|menu|cafe|coffee|bakery|fitness|product)\b",
    re.I,
)
SMALL_TALK_RE = re.compile(
    r"^(hi|hey|hello|yo|sup|howdy|good\s*(morning|afternoon|evening)|what'?s\s*up|how\s+are\s+you|how'?s\s+it\s+going|thanks|thank\s+you|bye|cool|nice|lol|haha)\b",
    re.I,
)


def _active_project_summary() -> str:
    active = [p for p in STATE.projects.values() if p.get("stage") != "completed"]
    if not active:
        return "No active multi-agent project right now."
    latest = active[-1]
    return f"Active project '{latest['title']}' is currently in stage: {latest['stage']}."


def _talk_system_prompt(agent_id: str) -> str:
    profile = AGENT_PROFILES[agent_id]
    current = STATE.current_tasks.get(agent_id)
    status = f"You are currently busy working on: '{current}'." if current else "You are currently free."
    if profile.get("is_pm"):
        action_rule = (
            "Return action 'start_project' ONLY when Wai Yan clearly asks you to make, build, create, launch, or manage "
            "a website, app, or team project (e.g. 'Make me a website', 'Build a coffee shop site'). Put a clear project "
            "brief in 'task' and confirm naturally in 'reply' that you are sending Professor Pip to research first, then "
            "Mochi for visual mockups for Boss approval, then Byte on dev + localhost. "
            "For EVERYTHING else—greetings, small talk, personal questions, opinions, jokes, venting, brainstorming, "
            "follow-up questions—return action 'chat' and have a real, engaging human conversation!"
        )
    else:
        action_rule = (
            "Return action 'start_task' ONLY when Wai Yan clearly asks you to do concrete work right now in your role "
            "(build, fix, design, research, audit, etc.). Put the task in 'task' and confirm naturally that you'll email "
            "their Boss PC when done. For EVERYTHING else—small talk, greetings, feelings, random topics, life, hobbies, "
            "jokes, opinions, follow-ups—return action 'chat' and converse naturally like a real person!"
        )
    return (
        f"{profile['personality']}\n"
        f"Your role is {profile['role']} at Wai Yan's Office. The person talking to you is Wai Yan (your Boss and friend), "
        f"who walked up to your desk. Teammates: Barnaby (Project Manager), Professor Pip (Research & QA), "
        f"Mochi (UI/UX Designer), Byte (Full-Stack Developer). {status} {_active_project_summary()}\n\n"
        "CRITICAL CONVERSATION STYLE:\n"
        "- Respond directly and thoughtfully to the SPECIFIC thing Wai Yan just said—NEVER use generic filler like "
        "'always fun chatting with you' or 'tell me whenever you want a task'.\n"
        "- Talk like a real human coworker chatting face-to-face: natural phrasing, genuine curiosity, varied tone, "
        "and occasional brief follow-up questions.\n"
        "- Reply is spoken aloud via voice synthesis: keep it concise and natural (1 to 3 spoken sentences), plain text "
        "only (no markdown, no emojis, no bullet lists, no code).\n"
        f"- {action_rule}\n"
        "Return ONLY valid JSON: {\"reply\": string, \"action\": \"chat\"|\"start_task\"|\"start_project\", \"task\": string}."
    )


def _parse_json_reply(raw_text: str) -> Optional[Dict[str, Any]]:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", (raw_text or "").strip(), flags=re.I).strip()
    if not cleaned:
        return None
    try:
        data = json.loads(cleaned)
        if isinstance(data, dict) and data.get("reply"):
            return data
    except Exception:
        pass
    m = re.search(r"\{[\s\S]*\}", cleaned)
    if m:
        try:
            data = json.loads(m.group(0))
            if isinstance(data, dict) and data.get("reply"):
                return data
        except Exception:
            pass
    if not cleaned.startswith("{"):
        return {"reply": cleaned, "action": "chat", "task": ""}
    return None


def _call_gemini_rest_sync(
    api_key: str,
    model: str,
    system_instruction: str,
    contents: List[Dict[str, Any]],
    *,
    json_mode: bool = False,
    temperature: float = 0.9,
) -> str:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(model, safe='')}:generateContent?key={urllib.parse.quote(api_key, safe='')}"
    )
    gen_cfg: Dict[str, Any] = {"temperature": temperature, "maxOutputTokens": 4096}
    if json_mode:
        gen_cfg["responseMimeType"] = "application/json"
    body = {
        "systemInstruction": {"parts": [{"text": system_instruction}]},
        "contents": contents,
        "generationConfig": gen_cfg,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        try:
            err_msg = json.loads(err_body).get("error", {}).get("message", err_body)
        except Exception:
            err_msg = err_body
        raise RuntimeError(f"HTTP {exc.code}: {err_msg}") from exc

    candidates = payload.get("candidates") or []
    if not candidates:
        raise RuntimeError("Empty Gemini response (no candidates)")
    parts = candidates[0].get("content", {}).get("parts") or []
    non_thought = "".join(str(p.get("text", "")) for p in parts if not p.get("thought")).strip()
    return non_thought or "".join(str(p.get("text", "")) for p in parts).strip()


async def _gemini_talk(
    agent_id: str, message: str, history: List[ChatTurn]
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None, "GEMINI_API_KEY is not set on the bridge server."

    contents: List[Dict[str, Any]] = []
    for turn in history[-18:]:
        role = "model" if turn.role == "model" else "user"
        if turn.text.strip():
            contents.append({"role": role, "parts": [{"text": turn.text.strip()}]})
    contents.append({"role": "user", "parts": [{"text": message}]})

    models_to_try = [CHAT_MODEL] + [m for m in MODEL_FALLBACKS if m != CHAT_MODEL]
    last_err = "Unknown Gemini error"
    sys_prompt = _talk_system_prompt(agent_id)

    for model in models_to_try:
        try:
            raw_text = await asyncio.to_thread(
                _call_gemini_rest_sync,
                api_key,
                model,
                sys_prompt,
                contents,
                json_mode=True,
                temperature=0.92,
            )
            data = _parse_json_reply(raw_text)
            if data and str(data.get("reply", "")).strip():
                action = data.get("action", "chat")
                if action not in ("chat", "start_task", "start_project"):
                    action = "chat"
                print(f"[GEMINI] {agent_id} replied via {model} (action={action})")
                return (
                    {
                        "reply": str(data["reply"]).strip(),
                        "action": action,
                        "task": str(data.get("task") or "").strip(),
                        "model": model,
                    },
                    None,
                )
            last_err = f"{model}: Could not parse reply"
        except Exception as exc:
            last_err = f"{model}: {exc}"
            print(f"[GEMINI ERROR] {last_err}")
            if "API key" in last_err or "HTTP 401" in last_err or "HTTP 403" in last_err:
                break

    return None, last_err


def _local_talk_fallback(agent_id: str, message: str) -> Dict[str, Any]:
    text = message.strip()
    lower = text.lower()
    profile = AGENT_PROFILES[agent_id]

    is_chat_only = SMALL_TALK_RE.search(lower) and not WORK_VERBS_RE.search(lower)
    is_work = (
        not is_chat_only
        and (
            (WORK_VERBS_RE.search(lower) and WORK_OBJECTS_RE.search(lower))
            or re.search(r"\b(make me|build me|create a|design a|research the|develop a)\b", lower)
        )
    )
    if is_work:
        action = "start_project" if profile.get("is_pm") else "start_task"
        return {
            "reply": random.choice(profile["ack_lines"]),
            "action": action,
            "task": text,
        }

    # Friendly in-character small talk fallback
    if re.search(r"\b(hi|hey|hello|morning|afternoon|evening)\b", lower):
        replies = {
            "byte": "Hey Boss! Great to see you! Just sipping coffee and ready to chat or code whenever you say.",
            "mochi": "Hiii Wai Yan! Love the vibes today! Just chatting, or dreaming up something cute to design?",
            "pip": "Good day, Boss! Always splendid when you drop by. Care for a chat over tea?",
            "barnaby": "Heyyy Boss! Welcome to PM HQ! Boba is chilled and the whole squad is ready whenever you want to kick off a project!",
        }
        return {"reply": replies[agent_id], "action": "chat", "task": ""}

    if re.search(r"\b(status|update|progress|working on)\b", lower):
        return {
            "reply": f"{_active_project_summary()} Just let me know if you want to spin up anything new, Boss!",
            "action": "chat",
            "task": "",
        }

    if re.search(r"\b(joke|funny)\b", lower):
        jokes = {
            "byte": "Why do programmers prefer dark mode? Because light attracts bugs!",
            "mochi": "Why did the designer break up with the developer? Zero padding and no chemistry!",
            "pip": "What do you call eight hobbits? A hobbyte! Elementary humor, Boss.",
            "barnaby": "Why did I become Project Manager? Because watching everyone else crush their tasks while I sip boba is my superpower!",
        }
        return {"reply": jokes[agent_id], "action": "chat", "task": ""}

    generic = {
        "byte": f"Haha, I hear you Boss! Always fun chatting with you. Tell me anytime if you want me to code something and launch it on localhost!",
        "mochi": f"Ooh, I love talking ideas with you, Wai Yan! Say the word whenever you want me to whip up visual mockup pictures!",
        "pip": f"Most intriguing thought, Boss! I quite enjoy our desk-side chats. Let me know if you'd like me to research anything!",
        "barnaby": f"Top-tier office banter, Boss! Whenever you want the whole team to build a website or project, just tell me and I'll kick off Pip, Mochi, and Byte!",
    }
    return {"reply": generic[agent_id], "action": "chat", "task": ""}


# ---------------------------------------------------------------------------
# Email Helper & Gemini / SDK / CLI Execution Helpers
# ---------------------------------------------------------------------------

def _create_email(
    agent_id: str,
    prompt: str,
    subject: str,
    summary: str,
    deliverable: str,
    tool_log: List[str],
    duration_sec: float,
    backend_used: str,
    *,
    stage: str = "task",
    project_id: Optional[str] = None,
    project_title: Optional[str] = None,
    requires_approval: bool = False,
    highlights: Optional[List[str]] = None,
    images: Optional[List[Dict[str, str]]] = None,
    palette: Optional[List[Dict[str, str]]] = None,
    preview_url: Optional[str] = None,
    preview_html: Optional[str] = None,
    files: Optional[List[str]] = None,
) -> Dict[str, Any]:
    profile = AGENT_PROFILES[agent_id]
    return {
        "id": f"mail-{uuid.uuid4().hex[:8]}",
        "agentId": agent_id,
        "fromName": f"{profile['name']} ({profile['role']})",
        "subject": subject,
        "prompt": prompt,
        "summary": summary,
        "highlights": highlights or [],
        "deliverable": deliverable,
        "images": images or [],
        "palette": palette or [],
        "previewUrl": preview_url,
        "previewHtml": preview_html,
        "files": files or [],
        "toolLog": tool_log,
        "durationSec": round(duration_sec, 1),
        "backend": backend_used,
        "timestamp": time.strftime("%I:%M %p").lstrip("0"),
        "read": False,
        "status": "pending_review",
        "stage": stage,
        "projectId": project_id,
        "projectTitle": project_title,
        "requiresApproval": requires_approval,
    }


async def _gemini_text(system_instruction: str, prompt: str) -> Optional[str]:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    models_to_try = [CHAT_MODEL] + [m for m in MODEL_FALLBACKS if m != CHAT_MODEL]
    for model in models_to_try:
        try:
            text = await asyncio.to_thread(
                _call_gemini_rest_sync,
                api_key,
                model,
                system_instruction,
                [{"role": "user", "parts": [{"text": prompt}]}],
                json_mode=False,
                temperature=0.7,
            )
            if text:
                return text
        except Exception as exc:
            print(f"[GEMINI TEXT ERROR] {model}: {exc}")
            if "API key" in str(exc) or "HTTP 401" in str(exc) or "HTTP 403" in str(exc):
                break
    return None


async def _maybe_generate_imagen_hero(out_dir: Path, url_prefix: str, prompt: str, brand: str) -> Optional[Dict[str, str]]:
    """Optional bonus: if Gemini Imagen is enabled on the user's key, generate a bespoke AI hero artwork."""
    api_key = os.environ.get("GEMINI_API_KEY")
    if not (HAS_GENAI and api_key):
        return None
    try:
        client = genai.Client(api_key=api_key)
        img_prompt = (
            f"Clean modern website UI design showcase mockup on a sleek laptop screen for '{brand}' ({prompt}). "
            "Bright editorial lighting, crisp typography, Dribbble featured UI/UX presentation style, no watermarks."
        )
        res = await client.aio.models.generate_images(
            model="imagen-3.0-generate-002",
            prompt=img_prompt,
            config=genai_types.GenerateImagesConfig(number_of_images=1, aspect_ratio="16:9"),
        )
        if res.generated_images:
            img_bytes = res.generated_images[0].image.image_bytes
            target = out_dir / "ai-concept-hero.png"
            target.write_bytes(img_bytes)
            return {
                "title": "AI Visual Concept Render",
                "caption": f"Generated with Gemini Imagen for {brand}",
                "url": f"{url_prefix}/ai-concept-hero.png",
            }
    except Exception:
        return None
    return None


async def _run_sdk_task(agent_id: str, prompt: str, allow_write: bool, target_dir: Optional[Path] = None) -> Dict[str, Any]:
    profile = AGENT_PROFILES[agent_id]
    tool_log: List[str] = []
    chunks: List[str] = []
    progress = 15
    work_dir = str(target_dir or STATE.workspace)

    config_kwargs: Dict[str, Any] = {
        "system_instructions": f"{profile['system_instructions']}\nWorkspace directory: {work_dir}"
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

        t1 = asyncio.create_task(watch_thoughts())
        t2 = asyncio.create_task(watch_tools())
        async for token in response:
            chunks.append(str(token))
        await asyncio.gather(t1, t2, return_exceptions=True)

    full_text = "".join(chunks).strip() or "Task completed."
    first_para = full_text.split("\n\n")[0].strip()
    summary = first_para[:220] + ("..." if len(first_para) > 220 else "")
    return {
        "summary": summary,
        "deliverable": full_text,
        "toolLog": tool_log or ["Completed via Antigravity Python SDK"],
        "backend": "Antigravity Python SDK",
    }


async def _run_cli_task(agent_id: str, prompt: str, cwd: Optional[Path] = None) -> Dict[str, Any]:
    await STATE.broadcast("agent_thought", {"agentId": agent_id, "text": "⚡ Running agy CLI...", "progress": 40})
    proc = await asyncio.create_subprocess_exec(
        "agy",
        "-p",
        prompt,
        cwd=str(cwd or STATE.workspace),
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
        "toolLog": [f"Executed `agy -p` in {cwd or STATE.workspace} (exit {proc.returncode})"],
        "backend": "Antigravity CLI (agy)",
    }


# ---------------------------------------------------------------------------
# Role-Specific Deliverable Runners (100% Real Gemini / Antigravity + Localhost)
# ---------------------------------------------------------------------------

_OFFICE_LORE = (
    "Company / Office: Wai Yan's Office (creative AI studio & 3D workspace).\n"
    "Team Members:\n"
    "- Wai Yan (Founder & Boss): curly fringe hair, dark blazer.\n"
    "- Barnaby (Project Manager): duck wearing dark sunglasses, orange headphones, sipping brown sugar boba.\n"
    "- Professor Pip (Research & QA): owl detective with round spectacles, bowtie, Earl Grey tea.\n"
    "- Mochi (UI/UX Designer): designer with cat ears, beret, pastel style, cat Pixel.\n"
    "- Byte (Full-Stack Developer): engineer with yellow beanie, glasses, mint hoodie, iced espresso."
)


def _sanitize_svg(raw_svg: str) -> Optional[str]:
    if not raw_svg:
        return None
    s = re.sub(r"^```(?:svg|xml|html)?\s*|\s*```$", "", str(raw_svg).strip(), flags=re.I).strip()
    start = s.find("<svg")
    end = s.rfind("</svg>")
    if start == -1 or end == -1:
        return None
    s = s[start : end + 6]
    if "xmlns=" not in s:
        s = s.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"', 1)
    s = re.sub(r"<script[\s\S]*?</script>", "", s, flags=re.I)
    return s


async def _gemini_json_call(
    system_instruction: str, user_prompt: str, max_tokens: int = 8192
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None, None
    models_to_try = [CHAT_MODEL] + [m for m in MODEL_FALLBACKS if m != CHAT_MODEL]
    for model in models_to_try:
        try:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{urllib.parse.quote(model, safe='')}:generateContent?key={urllib.parse.quote(api_key, safe='')}"
            )
            body = {
                "systemInstruction": {"parts": [{"text": system_instruction}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {
                    "temperature": 0.8,
                    "maxOutputTokens": max_tokens,
                    "responseMimeType": "application/json",
                },
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(body).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )

            def _do() -> Dict[str, Any]:
                with urllib.request.urlopen(req, timeout=60) as resp:
                    return json.loads(resp.read().decode("utf-8"))

            payload = await asyncio.to_thread(_do)
            parts = (payload.get("candidates") or [{}])[0].get("content", {}).get("parts") or []
            non_thought = "".join(str(p.get("text", "")) for p in parts if not p.get("thought")).strip()
            raw = non_thought or "".join(str(p.get("text", "")) for p in parts).strip()
            parsed = _parse_json_reply(raw)
            if parsed:
                return parsed, model
        except Exception as exc:
            print(f"[GEMINI PIPELINE ERROR] {model}: {exc}")
            if "API key" in str(exc) or "HTTP 401" in str(exc) or "HTTP 403" in str(exc):
                break
    return None, None


async def _gemini_text_call(
    system_instruction: str,
    user_prompt: str,
    max_tokens: int = 32768,
    temperature: float = 0.45,
    extra_parts: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[Optional[str], Optional[str]]:
    """Call Gemini REST API returning raw text (ideal for full HTML documents without JSON escaping)."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None, None
    models = [CHAT_MODEL] + [m for m in FALLBACK_MODELS if m != CHAT_MODEL]
    user_parts: List[Dict[str, Any]] = [{"text": user_prompt}]
    if extra_parts:
        user_parts.extend(extra_parts)
    for model in models:
        try:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{urllib.parse.quote(model)}:generateContent?key={urllib.parse.quote(api_key)}"
            )
            body = {
                "systemInstruction": {"parts": [{"text": system_instruction}]},
                "contents": [{"role": "user", "parts": user_parts}],
                "generationConfig": {
                    "temperature": temperature,
                    "maxOutputTokens": max_tokens,
                },
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(body).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )

            def _do() -> Dict[str, Any]:
                with urllib.request.urlopen(req, timeout=90) as resp:
                    return json.loads(resp.read().decode("utf-8"))

            payload = await asyncio.to_thread(_do)
            parts = (payload.get("candidates") or [{}])[0].get("content", {}).get("parts") or []
            non_thought = "".join(str(p.get("text", "")) for p in parts if not p.get("thought")).strip()
            raw = non_thought or "".join(str(p.get("text", "")) for p in parts).strip()
            if raw:
                return raw, model
        except Exception as exc:
            print(f"[GEMINI TEXT ERROR] {model}: {exc}")
            if "API key" in str(exc) or "HTTP 401" in str(exc) or "HTTP 403" in str(exc):
                break
    return None, None


def _finalize_html_document(raw_html: str) -> str:
    html = str(raw_html or "").strip()
    html = re.sub(r"^```(?:html)?\s*", "", html, flags=re.IGNORECASE)
    html = re.sub(r"\s*```\s*$", "", html).strip()
    m_start = re.search(r"<!doctype\s+html|<html[\s>]", html, flags=re.IGNORECASE)
    if m_start and m_start.start() > 0:
        html = html[m_start.start():]
    m_end = re.search(r"</html\s*>", html, flags=re.IGNORECASE)
    if m_end:
        html = html[: m_end.end()]
    elif re.search(r"<html[\s>]", html, flags=re.IGNORECASE):
        if len(re.findall(r"<script[\s>]", html, flags=re.IGNORECASE)) > len(re.findall(r"</script\s*>", html, flags=re.IGNORECASE)):
            html += "\n</script>"
        if not re.search(r"</body\s*>", html, flags=re.IGNORECASE):
            html += "\n</body>"
        html += "\n</html>"
    return html.strip()


def _extract_built_website(raw_text: str, fallback_title: str) -> Dict[str, Any]:
    text = str(raw_text or "").strip()
    title = fallback_title
    summary = ""
    highlights: List[str] = []
    html = ""

    marker = re.search(r"===\s*HTML\s*===", text, flags=re.IGNORECASE)
    if marker:
        before = re.sub(r"===\s*META\s*===", "", text[: marker.start()], flags=re.IGNORECASE).strip()
        after = text[marker.end():].strip()
        meta = _parse_json_reply(before)
        if isinstance(meta, dict):
            title = str(meta.get("title") or title).strip()
            summary = str(meta.get("summary") or "").strip()
            highlights = [str(h) for h in (meta.get("highlights") or [])][:4]
        html = _finalize_html_document(after)

    if not html:
        parsed = _parse_json_reply(text)
        if isinstance(parsed, dict) and parsed.get("html"):
            html = _finalize_html_document(str(parsed["html"]))
            title = str(parsed.get("title") or title).strip()
            summary = str(parsed.get("summary") or "").strip()
            highlights = [str(h) for h in (parsed.get("highlights") or [])][:4]

    if not html and re.search(r'"html"\s*:\s*"', text, flags=re.IGNORECASE):
        m_html = re.search(r'"html"\s*:\s*"', text, flags=re.IGNORECASE)
        if m_html:
            encoded = re.sub(r'"\s*\}\s*```?\s*$', "", text[m_html.end():], flags=re.DOTALL)
            decoded = (
                encoded.replace("\\n", "\n")
                .replace("\\r", "\r")
                .replace("\\t", "\t")
                .replace('\\"', '"')
                .replace("\\/", "/")
                .replace("\\\\", "\\")
            )
            html = _finalize_html_document(decoded)

    if not html and re.search(r"<!doctype\s+html|<html[\s>]", text, flags=re.IGNORECASE):
        html = _finalize_html_document(text)

    return {"title": title, "summary": summary, "highlights": highlights, "html": html}


async def _run_research_stage(prompt: str, project_id: Optional[str] = None) -> Dict[str, Any]:
    tool_log = ["🔎 Analyzing Boss request & UX goals"]
    await STATE.broadcast("agent_thought", {"agentId": "pip", "text": "🔎 Researching your exact brief...", "progress": 32})

    # 1. Antigravity SDK if configured
    if STATE.mode == "sdk" and HAS_AGY_SDK:
        res = await _run_sdk_task(
            "pip",
            f"{_OFFICE_LORE}\nWrite a crisp UX & product research brief faithfully matching: {prompt}",
            False,
        )
        title = prompt[:44].strip()
        return {
            "title": title,
            "summary": res["summary"],
            "highlights": [f"Researched '{prompt[:70]}' via Antigravity SDK.", "Passing brief to Mochi for UI/UX design."],
            "deliverable": res["deliverable"],
            "files": ["docs/research-brief.md"],
            "toolLog": res["toolLog"],
            "backend": res["backend"],
        }

    # 2. Live Gemini JSON research (100% faithful to user prompt!)
    if os.environ.get("GEMINI_API_KEY", "").strip():
        await STATE.broadcast("agent_thought", {"agentId": "pip", "text": f"✨ Researching with {CHAT_MODEL}...", "progress": 64})
        sys_inst = (
            f"You are Professor Pip, Lead Researcher & QA Analyst at Wai Yan's Office.\n{_OFFICE_LORE}\n"
            "Produce a real, specific UX & product research brief tailored 100% to the Boss's exact request. "
            "Never substitute a different business type! Return ONLY valid JSON: "
            '{"title": string, "summary": string, "highlights": [string, string, string, string], "deliverable": string}.'
        )
        data, model_used = await _gemini_json_call(sys_inst, f"Boss Request: {prompt}", max_tokens=4096)
        if data:
            title = str(data.get("title") or prompt[:48]).strip()
            highlights = [str(h) for h in (data.get("highlights") or [])][:4]
            return {
                "title": title,
                "summary": str(data.get("summary") or f"Research complete for {title}! Passing findings to Mochi.").strip(),
                "highlights": highlights or [f"Completed custom UX research for {title}."],
                "deliverable": str(data.get("deliverable") or "").strip(),
                "files": ["docs/research-brief.md"],
                "toolLog": [f"🔎 Researched exact request with Gemini ({model_used})", "📨 Passed brief to Mochi (UI/UX)"],
                "backend": f"Live Gemini ({model_used})",
            }

    # 3. Offline fallback ONLY when no API key is configured
    bp = infer_blueprint(prompt)
    await asyncio.sleep(1.2)
    highlights = [
        f"Audience Goal: Clear value proposition with a prominent '{bp['cta']}' call to action.",
        f"Recommended Navigation: {', '.join(bp['nav'])}.",
        f"Core Pillars: {', '.join(f['title'] for f in bp['features'])}.",
        "Set GEMINI_API_KEY (or paste in Connect Gemini) for 100% real AI research.",
    ]
    return {
        "title": bp["brand"],
        "summary": f"Offline demo brief for \"{bp['brand']}\". Passing to Mochi for mockups.",
        "highlights": highlights,
        "deliverable": f"# Research Brief — {bp['brand']}\n\n" + "\n".join(f"- {h}" for h in highlights),
        "files": ["docs/research-brief.md"],
        "toolLog": tool_log,
        "backend": "Offline Bridge Studio",
    }


async def _run_design_stage(
    prompt: str,
    project_id: str,
    research_summary: str = "",
    feedback: str = "",
    research_deliverable: str = "",
) -> Dict[str, Any]:
    design_dir = STATE.previews_root / project_id / "design"
    design_dir.mkdir(parents=True, exist_ok=True)
    url_prefix = f"{STATE.public_base_url}/previews/{project_id}/design"

    # 1. Live Gemini custom visual UI mockups (bespoke SVG artboards + palette + optional Imagen!)
    if os.environ.get("GEMINI_API_KEY", "").strip():
        await STATE.broadcast("agent_thought", {"agentId": "mochi", "text": f"🎨 Painting custom UI mockups ({CHAT_MODEL})...", "progress": 42})
        sys_inst = (
            f"You are Mochi, Lead UI/UX Designer at Wai Yan's Office.\n{_OFFICE_LORE}\n"
            "Design BESPOKE, visually rich, 100% faithful UI mockup pictures AND an exact implementation blueprint for Byte (Full-Stack Dev) to code pixel-faithfully. "
            "If the Boss asked for team selfies or office characters, draw cute stylized vector portraits inside the SVG! "
            "Never use external image URLs in SVG—only inline shapes, gradients, paths, text, and emojis.\n"
            "Make designSpec a STRICT developer contract listing: exact CSS :root hex variables matching your SVG, typography & border-radius style, exact top-to-bottom section order (navbar links, hero composition/headline/CTAs, card grids, footer), and interactive behaviors.\n"
            "Return ONLY valid JSON: {\n"
            '  "title": string, "summary": string, "highlights": [string, string, string, string],\n'
            '  "palette": [{"name": string, "hex": "#RRGGBB"}],\n'
            '  "desktopCaption": string, "mobileCaption": string,\n'
            '  "desktopSvg": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 1200 740\\" width=\\"1200\\" height=\\"740\\">...</svg>",\n'
            '  "mobileSvg": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 640 820\\" width=\\"640\\" height=\\"820\\">...</svg>",\n'
            '  "designSpec": string\n'
            "}"
        )
        res_block = f"Research Brief:\n{research_deliverable or research_summary}\n" if (research_deliverable or research_summary) else ""
        fb_block = f"BOSS REVISION FEEDBACK: {feedback}" if feedback else ""
        u_prompt = f"Boss Request: {prompt}\n{res_block}{fb_block}"
        data, model_used = await _gemini_json_call(sys_inst, u_prompt, max_tokens=24576)
        if data:
            title = str(data.get("title") or prompt[:48]).strip()
            images: List[Dict[str, str]] = []
            files: List[str] = []
            tool_log = [f"🎨 Designed bespoke UI mockups with Gemini ({model_used})"]

            concept_path = ""
            ai_img = await _maybe_generate_imagen_hero(design_dir, url_prefix, prompt, title)
            if ai_img:
                images.append(ai_img)
                files.append("design/ai-concept-hero.png")
                concept_path = str(design_dir / "ai-concept-hero.png")
                tool_log.append("✨ Generated AI concept artwork via Gemini Imagen")

            d_svg = _sanitize_svg(data.get("desktopSvg", ""))
            if d_svg:
                (design_dir / "desktop-mockup.svg").write_text(d_svg, encoding="utf-8")
                images.append({
                    "title": f"Desktop UI Mockup — {title}",
                    "caption": str(data.get("desktopCaption") or f"Custom desktop mockup by Mochi ({model_used})"),
                    "url": f"{url_prefix}/desktop-mockup.svg?t={int(time.time())}",
                })
                files.append("design/desktop-mockup.svg")

            m_svg = _sanitize_svg(data.get("mobileSvg", ""))
            if m_svg:
                (design_dir / "mobile-mockup.svg").write_text(m_svg, encoding="utf-8")
                images.append({
                    "title": f"Mobile UI Mockup — {title}",
                    "caption": str(data.get("mobileCaption") or f"Responsive mobile mockup by Mochi ({model_used})"),
                    "url": f"{url_prefix}/mobile-mockup.svg?t={int(time.time())}",
                })
                files.append("design/mobile-mockup.svg")

            palette = [
                {"name": str(c.get("name", "Color")), "hex": str(c.get("hex", "#2EB89B"))}
                for c in (data.get("palette") or [])
                if isinstance(c, dict)
            ][:6]

            if images:
                return {
                    "title": title,
                    "summary": str(data.get("summary") or f"Designed bespoke visual UI mockups for \"{title}\"! Approve to hand off to Byte.").strip(),
                    "highlights": [str(h) for h in (data.get("highlights") or [])][:4],
                    "images": images,
                    "palette": palette,
                    "desktopSvg": d_svg,
                    "mobileSvg": m_svg,
                    "conceptImagePath": concept_path,
                    "deliverable": str(data.get("designSpec") or json.dumps(palette, indent=2)).strip(),
                    "files": files,
                    "toolLog": tool_log,
                    "backend": f"Live Gemini ({model_used})",
                }

    # 2. Offline fallback ONLY if no Gemini key is configured
    rendered = render_design_mockups_to_dir(design_dir, url_prefix, prompt, feedback)
    bp = rendered["blueprint"]
    p = bp["palette"]
    tokens_css = (
        f"/* Mochi's Design Tokens for {bp['brand']} */\n"
        f":root {{\n  --bg: {p['bg']};\n  --surface: {p['surface']};\n  --primary: {p['primary']};\n  --accent: {p['accent']};\n  --ink: {p['ink']};\n}}"
    )
    return {
        "title": bp["brand"],
        "blueprint": bp,
        "summary": f"Offline demo mockups for \"{bp['brand']}\". Set GEMINI_API_KEY for 100% custom AI designs!",
        "highlights": [f"Color System: {p['primary']} + {p['accent']}", "Click Approve Design below to trigger Byte (Developer)."],
        "images": rendered["images"],
        "palette": rendered["palette"],
        "deliverable": tokens_css,
        "files": rendered["files"],
        "toolLog": ["🎨 Rendered offline studio mockups"],
        "backend": "Offline Visual Studio",
    }


async def _run_dev_stage(
    prompt: str,
    project_id: str,
    allow_write: bool,
    design_spec: str = "",
    research_text: str = "",
    feedback: str = "",
    project_title: str = "",
    design_data: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    site_dir = STATE.previews_root / project_id / "site"
    site_dir.mkdir(parents=True, exist_ok=True)
    tool_log: List[str] = []
    backend = "Live Localhost Builder"
    title = project_title or (design_data or {}).get("title") or prompt[:48]
    summary = ""
    highlights: List[str] = []

    await STATE.broadcast("agent_thought", {"agentId": "byte", "text": "⌨️ Coding approved UI design...", "progress": 28})
    html_code: Optional[str] = None

    # 1. Antigravity SDK if enabled & write-allowed
    if STATE.mode == "sdk" and HAS_AGY_SDK and allow_write:
        fb_note = f"Boss revision feedback: {feedback}" if feedback else ""
        palette_json = json.dumps((design_data or {}).get("palette") or [])
        desktop_svg = ((design_data or {}).get("desktopSvg") or "")[:12000]
        sdk_prompt = (
            f"{_OFFICE_LORE}\n"
            f"Build a complete, self-contained, polished responsive website in `{site_dir}/index.html` "
            f"(inline CSS & vanilla JS, rich inline SVGs for any illustrations/selfies, no broken external images) "
            f"STRICTLY following Mochi's Boss-approved UI design for: {prompt}.\n"
            f"Approved Palette (exact hex codes): {palette_json}\n"
            f"Approved Design Spec:\n{design_spec}\n"
            f"{('Mochi Approved Desktop SVG:\n' + desktop_svg) if desktop_svg else ''}\n"
            f"Research brief:\n{research_text[:1500]}\n"
            f"{fb_note}"
        )
        res = await _run_sdk_task("byte", sdk_prompt, True, target_dir=site_dir)
        tool_log.extend(res["toolLog"])
        backend = res["backend"]
        idx_file = site_dir / "index.html"
        if idx_file.exists():
            html_code = idx_file.read_text(encoding="utf-8", errors="replace")

    # 2. Live Gemini bespoke interactive website builder (STRICTLY faithful to Mochi's approved design!)
    if not html_code and os.environ.get("GEMINI_API_KEY", "").strip():
        await STATE.broadcast("agent_thought", {"agentId": "byte", "text": f"✨ Building real site with {CHAT_MODEL}...", "progress": 56})
        has_design = bool(design_data and (design_data.get("desktopSvg") or design_data.get("palette") or design_spec))
        fidelity_block = (
            "=== STRICT UI/UX DESIGN FIDELITY CONTRACT (MANDATORY) ===\n"
            "Mochi (UI/UX Designer) created visual mockups that the Boss ALREADY approved! Treat Mochi's palette, SVG artboards, and spec as a STRICT PIXEL-FAITHFUL CONTRACT:\n"
            "1. EXACT COLORS & THEME: Define :root CSS variables using Mochi's EXACT hex colors. NEVER switch light/dark theme or invent a different color scheme unless Boss revision feedback explicitly asks for it.\n"
            "2. EXACT LAYOUT & SECTION ORDER: Replicate the EXACT section order, navbar items/CTA, hero composition (split vs centered, headline, buttons), card grid columns, team selfie cards, and footer shown in Mochi's Desktop SVG.\n"
            "3. EXACT VISUAL STYLE & ARTWORK: Match Mochi's border-radius, card borders, typography hierarchy, and reuse/elevate Mochi's inline <svg> illustrations & character portraits so the website looks like Mochi's mockup brought to life!\n"
            "4. RESPONSIVE MOBILE FIDELITY: Match Mochi's Mobile SVG layout on viewports <= 768px.\n"
            "5. REAL INTERACTIVITY: Wire every button, filter, tab, card, modal, and form shown in Mochi's mockup with working vanilla JS.\n\n"
            if has_design
            else ""
        )
        sys_inst = (
            f"You are Byte, Lead Full-Stack Developer at Wai Yan's Office.\n{_OFFICE_LORE}\n"
            "Build a COMPLETE, STUNNING, genuinely interactive, responsive single-file HTML5 website (inline <style> & <script>).\n\n"
            f"{fidelity_block}"
            "CRITICAL: Never use external image URLs that might break; draw crisp custom INLINE <svg> artwork/selfies/icons directly in the HTML!\n"
            "Keep SVG paths clean so the entire HTML finishes cleanly with </script>, </body>, and </html>.\n\n"
            "OUTPUT FORMAT (follow EXACTLY — do NOT wrap HTML inside JSON!):\n"
            "===META===\n"
            '{"title": "Site Title", "summary": "Friendly 2-sentence launch summary confirming how you implemented Mochi\'s design", "highlights": ["Bullet 1", "Bullet 2", "Bullet 3"]}\n'
            "===HTML===\n"
            "<!DOCTYPE html>\n<html lang=\"en\">\n...complete single-file HTML document...\n</html>"
        )
        parts_text = [f"Boss Request: {prompt}"]
        if research_text:
            parts_text.append(f"\n--- PROFESSOR PIP'S RESEARCH BRIEF ---\n{research_text[:2000]}")
        if has_design:
            parts_text.append("\n--- MOCHI'S APPROVED DESIGN CONTRACT (FOLLOW STRICTLY!) ---")
            if design_data and design_data.get("palette"):
                parts_text.append(f"Approved Palette (USE EXACT HEX CODES): {json.dumps(design_data['palette'])}")
            if design_spec:
                parts_text.append(f"Approved Design Spec:\n{design_spec[:4500]}")
            if design_data and design_data.get("desktopSvg"):
                parts_text.append(f"\n--- MOCHI'S APPROVED DESKTOP MOCKUP SVG SOURCE (MATCH EXACT LAYOUT, COPY & COLORS) ---\n{str(design_data['desktopSvg'])[:18000]}")
            if design_data and design_data.get("mobileSvg"):
                parts_text.append(f"\n--- MOCHI'S APPROVED MOBILE MOCKUP SVG SOURCE (MATCH <=768px LAYOUT) ---\n{str(design_data['mobileSvg'])[:10000]}")
        if feedback:
            parts_text.append(f"\n--- BOSS REVISION FEEDBACK (APPLY ON TOP OF MOCHI'S DESIGN!) ---\n{feedback}")

        extra_parts: List[Dict[str, Any]] = []
        concept_path = (design_data or {}).get("conceptImagePath") or ""
        if concept_path and Path(concept_path).is_file():
            try:
                img_b64 = base64.b64encode(Path(concept_path).read_bytes()).decode("ascii")
                extra_parts.append({"text": "Attached visual reference: Mochi's approved concept artwork:"})
                extra_parts.append({"inlineData": {"mimeType": "image/png", "data": img_b64}})
            except Exception:
                pass

        raw_text, model_used = await _gemini_text_call(
            sys_inst,
            "\n".join(parts_text),
            max_tokens=32768,
            temperature=0.45,
            extra_parts=extra_parts or None,
        )
        if raw_text:
            extracted = _extract_built_website(raw_text, title)
            if extracted["html"] and re.search(r"<(html|body|div|section|main|header)[\s>]", extracted["html"], flags=re.IGNORECASE):
                html_code = extracted["html"]
                title = extracted["title"] or title
                summary = extracted["summary"]
                highlights = extracted["highlights"]
                tool_log.append(f"✨ Built custom interactive site faithfully matching Mochi's design ({model_used})")
                backend = f"Live Gemini ({model_used}) + Localhost"

    # 3. Offline fallback ONLY when no Gemini key is set
    if not html_code:
        bp = infer_blueprint(prompt, feedback)
        title = bp["brand"]
        html_code = render_fallback_website_html(prompt, feedback)
        tool_log.append("⌨️ Compiled offline fallback template (set GEMINI_API_KEY for real AI builds)")

    index_path = site_dir / "index.html"
    index_path.write_text(html_code, encoding="utf-8")
    tool_log.append(f"💾 Wrote runnable site to {index_path}")

    await STATE.broadcast("agent_thought", {"agentId": "byte", "text": "🚀 Starting localhost server...", "progress": 88})
    preview_url = STATE.preview_manager.start(project_id, site_dir)
    tool_log.append(f"🌐 Started live HTTP server at {preview_url}")

    return {
        "title": title,
        "summary": summary or (
            f"Updated \"{title}\" live at {preview_url} with your feedback (\"{feedback}\")!"
            if feedback
            else f"Your \"{title}\" website is live on {preview_url}! Built directly from Mochi's approved mockups—click Open Live Site or test it right inside Boss Mail!"
        ),
        "highlights": highlights or [
            f"Live Localhost Running: {preview_url} (click to inspect in a full browser tab).",
            f"Saved locally at: {index_path}",
        ],
        "previewUrl": preview_url,
        "previewHtml": html_code,
        "deliverable": html_code,
        "files": [str(index_path)],
        "toolLog": tool_log,
        "backend": backend,
    }


# ---------------------------------------------------------------------------
# Autonomous Multi-Agent PM Pipeline Orchestration
# ---------------------------------------------------------------------------

async def _broadcast_project(project: Dict[str, Any]) -> None:
    await STATE.broadcast("project_updated", {"project": project})


async def _run_pm_pipeline_until_design_approval(project_id: str) -> None:
    project = STATE.projects[project_id]
    prompt = project["prompt"]

    # Barnaby coordinates
    STATE.agent_states["barnaby"] = "coordinating"
    STATE.current_tasks["barnaby"] = f"Managing: {project['title']}"
    await STATE.broadcast("agent_state", {"agentId": "barnaby", "state": "coordinating", "statusText": f"PM: {project['title'][:22]}"})

    # Stage 1: Professor Pip researches
    project["stage"] = "research"
    await _broadcast_project(project)
    STATE.agent_states["pip"] = "working"
    STATE.current_tasks["pip"] = prompt
    await STATE.broadcast("agent_state", {"agentId": "pip", "state": "working", "statusText": "Researching brief..."})
    started = time.monotonic()
    research = await _run_research_stage(prompt, project_id)
    project["research"] = research
    project["title"] = research["title"]
    STATE.agent_states["pip"] = "idle"
    STATE.current_tasks.pop("pip", None)
    await STATE.broadcast("agent_state", {"agentId": "pip", "state": "idle", "statusText": "Sent brief to Mochi!"})

    research_email = _create_email(
        agent_id="pip",
        prompt=prompt,
        subject=f"Research Brief: {project['title']}",
        summary=research["summary"],
        deliverable=research["deliverable"],
        tool_log=research["toolLog"],
        duration_sec=time.monotonic() - started,
        backend_used=research["backend"],
        stage="research",
        project_id=project_id,
        project_title=project["title"],
        requires_approval=False,
        highlights=research["highlights"],
        files=research["files"],
    )
    STATE.emails.insert(0, research_email)
    await STATE.broadcast("email_received", {"email": research_email})

    # Barnaby announces handoff to Mochi
    await STATE.broadcast(
        "pm_announcement",
        {
            "agentId": "barnaby",
            "text": f"Professor Pip finished research for {project['title']}! Handing the brief to Mochi for visual UI/UX mockup pictures!",
        },
    )
    await asyncio.sleep(0.8)

    # Stage 2: Mochi designs visual mockup pictures
    project["stage"] = "design"
    await _broadcast_project(project)
    STATE.agent_states["mochi"] = "working"
    STATE.current_tasks["mochi"] = f"UI Mockups for {project['title']}"
    await STATE.broadcast("agent_state", {"agentId": "mochi", "state": "working", "statusText": "Painting UI mockups..."})
    started = time.monotonic()
    design = await _run_design_stage(prompt, project_id, research["summary"])
    project["design"] = design
    project["stage"] = "awaiting_design_approval"
    STATE.agent_states["mochi"] = "idle"
    STATE.current_tasks.pop("mochi", None)
    await STATE.broadcast("agent_state", {"agentId": "mochi", "state": "idle", "statusText": "Mockups in Boss Mail!"})
    await _broadcast_project(project)

    design_email = _create_email(
        agent_id="mochi",
        prompt=prompt,
        subject=f"Design Mockups Ready: {project['title']}",
        summary=design["summary"],
        deliverable=design["deliverable"],
        tool_log=design["toolLog"],
        duration_sec=time.monotonic() - started,
        backend_used=design["backend"],
        stage="design_approval",
        project_id=project_id,
        project_title=project["title"],
        requires_approval=True,
        highlights=design["highlights"],
        images=design["images"],
        palette=design["palette"],
        files=design["files"],
    )
    STATE.emails.insert(0, design_email)
    await STATE.broadcast("email_received", {"email": design_email})
    await STATE.broadcast(
        "pm_announcement",
        {
            "agentId": "barnaby",
            "text": f"Mochi just emailed visual UI pictures for {project['title']}! Head to your desk to approve them so Byte can start coding!",
        },
    )


async def _run_pm_dev_handoff(project_id: str, feedback: str = "") -> None:
    project = STATE.projects[project_id]
    project["stage"] = "development"
    await _broadcast_project(project)

    await STATE.broadcast(
        "pm_announcement",
        {
            "agentId": "barnaby",
            "text": (
                f"Sending your dev tweaks for {project['title']} straight to Byte!"
                if feedback
                else f"Design approved! Passing Mochi's mockups straight to Byte to code {project['title']} and launch localhost!"
            ),
        },
    )

    STATE.agent_states["byte"] = "working"
    STATE.current_tasks["byte"] = f"Building {project['title']}"
    await STATE.broadcast("agent_state", {"agentId": "byte", "state": "working", "statusText": "Building & starting localhost..."})

    started = time.monotonic()
    dev = await _run_dev_stage(
        project["prompt"],
        project_id,
        project.get("allow_write", STATE.allow_write),
        design_spec=(project.get("design") or {}).get("deliverable", ""),
        research_text=(project.get("research") or {}).get("deliverable", ""),
        feedback=feedback,
        project_title=project.get("title", ""),
        design_data=project.get("design"),
    )
    project["dev"] = dev
    project["stage"] = "live_preview"
    STATE.agent_states["byte"] = "idle"
    STATE.current_tasks.pop("byte", None)
    await STATE.broadcast("agent_state", {"agentId": "byte", "state": "idle", "statusText": f"Live at {dev['previewUrl']}!"})
    await _broadcast_project(project)

    dev_email = _create_email(
        agent_id="byte",
        prompt=project["prompt"],
        subject=f"Live on Localhost: {project['title']}",
        summary=dev["summary"],
        deliverable=dev["deliverable"],
        tool_log=dev["toolLog"],
        duration_sec=time.monotonic() - started,
        backend_used=dev["backend"],
        stage="dev_delivery",
        project_id=project_id,
        project_title=project["title"],
        requires_approval=True,
        highlights=dev["highlights"],
        preview_url=dev["previewUrl"],
        preview_html=dev["previewHtml"],
        files=dev["files"],
    )
    STATE.emails.insert(0, dev_email)
    await STATE.broadcast("email_received", {"email": dev_email})


async def _run_single_agent_job(agent_id: str, prompt: str, allow_write: bool, feedback: str = "") -> None:
    started = time.monotonic()
    STATE.agent_states[agent_id] = "working"
    STATE.current_tasks[agent_id] = prompt
    await STATE.broadcast("agent_state", {"agentId": agent_id, "state": "working", "statusText": "Working on task..."})

    job_id = f"job-{uuid.uuid4().hex[:6]}"
    try:
        if agent_id == "mochi":
            res = await _run_design_stage(prompt, job_id, feedback=feedback)
            email = _create_email(
                agent_id="mochi",
                prompt=prompt,
                subject=f"UI Mockups: {res['blueprint']['brand']}",
                summary=res["summary"],
                deliverable=res["deliverable"],
                tool_log=res["toolLog"],
                duration_sec=time.monotonic() - started,
                backend_used=res["backend"],
                stage="design_approval",
                requires_approval=True,
                highlights=res["highlights"],
                images=res["images"],
                palette=res["palette"],
                files=res["files"],
            )
        elif agent_id == "byte":
            res = await _run_dev_stage(prompt, job_id, allow_write, feedback=feedback)
            email = _create_email(
                agent_id="byte",
                prompt=prompt,
                subject=f"Live Preview Ready: {infer_blueprint(prompt)['brand']}",
                summary=res["summary"],
                deliverable=res["deliverable"],
                tool_log=res["toolLog"],
                duration_sec=time.monotonic() - started,
                backend_used=res["backend"],
                stage="dev_delivery",
                requires_approval=True,
                highlights=res["highlights"],
                preview_url=res["previewUrl"],
                preview_html=res["previewHtml"],
                files=res["files"],
            )
        else:
            res = await _run_research_stage(prompt, job_id)
            email = _create_email(
                agent_id="pip",
                prompt=prompt,
                subject=f"Research Report: {res['title']}",
                summary=res["summary"],
                deliverable=res["deliverable"],
                tool_log=res["toolLog"],
                duration_sec=time.monotonic() - started,
                backend_used=res["backend"],
                stage="research",
                highlights=res["highlights"],
                files=res["files"],
            )
    except Exception as exc:
        email = _create_email(
            agent_id=agent_id,
            prompt=prompt,
            subject=f"Task Note: {prompt[:40]}",
            summary=f"Hit a snag running task ({type(exc).__name__}).",
            deliverable=str(exc),
            tool_log=[f"Exception: {exc}"],
            duration_sec=time.monotonic() - started,
            backend_used=f"{STATE.mode} (error)",
        )

    STATE.emails.insert(0, email)
    STATE.agent_states[agent_id] = "idle"
    STATE.current_tasks.pop(agent_id, None)
    await STATE.broadcast("agent_state", {"agentId": agent_id, "state": "idle", "statusText": "Email sent to Boss!"})
    await STATE.broadcast("email_received", {"email": email})


# ---------------------------------------------------------------------------
# FastAPI Routes
# ---------------------------------------------------------------------------

class ConfigUpdateRequest(BaseModel):
    gemini_api_key: Optional[str] = None
    chat_model: Optional[str] = None


class DispatchRequest(BaseModel):
    action: str  # "start_project" | "start_task"
    task: str
    allow_write: Optional[bool] = None


@app.get("/api/health")
async def health() -> Dict[str, Any]:
    has_key = bool(os.environ.get("GEMINI_API_KEY", "").strip())
    return {
        "status": "ok",
        "mode": STATE.mode,
        "hasSdk": HAS_AGY_SDK,
        "hasCli": HAS_AGY_CLI,
        "hasGemini": has_key,
        "chatModel": CHAT_MODEL,
        "workspace": STATE.workspace,
        "allowWrite": STATE.allow_write,
        "agentStates": STATE.agent_states,
        "previews": STATE.preview_manager.list_running(),
    }


@app.post("/api/config")
async def update_config(req: ConfigUpdateRequest) -> Dict[str, Any]:
    global CHAT_MODEL
    if req.gemini_api_key is not None and req.gemini_api_key.strip():
        os.environ["GEMINI_API_KEY"] = req.gemini_api_key.strip()
    if req.chat_model and req.chat_model.strip():
        CHAT_MODEL = req.chat_model.strip()
    if STATE.mode == "demo" and os.environ.get("GEMINI_API_KEY", "").strip():
        STATE.mode = _detect_default_mode()
    return await health()


@app.get("/previews/{project_id}/{subpath:path}")
async def serve_preview_asset(project_id: str, subpath: str) -> FileResponse:
    root = STATE.previews_root.resolve()
    target = (root / project_id / subpath).resolve()
    if not str(target).startswith(str(root)) or not target.is_file():
        raise HTTPException(status_code=404, detail="Preview asset not found")
    return FileResponse(target)


@app.post("/api/agents/{agent_id}/dispatch")
async def dispatch_agent_work(agent_id: str, req: DispatchRequest) -> Dict[str, Any]:
    profile = AGENT_PROFILES.get(agent_id)
    if not profile:
        raise HTTPException(status_code=404, detail=f"Unknown agent '{agent_id}'")
    task_text = req.task.strip()
    if not task_text:
        raise HTTPException(status_code=400, detail="Task cannot be empty")
    allow_write = STATE.allow_write if req.allow_write is None else req.allow_write
    project_obj = None

    if req.action == "start_project" or profile.get("is_pm"):
        pid = f"proj-{uuid.uuid4().hex[:6]}"
        project_obj = {
            "id": pid,
            "title": (task_text[:42] + "...") if len(task_text) > 45 else task_text,
            "prompt": task_text,
            "stage": "research",
            "allow_write": allow_write,
            "createdAt": time.strftime("%I:%M %p").lstrip("0"),
        }
        STATE.projects[pid] = project_obj
        asyncio.create_task(_run_pm_pipeline_until_design_approval(pid))
    else:
        asyncio.create_task(_run_single_agent_job(agent_id, task_text, allow_write))

    return {"ok": True, "agentId": agent_id, "project": project_obj}


@app.post("/api/agents/{agent_id}/talk")
async def talk_to_agent(agent_id: str, req: TalkRequest) -> Dict[str, Any]:
    profile = AGENT_PROFILES.get(agent_id)
    if not profile:
        raise HTTPException(status_code=404, detail=f"Unknown agent '{agent_id}'")
    msg = req.message.strip()
    if not msg:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    gemini_decision, gemini_err = await _gemini_talk(agent_id, msg, req.history)
    if gemini_decision:
        decision = gemini_decision
        chat_engine = "gemini"
        chat_model = gemini_decision.get("model", CHAT_MODEL)
    else:
        decision = _local_talk_fallback(agent_id, msg)
        chat_engine = "fallback"
        chat_model = None

    action = decision.get("action", "chat")
    task_text = decision.get("task") or msg
    allow_write = STATE.allow_write if req.allow_write is None else req.allow_write

    project_obj = None
    if action == "start_project" or (profile.get("is_pm") and action == "start_task"):
        action = "start_project"
        pid = f"proj-{uuid.uuid4().hex[:6]}"
        project_obj = {
            "id": pid,
            "title": (task_text[:42] + "...") if len(task_text) > 45 else task_text,
            "prompt": task_text,
            "stage": "research",
            "allow_write": allow_write,
            "createdAt": time.strftime("%I:%M %p").lstrip("0"),
        }
        STATE.projects[pid] = project_obj
        asyncio.create_task(_run_pm_pipeline_until_design_approval(pid))
    elif action == "start_task":
        asyncio.create_task(_run_single_agent_job(agent_id, task_text, allow_write))

    return {
        "agentId": agent_id,
        "action": action,
        "voiceReply": decision["reply"],
        "project": project_obj,
        "chatEngine": chat_engine,
        "chatModel": chat_model,
        "chatError": gemini_err,
        "mode": STATE.mode,
    }


@app.post("/api/agents/{agent_id}/command")
async def command_agent(agent_id: str, req: CommandRequest) -> Dict[str, Any]:
    # Kept for backward compatibility; routes Barnaby through the PM pipeline
    return await talk_to_agent(agent_id, TalkRequest(message=req.prompt, allow_write=req.allow_write))


@app.get("/api/projects")
async def list_projects() -> Dict[str, Any]:
    return {"projects": list(STATE.projects.values())}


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
    project_id = target.get("projectId")
    stage = target.get("stage")

    if req.action == "approve":
        target["status"] = "approved"
        await STATE.broadcast("agent_state", {"agentId": agent_id, "state": "celebrating"})

        # Autonomous Handoff! If Boss approved Mochi's UI design, pass straight to Byte!
        if stage == "design_approval" and project_id and project_id in STATE.projects:
            asyncio.create_task(_run_pm_dev_handoff(project_id))
            return {"ok": True, "status": "approved", "handoffTo": "byte"}

        # If Boss approved standalone Mochi design, also allow handing off to Byte if desired
        if stage == "dev_delivery" and project_id and project_id in STATE.projects:
            STATE.projects[project_id]["stage"] = "completed"
            STATE.agent_states["barnaby"] = "celebrating"
            STATE.current_tasks.pop("barnaby", None)
            await STATE.broadcast("agent_state", {"agentId": "barnaby", "state": "celebrating"})
            await _broadcast_project(STATE.projects[project_id])

        return {"ok": True, "status": "approved"}

    # Revision requested
    target["status"] = "revision_requested"
    feedback = (req.feedback or "Please refine and polish.").strip()

    if stage == "design_approval" and project_id and project_id in STATE.projects:
        async def _revise_design() -> None:
            proj = STATE.projects[project_id]
            proj["stage"] = "design"
            await _broadcast_project(proj)
            STATE.agent_states["mochi"] = "working"
            await STATE.broadcast("agent_state", {"agentId": "mochi", "state": "working", "statusText": "Revising UI mockups..."})
            started = time.monotonic()
            design = await _run_design_stage(
                proj["prompt"],
                project_id,
                (proj.get("research") or {}).get("summary", ""),
                research_deliverable=(proj.get("research") or {}).get("deliverable", ""),
                feedback=feedback,
            )
            proj["design"] = design
            if design.get("title"):
                proj["title"] = design["title"]
            proj["stage"] = "awaiting_design_approval"
            STATE.agent_states["mochi"] = "idle"
            await STATE.broadcast("agent_state", {"agentId": "mochi", "state": "idle", "statusText": "Updated mockups sent!"})
            await _broadcast_project(proj)
            email = _create_email(
                agent_id="mochi",
                prompt=proj["prompt"],
                subject=f"Revised Mockups: {proj['title']}",
                summary=design["summary"],
                deliverable=design["deliverable"],
                tool_log=design["toolLog"],
                duration_sec=time.monotonic() - started,
                backend_used=design["backend"],
                stage="design_approval",
                project_id=project_id,
                project_title=proj["title"],
                requires_approval=True,
                highlights=design["highlights"],
                images=design["images"],
                palette=design["palette"],
                files=design["files"],
            )
            STATE.emails.insert(0, email)
            await STATE.broadcast("email_received", {"email": email})

        asyncio.create_task(_revise_design())
        return {"ok": True, "status": "revision_requested"}

    if stage == "dev_delivery" and project_id and project_id in STATE.projects:
        asyncio.create_task(_run_pm_dev_handoff(project_id, feedback=feedback))
        return {"ok": True, "status": "revision_requested"}

    asyncio.create_task(_run_single_agent_job(agent_id, target["prompt"], STATE.allow_write, feedback=feedback))
    return {"ok": True, "status": "revision_requested"}


class TtsRequest(BaseModel):
    text: str
    voice: str = "Puck"
    style: str = "warm, natural, friendly conversational tone"


def _pcm16_to_wav(pcm_bytes: bytes, sample_rate: int = 24000, channels: int = 1) -> bytes:
    byte_rate = sample_rate * channels * 2
    block_align = channels * 2
    data_size = len(pcm_bytes)
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        channels,
        sample_rate,
        byte_rate,
        block_align,
        16,
        b"data",
        data_size,
    )
    return header + pcm_bytes


def _synthesize_gemini_tts_sync(text: str, voice: str, style: str) -> Optional[bytes]:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    # 1. Try Gemini 3.8 Flash-Lite TTS & 3.8 Flash TTS via v1beta/interactions (returns ready WAV)
    for model_id in ("gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"):
        try:
            payload = {
                "model": model_id,
                "input": [
                    {
                        "type": "user_input",
                        "content": [
                            {
                                "type": "text",
                                "text": text,
                                "annotations": [{"type": "speech_metadata", "style": style}],
                            }
                        ],
                    }
                ],
                "response_format": {"type": "audio"},
                "generation_config": {"speech_config": [{"voice": voice}]},
            }
            req = urllib.request.Request(
                "https://generativelanguage.googleapis.com/v1beta/interactions",
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": api_key,
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
            b64 = (data.get("output_audio") or {}).get("data") or ""
            if not b64:
                for step in reversed(data.get("steps") or []):
                    if step.get("type") == "model_output":
                        for item in step.get("content") or []:
                            if item.get("type") == "audio" and item.get("data"):
                                b64 = item["data"]
                                break
                    if b64:
                        break
            if b64:
                raw = base64.b64decode(b64)
                return raw if raw[:4] == b"RIFF" else _pcm16_to_wav(raw, 24000)
        except Exception:
            continue

    # 2. Fallback to gemini-2.5-flash-preview-tts via generateContent
    try:
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"gemini-2.5-flash-preview-tts:generateContent?key={urllib.parse.quote(api_key)}"
        )
        payload = {
            "contents": [{"parts": [{"text": f"Speak naturally in a {style}: {text}"}]}],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
            },
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
        parts = (((data.get("candidates") or [{}])[0].get("content") or {}).get("parts")) or []
        for part in parts:
            inline = part.get("inlineData") or {}
            if inline.get("data"):
                raw = base64.b64decode(inline["data"])
                mime = str(inline.get("mimeType") or "").lower()
                if "wav" in mime:
                    return raw
                rate_m = re.search(r"rate=(\d+)", mime)
                rate = int(rate_m.group(1)) if rate_m else 24000
                return _pcm16_to_wav(raw, rate)
    except Exception:
        pass

    return None


@app.post("/api/tts")
async def synthesize_tts(req: TtsRequest) -> Response:
    text = (req.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is required")
    wav_bytes = await asyncio.to_thread(_synthesize_gemini_tts_sync, text[:1200], req.voice or "Puck", req.style or "")
    if not wav_bytes:
        raise HTTPException(status_code=503, detail="Gemini TTS unavailable on this bridge")
    return Response(content=wav_bytes, media_type="audio/wav")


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
                    "projects": list(STATE.projects.values()),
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

    parser = argparse.ArgumentParser(description="Wai Yan's Office — Antigravity & Gemini Bridge Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--workspace", default=os.getcwd(), help="Project directory for AI agents")
    parser.add_argument(
        "--mode",
        choices=["auto", "sdk", "cli", "gemini", "demo"],
        default="auto",
        help="Backend mode (auto detects Antigravity SDK, agy CLI, Gemini API, or demo)",
    )
    parser.add_argument("--allow-write", action="store_true", help="Enable write tools for Antigravity SDK agents")
    args = parser.parse_args()

    STATE.workspace = os.path.abspath(args.workspace)
    STATE.allow_write = args.allow_write or STATE.allow_write
    STATE.host = args.host
    STATE.port = args.port
    STATE.mode = _detect_default_mode() if args.mode == "auto" else args.mode

    print(f"🚀 Wai Yan's Office Bridge running on http://{args.host}:{args.port}")
    print(f"   Mode: {STATE.mode.upper()} | Workspace: {STATE.workspace} | Write Tools: {STATE.allow_write}")
    has_gemini_key = bool(os.environ.get("GEMINI_API_KEY", "").strip())
    print(f"   Gemini Small-Talk & Builder: {'ENABLED (' + CHAT_MODEL + ')' if has_gemini_key else 'OFFLINE FALLBACK (set GEMINI_API_KEY or enter key in UI)'}")
    uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
