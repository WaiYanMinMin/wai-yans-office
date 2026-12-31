# Wai Yan's Office

A cute, stylized 3D game-like office workspace where you walk around as the Boss, speak in English to command **Google Antigravity** AI agents sitting at their desks, return to your private glass office to receive their finished work via **Boss Mail**, and watch **Barnaby** (Senior Vibes Officer) do literally nothing for your social media demos.

## Features

- **Walkable 3D Toy-Diorama Office (Three.js)**: Sunny wooden floors, private glass Boss office with executive desk & glowing email monitor, espresso & donut nook, sprint whiteboard, and 4 animated chibi AI agents.
- **Voice-to-Voice English Interaction**: Walk up to an agent (`WASD`, Arrow keys, or click any desk), hit **Speak** (or `Space`), and talk in English. The agent turns their swivel chair to face you, answers back in English voice with lip-sync + floating comic bubbles, and starts working!
- **Meet the Team**:
  - **Byte** — Full-Stack Engineer (beanie + glasses, fast coder)
  - **Mochi** — UI & Creative Designer (cat ears + beret, pixel-perfect stylist)
  - **Professor Pip** — Research & QA Detective (spectacles + bowtie)
  - **Barnaby** — Senior Vibes Officer (sunglasses indoors, headphones, boba tea, pizza box, spins in his chair & naps with `Zzz` bubbles — refuses every task with hilarious deadpan excuses!)
- **Boss Office & Email Inbox**: Walk back to your glass office and sit in your executive chair (`E` or click your desk). Whenever an agent finishes work, you hear a retro email *ding!*, your Boss monitor flashes **New Work Mail**, and you can review the code/summary, **Approve & Send Kudos** (making the agent jump for joy!), or **Request Revision**.
- **Social Media Recording Mode**: Press `H` (or click **Clean HUD**) to hide UI chrome while keeping cinematic comic subtitles; use keys `1–4` for instant camera cuts including **3 Barnaby Cam**.
- **Real Google Antigravity Connection**: Includes `server/antigravity_bridge.py` connecting directly to the official **Antigravity Python SDK** (`google-antigravity`) or **Antigravity CLI (`agy`)**, plus an instant zero-config **Social Demo Mode** when recording without API keys.

## Quick Start

### 1. Run the 3D Office Frontend
```bash
npm install
npm run dev
```

### 2. Connect Live Google Antigravity Agents (Optional — works in Demo Mode without this!)
```bash
pip install -r server/requirements.txt google-antigravity
export GEMINI_API_KEY="your_api_key_here"
python3 server/antigravity_bridge.py --workspace /path/to/your/project --allow-write
```
Then click the status pill in the top-left of the 3D office to connect to `http://127.0.0.1:8765`.
> **Note:** Even in Live Mode, Barnaby is hardcoded to never spawn an Antigravity agent or spend tokens.
