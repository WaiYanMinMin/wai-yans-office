# Wai Yan's Office

A cute, stylized 3D game-like office workspace where you walk around as the Boss, chat naturally by voice (small talk or tasks!) with AI agents using **your own Gemini API key**, and let **Barnaby (Project Manager)** run a full multi-agent product pipeline from research to visual UI/UX mockup pictures, Boss approval, and a live interactive website preview!

## Features

- **Walkable 3D Toy-Diorama Office (Three.js)**: Sunny wooden floors, private glass Boss office with executive desk & glowing email monitor, espresso & donut nook, sprint whiteboard, and 4 animated chibi AI agents.
- **Bring Your Own Gemini API Key (100% Client-Side)**: Click **Connect Gemini** in the top-left, paste your own key from [Google AI Studio](https://aistudio.google.com/apikey), pick any model on your account (click **↻ Load My Models**), and go live immediately. Your key is saved only in your own browser's `localStorage` and sent directly to Google's Gemini API.
- **Studio-Grade Natural AI Voices**: Every agent has a unique natural Gemini TTS voice (synced with subtitles and chat bubbles) plus a neural browser voice fallback.
- **Autonomous Project Manager Pipeline (Barnaby → Pip → Mochi → Boss → Byte)**:
  1. Tell **Barnaby (Project Manager)** something like *"Make me a website for a specialty coffee shop"*.
  2. **Professor Pip (Researcher & QA Detective)** researches audience needs, sitemap, and UX priorities and passes his findings to Mochi.
  3. **Mochi (UI/UX Designer)** paints **visual mockup pictures** (Desktop layout, Mobile layout, Style Guide + color swatches) and emails them to your Boss PC.
  4. Open **Boss Mail**, click any picture to inspect full-screen, and click **Approve Design & Hand Off to Byte (Dev)** (or request changes!).
  5. **Byte (Full-Stack Developer)** receives Mochi's approved mockups (both rendered images and design specs), builds a complete interactive responsive website, and delivers a **live interactive preview** (Desktop/Mobile toggle, Open New Tab, and Download HTML) right in Boss Mail!
- **Offline Demo Mode**: Works out of the box even before entering an API key so anyone can walk around the 3D office and test the full workflow.

## Run Locally

```bash
npm install
npm run dev
```

Build for production and serve:

```bash
npm run build
npm start
```
