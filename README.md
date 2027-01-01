# Wai Yan's Office

A cute, stylized 3D game-like office workspace where you walk around as the Boss, chat naturally by voice (small talk or tasks!) with AI agents, and let **Barnaby (Project Manager)** run a full multi-agent product pipeline from research to visual UI/UX mockup pictures, Boss approval, and a live running `localhost` website!

## Features

- **Walkable 3D Toy-Diorama Office (Three.js)**: Sunny wooden floors, private glass Boss office with executive desk & glowing email monitor, espresso & donut nook, sprint whiteboard, and 4 animated chibi AI agents.
- **Natural Small Talk & Voice Interaction**: Walk up to any agent (`WASD`, Arrow keys, or click any desk), press **Speak** (`Space`), or type naturally. Agents remember your chat history, joke around, and distinguish casual conversation from real work requests.
- **Autonomous Project Manager Pipeline (Barnaby → Pip → Mochi → Boss → Byte)**:
  1. Tell **Barnaby (Project Manager)** something like *"Make me a website for a specialty coffee shop"*.
  2. **Professor Pip (Researcher & QA Detective)** automatically researches audience needs, sitemap, and UX priorities and passes his findings to Mochi.
  3. **Mochi (UI/UX Designer)** paints **visual mockup pictures** (Desktop layout, Mobile layout, Style Guide + color swatches) and emails them to your Boss PC.
  4. Open **Boss Mail**, click any picture to inspect full-screen, and click **Approve Design & Hand Off to Byte (Dev)** (or request changes!).
  5. **Byte (Full-Stack Developer)** automatically receives the approved design, builds the responsive interactive website, launches a **live `http://localhost:4101+` preview server**, and emails you the live site to inspect directly!
- **UX-Friendly Boss Mail**: Clean executive layout with project pipeline stepper, visual mockup gallery + lightbox zoom, embedded live website preview (with Desktop/Mobile toggle + Open in New Tab), and collapsible technical details/code.

## Quick Start on Your PC

### 1. Run the 3D Office Frontend
```bash
npm install
npm run dev
```
Open the URL printed in your terminal (typically `http://localhost:5173`) in Chrome or Edge.

### 2. Connect the Live Gemini + Localhost Bridge (Optional — Demo Mode works out of the box!)
```bash
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Mac / Linux:        source .venv/bin/activate
pip install -r server/requirements.txt
# Optional for full workspace coding agents: pip install google-antigravity

# Set your Gemini API key (Windows PowerShell: $env:GEMINI_API_KEY="your_key")
export GEMINI_API_KEY="your_api_key_here"
python server/antigravity_bridge.py --workspace /path/to/your/project --allow-write
```
Then click the status pill in the top-left of the 3D office and click **Connect** (`http://127.0.0.1:8765`).
