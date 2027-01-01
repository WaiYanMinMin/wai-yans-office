import * as THREE from 'three';
import { AGENTS, BOSS_CHAIR_POS, BOSS_DESK_POS, BOSS_SPAWN_POS } from './agents.js';
import { createBubbleSprite, createCuteCharacter, createMonitorScreen } from './characters.js';
import { soundEngine } from './soundEngine.js';

function createWoodFloorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#E6C79C';
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const toneShift = (row % 3 - 1) * 7;
    ctx.fillStyle = `rgb(${226 + toneShift}, ${194 + toneShift}, ${152 + toneShift})`;
    ctx.fillRect(0, y, 512, plankH - 2);

    // Subtle wood grain lines
    ctx.strokeStyle = 'rgba(166, 124, 82, 0.14)';
    ctx.lineWidth = 1.5;
    for (let g = 0; g < 5; g++) {
      ctx.beginPath();
      ctx.moveTo(0, y + 10 + g * 11);
      ctx.bezierCurveTo(170, y + 6 + g * 11, 340, y + 14 + g * 11, 512, y + 10 + g * 11);
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = 'rgba(140, 102, 66, 0.22)';
    ctx.fillRect(0, y + plankH - 2, 512, 2);

    // Vertical staggered joint
    const jointX = ((row * 173 + 90) % 440) + 36;
    ctx.fillRect(jointX, y, 2, plankH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4.5, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWhiteboardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 280;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFDF9';
  ctx.fillRect(0, 0, 512, 280);

  ctx.strokeStyle = '#E8DFD3';
  ctx.lineWidth = 2;
  for (let x = 24; x < 512; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 280);
    ctx.stroke();
  }

  ctx.fillStyle = '#2B211E';
  ctx.font = 'bold 26px "Fredoka", system-ui, sans-serif';
  ctx.fillText("WAI YAN'S OFFICE — SPRINT BOARD", 22, 46);

  // Cute progress bars
  const rows = [
    { label: 'Byte (Dev)', pct: 0.88, color: '#2EB89B' },
    { label: 'Mochi (UI/UX)', pct: 0.86, color: '#F26B7A' },
    { label: 'Pip (Research)', pct: 0.91, color: '#D99B26' },
    { label: 'Barnaby (PM)', pct: 0.95, color: '#FF7E47' },
  ];
  rows.forEach((r, idx) => {
    const y = 92 + idx * 42;
    ctx.fillStyle = '#4A3F3A';
    ctx.font = '600 18px system-ui';
    ctx.fillText(r.label, 28, y);
    ctx.fillStyle = '#EFE7DD';
    ctx.fillRect(190, y - 16, 260, 20);
    ctx.fillStyle = r.color;
    ctx.fillRect(190, y - 16, 260 * r.pct, 20);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(line1, line2, bg = '#FFE8D6', fg = '#2B211E') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#D97742';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px system-ui';
  ctx.fillText(line1, 128, 56);
  ctx.font = '600 22px system-ui';
  ctx.fillText(line2, 128, 94);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class OfficeScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf4ede1);
    this.scene.fog = new THREE.Fog(0xf4ede1, 24, 46);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    this.cameraMode = 'follow'; // 'follow' | 'overview' | 'barnaby' | 'boss'
    this.cameraYaw = 0.0;
    this.cameraZoom = 1.0;
    this.conversationAgentId = null;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.colliders = [];
    this.clickTargets = [];
    this.agentEntities = new Map();
    this.keys = new Set();
    this.walkTarget = null;
    this.pendingActionAfterWalk = null;
    this.isBossSitting = false;
    this.nearbyTarget = null;
    this.unreadEmails = 0;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.isOrbitDragging = false;
    this.dragStart = { x: 0, y: 0 };
    this.pointerDownPos = { x: 0, y: 0 };

    this._setupLighting();
    this._buildRoom();
    this._buildBossOffice();
    this._buildBreakNook();
    this._buildAgents();
    this._buildBossPlayer();
    this._buildClickMarker();
    this._bindEvents();

    this.cameraLookAt = new THREE.Vector3(BOSS_SPAWN_POS.x, 1.0, BOSS_SPAWN_POS.z);
    this.camera.position.set(BOSS_SPAWN_POS.x, 9.5, BOSS_SPAWN_POS.z + 10.5);
    this.camera.lookAt(this.cameraLookAt);

    this._animate = this._animate.bind(this);
    this.rafId = requestAnimationFrame(this._animate);
  }

  _setupLighting() {
    const hemi = new THREE.HemisphereLight(0xfff9ee, 0xd8c3a5, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff3db, 1.35);
    sun.position.set(9, 16, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -13;
    sun.shadow.camera.right = 13;
    sun.shadow.camera.top = 11;
    sun.shadow.camera.bottom = -11;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 36;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const warmFill = new THREE.PointLight(0xffdfba, 0.55, 22);
    warmFill.position.set(-5, 4.5, -3);
    this.scene.add(warmFill);
  }

  _addCollider(minX, maxX, minZ, maxZ) {
    this.colliders.push({ minX, maxX, minZ, maxZ });
  }

  _buildPlant(x, z, scale = 1) {
    const group = new THREE.Group();
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32 * scale, 0.24 * scale, 0.48 * scale, 12),
      new THREE.MeshStandardMaterial({ color: 0xd97d54, roughness: 0.72 })
    );
    pot.position.y = 0.24 * scale;
    pot.castShadow = true;
    pot.receiveShadow = true;
    group.add(pot);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4f9d69, roughness: 0.6 });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x3b7d54, roughness: 0.62 });
    const positions = [
      [0, 0.76, 0, 0.34],
      [-0.22, 0.66, 0.14, 0.25],
      [0.22, 0.7, -0.1, 0.27],
      [0.06, 0.96, 0.08, 0.24],
      [-0.14, 0.88, -0.16, 0.22],
    ];
    positions.forEach(([lx, ly, lz, r], idx) => {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(r * scale, 10, 10), idx % 2 ? leafMat : leafDarkMat);
      leaf.position.set(lx * scale, ly * scale, lz * scale);
      leaf.scale.set(1, 0.85, 1);
      leaf.castShadow = true;
      group.add(leaf);
    });

    group.position.set(x, 0, z);
    this.scene.add(group);
    this._addCollider(x - 0.42 * scale, x + 0.42 * scale, z - 0.42 * scale, z + 0.42 * scale);
  }

  _buildRoom() {
    // Warm honey-oak wooden floor
    const floorGeo = new THREE.PlaneGeometry(18.6, 14.6);
    const floorMat = new THREE.MeshStandardMaterial({
      map: createWoodFloorTexture(),
      roughness: 0.78,
      metalness: 0.02,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.receiveShadow = true;
    this.floorMesh.userData = { type: 'floor' };
    this.scene.add(this.floorMesh);

    // Outer diorama plinth base
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(19.2, 0.6, 15.2),
      new THREE.MeshStandardMaterial({ color: 0xcbb08e, roughness: 0.85 })
    );
    plinth.position.y = -0.31;
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    const wallUpperMat = new THREE.MeshStandardMaterial({ color: 0xfbf6ec, roughness: 0.86 });
    const wallLowerMat = new THREE.MeshStandardMaterial({ color: 0xcad8c8, roughness: 0.8 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x8f6b4e, roughness: 0.65 });

    // Back Wall (z = -7.2)
    const backUpper = new THREE.Mesh(new THREE.BoxGeometry(18.6, 2.5, 0.25), wallUpperMat);
    backUpper.position.set(0, 2.45, -7.2);
    backUpper.receiveShadow = true;
    const backLower = new THREE.Mesh(new THREE.BoxGeometry(18.6, 1.2, 0.28), wallLowerMat);
    backLower.position.set(0, 0.6, -7.18);
    backLower.receiveShadow = true;
    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.1, 0.32), trimMat);
    backTrim.position.set(0, 1.22, -7.16);
    this.scene.add(backUpper, backLower, backTrim);

    // Left Wall (x = -9.2)
    const leftUpper = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.5, 14.6), wallUpperMat);
    leftUpper.position.set(-9.2, 2.45, 0);
    leftUpper.receiveShadow = true;
    const leftLower = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.2, 14.6), wallLowerMat);
    leftLower.position.set(-9.18, 0.6, 0);
    leftLower.receiveShadow = true;
    this.scene.add(leftUpper, leftLower);

    // Right Wall (x = 9.2) — low half-wall so camera stays unobstructed
    const rightLow = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.4, 14.6), wallLowerMat);
    rightLow.position.set(9.2, 0.7, 0);
    rightLow.receiveShadow = true;
    const rightCap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 14.6), trimMat);
    rightCap.position.set(9.2, 1.44, 0);
    this.scene.add(rightLow, rightCap);

    // Sunny Windows on Back Wall
    const windowPositions = [-6.2, -3.2, 5.4];
    windowPositions.forEach((wx) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.7, 0.16), trimMat);
      frame.position.set(wx, 2.4, -7.06);
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(2.05, 1.45),
        new THREE.MeshBasicMaterial({ color: 0xbde4ff })
      );
      glass.position.set(wx, 2.4, -6.97);
      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.5, 0.18), trimMat);
      mullionV.position.set(wx, 2.4, -7.04);
      const mullionH = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.07, 0.18), trimMat);
      mullionH.position.set(wx, 2.4, -7.04);
      this.scene.add(frame, glass, mullionV, mullionH);
    });

    // Antigravity Sprint Whiteboard on back center wall
    const wbFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.85, 0.1), trimMat);
    wbFrame.position.set(1.2, 2.35, -7.02);
    const wbFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.65),
      new THREE.MeshStandardMaterial({ map: createWhiteboardTexture(), roughness: 0.4 })
    );
    wbFace.position.set(1.2, 2.35, -6.96);
    this.scene.add(wbFrame, wbFace);

    // Decorative potted plants around corners
    this._buildPlant(-8.2, 5.8, 1.15);
    this._buildPlant(8.1, 5.8, 1.1);
    this._buildPlant(8.2, -5.8, 1.0);
    this._buildPlant(-0.8, -6.2, 0.9);
  }

  _buildBossOffice() {
    // Cozy woven rug in Boss Office
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 0.03, 5.0),
      new THREE.MeshStandardMaterial({ color: 0xf4e3c8, roughness: 0.92 })
    );
    rug.position.set(-5.2, 0.015, -3.9);
    rug.receiveShadow = true;
    this.scene.add(rug);

    // Glass partition walls separating the Boss Office (with open doorway!)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff3ff,
      transparent: true,
      opacity: 0.34,
      roughness: 0.12,
      metalness: 0.05,
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.4, metalness: 0.3 });

    // Front glass partition (z = -0.9, from x = -9.1 to -3.6 — leaves wide doorway on right!)
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.6, 0.08), glassMat);
    frontGlass.position.set(-6.35, 1.35, -0.9);
    const frontTopBar = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.1, 0.14), brassMat);
    frontTopBar.position.set(-6.35, 2.66, -0.9);
    const frontBotBar = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.16, 0.14), brassMat);
    frontBotBar.position.set(-6.35, 0.08, -0.9);
    this.scene.add(frontGlass, frontTopBar, frontBotBar);
    this._addCollider(-9.2, -3.55, -1.1, -0.7);

    // Side glass partition (x = -1.65, from z = -7.1 to -3.4 — leaves doorway from z=-3.4 to -0.9!)
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 3.7), glassMat);
    sideGlass.position.set(-1.65, 1.35, -5.25);
    const sideTopBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 3.75), brassMat);
    sideTopBar.position.set(-1.65, 2.66, -5.25);
    const sideBotBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 3.75), brassMat);
    sideBotBar.position.set(-1.65, 0.08, -5.25);
    this.scene.add(sideGlass, sideTopBar, sideBotBar);
    this._addCollider(-1.85, -1.45, -7.2, -3.35);

    // Executive Walnut Boss Desk
    const deskGroup = new THREE.Group();
    deskGroup.position.set(BOSS_DESK_POS.x, 0, BOSS_DESK_POS.z);

    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x6b4630, roughness: 0.52 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x2e2622, roughness: 0.45 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 1.25), walnutMat);
    top.position.y = 0.88;
    top.castShadow = true;
    top.receiveShadow = true;
    deskGroup.add(top);

    [
      [-1.12, -0.48],
      [1.12, -0.48],
      [-1.12, 0.48],
      [1.12, 0.48],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.86, 0.1), legMat);
      leg.position.set(lx, 0.43, lz);
      leg.castShadow = true;
      deskGroup.add(leg);
    });

    // Gold "WAI YAN" nameplate
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.22, 0.14),
      new THREE.MeshStandardMaterial({
        map: createSignTexture('WAI YAN', 'BOSS OF AI', '#FFD166', '#2B211E'),
        roughness: 0.35,
      })
    );
    plate.position.set(0.75, 1.04, 0.42);
    plate.rotation.y = -0.15;
    deskGroup.add(plate);

    // Boss Executive Monitor (faces the Boss chair at -Z)
    this.bossScreen = createMonitorScreen('boss', '#38BDF8');
    const monStand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.16), legMat);
    monStand.position.set(-0.2, 1.06, 0.12);
    const monFrame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.72, 0.08), legMat);
    monFrame.position.set(-0.2, 1.38, 0.12);
    monFrame.castShadow = true;
    const monFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.6),
      new THREE.MeshBasicMaterial({ map: this.bossScreen.texture })
    );
    monFace.position.set(-0.2, 1.38, 0.075);
    monFace.rotation.y = Math.PI;
    // Also show mirror screen on front side so isometric camera clearly sees NEW MAIL flashing!
    const monFrontMirror = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.6),
      new THREE.MeshBasicMaterial({ map: this.bossScreen.texture })
    );
    monFrontMirror.position.set(-0.2, 1.38, 0.165);
    deskGroup.add(monStand, monFrame, monFace, monFrontMirror);

    // Floating 3D Mail Beacon above Boss PC (pulses when unread email arrives!)
    const mailBeacon = createBubbleSprite('', '#FF6B57', 440, 148);
    mailBeacon.updateSpeech('✉️ New Work Email!', '#FFF5F2', '#FF6B57');
    mailBeacon.sprite.position.set(-0.2, 2.48, 0.1);
    mailBeacon.sprite.scale.set(2.0, 0.68, 1);
    mailBeacon.sprite.visible = false;
    deskGroup.add(mailBeacon.sprite);
    this.bossMailBeacon = mailBeacon;

    // Boss Desk label (auto-hides when New Work Email beacon is active so they never overlap)
    const bossLabel = createBubbleSprite('', '#3B6EA5', 460, 176);
    bossLabel.updateBadge("Wai Yan's Desk", 'Sit to check AI emails', '#3B6EA5');
    bossLabel.sprite.position.set(0, 2.58, -0.3);
    bossLabel.sprite.scale.set(1.85, 0.7, 1);
    deskGroup.add(bossLabel.sprite);
    this.bossLabel = bossLabel;

    // Invisible click hit-box for Boss desk
    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 2.2, 2.5),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitBox.position.set(0, 1.1, -0.4);
    hitBox.userData = { type: 'boss_desk' };
    deskGroup.add(hitBox);
    this.clickTargets.push(hitBox);

    this.scene.add(deskGroup);
    this._addCollider(BOSS_DESK_POS.x - 1.32, BOSS_DESK_POS.x + 1.32, BOSS_DESK_POS.z - 0.62, BOSS_DESK_POS.z + 0.62);

    // Plush Executive Boss Chair
    const chairGroup = new THREE.Group();
    chairGroup.position.set(BOSS_CHAIR_POS.x, 0, BOSS_CHAIR_POS.z);
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x324b6b, roughness: 0.48 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.72), leatherMat);
    seat.position.y = 0.52;
    seat.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.92, 0.14), leatherMat);
    back.position.set(0, 0.98, -0.32);
    back.castShadow = true;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.48, 8), legMat);
    stem.position.y = 0.24;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10), legMat);
    base.position.y = 0.05;
    chairGroup.add(seat, back, stem, base);
    this.scene.add(chairGroup);

    // Bookshelf + Gold Trophy inside Boss Office
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.0, 0.45), walnutMat);
    shelf.position.set(-8.2, 1.0, -5.8);
    shelf.castShadow = true;
    const trophy = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.08, 0.34, 10),
      new THREE.MeshStandardMaterial({ color: 0xffcf40, roughness: 0.25, metalness: 0.6 })
    );
    trophy.position.set(-8.2, 2.18, -5.8);
    this.scene.add(shelf, trophy);
    this._addCollider(-8.95, -7.4, -6.15, -5.45);
    this._buildPlant(-8.2, -2.0, 0.95);
  }

  _buildBreakNook() {
    // Cozy coffee & donut counter along left-front wall
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.92, 2.4),
      new THREE.MeshStandardMaterial({ color: 0xfff8ef, roughness: 0.65 })
    );
    counter.position.set(-8.4, 0.46, 2.4);
    counter.castShadow = true;
    counter.receiveShadow = true;
    const counterTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 0.08, 2.48),
      new THREE.MeshStandardMaterial({ color: 0xb6865e, roughness: 0.55 })
    );
    counterTop.position.set(-8.4, 0.96, 2.4);
    this.scene.add(counter, counterTop);

    // Espresso machine
    const espresso = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.52, 0.48),
      new THREE.MeshStandardMaterial({ color: 0xd94f4f, roughness: 0.35, metalness: 0.25 })
    );
    espresso.position.set(-8.4, 1.24, 1.8);
    espresso.castShadow = true;
    this.scene.add(espresso);

    // Pink donut box!
    const donutBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.14, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xffb3c6, roughness: 0.65 })
    );
    donutBox.position.set(-8.35, 1.07, 2.85);
    donutBox.rotation.y = 0.2;
    this.scene.add(donutBox);

    this._addCollider(-9.0, -7.8, 1.1, 3.7);
  }

  _buildAgents() {
    const deskWoodMat = new THREE.MeshStandardMaterial({ color: 0xe2b887, roughness: 0.58 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.45 });

    AGENTS.forEach((agentCfg) => {
      const station = new THREE.Group();
      station.position.set(agentCfg.deskPos.x, 0, agentCfg.deskPos.z);

      // Desk
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.11, 1.1), deskWoodMat);
      top.position.y = 0.84;
      top.castShadow = true;
      top.receiveShadow = true;
      station.add(top);

      [
        [-0.96, -0.44],
        [0.96, -0.44],
        [-0.96, 0.44],
        [0.96, 0.44],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 0.08), metalMat);
        leg.position.set(lx, 0.41, lz);
        leg.castShadow = true;
        station.add(leg);
      });

      // Monitor with animated canvas texture
      const screen = createMonitorScreen(agentCfg.isPM ? 'pm' : 'idle', agentCfg.color);
      const monStand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.14), metalMat);
      monStand.position.set(0, 1.0, -0.18);
      const monBody = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.6, 0.07), metalMat);
      monBody.position.set(0, 1.28, -0.18);
      monBody.castShadow = true;
      const monScreenFront = new THREE.Mesh(
        new THREE.PlaneGeometry(0.86, 0.5),
        new THREE.MeshBasicMaterial({ map: screen.texture })
      );
      monScreenFront.position.set(0, 1.28, -0.14);
      const monScreenBack = new THREE.Mesh(
        new THREE.PlaneGeometry(0.86, 0.5),
        new THREE.MeshBasicMaterial({ map: screen.texture })
      );
      monScreenBack.position.set(0, 1.28, -0.22);
      monScreenBack.rotation.y = Math.PI;
      station.add(monStand, monBody, monScreenFront, monScreenBack);

      // Keyboard
      const kb = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.03, 0.2),
        new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.5 })
      );
      kb.position.set(0, 0.91, 0.16);
      station.add(kb);

      // Desk props per agent!
      if (agentCfg.isPM) {
        // Barnaby's Project Manager HQ props: Sprint Clipboard, Boba cup, "PM HQ" desk sign, lounge beanbag!
        const clipboard = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.04, 0.54),
          new THREE.MeshStandardMaterial({ color: 0xd98a4a, roughness: 0.65 })
        );
        clipboard.position.set(-0.72, 0.92, 0.14);
        clipboard.rotation.y = 0.2;
        const paper = new THREE.Mesh(
          new THREE.BoxGeometry(0.34, 0.045, 0.44),
          new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.5 })
        );
        paper.position.set(-0.72, 0.93, 0.14);
        paper.rotation.y = 0.2;
        station.add(clipboard, paper);

        // Signature PM Boba tea cup
        const cup = new THREE.Mesh(
          new THREE.CylinderGeometry(0.075, 0.06, 0.2, 10),
          new THREE.MeshStandardMaterial({ color: 0xf3d5b5, roughness: 0.4 })
        );
        cup.position.set(0.74, 0.99, 0.14);
        station.add(cup);

        // "PM HQ — TEAM LEAD" desk sign
        const pmSign = new THREE.Mesh(
          new THREE.BoxGeometry(0.68, 0.3, 0.06),
          new THREE.MeshStandardMaterial({
            map: createSignTexture('PM HQ', 'PROJECT LEAD', '#FFE8D6', '#C94C24'),
            roughness: 0.5,
          })
        );
        pmSign.position.set(0.68, 1.04, -0.32);
        pmSign.rotation.y = -0.3;
        station.add(pmSign);

        // Cozy yellow beanbag next to Barnaby's PM corner
        const beanbag = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 14, 12),
          new THREE.MeshStandardMaterial({ color: 0xffcf56, roughness: 0.85 })
        );
        beanbag.scale.set(1.15, 0.58, 1.15);
        beanbag.position.set(1.9, 0.28, -0.2);
        beanbag.castShadow = true;
        station.add(beanbag);
      } else {
        // Coffee mug + accent desk lamp
        const mug = new THREE.Mesh(
          new THREE.CylinderGeometry(0.07, 0.065, 0.14, 10),
          new THREE.MeshStandardMaterial({ color: agentCfg.outfitColor, roughness: 0.4 })
        );
        mug.position.set(0.72, 0.96, 0.14);
        station.add(mug);

        const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.45, 8), metalMat);
        lampPost.position.set(-0.78, 1.1, -0.22);
        const lampHead = new THREE.Mesh(
          new THREE.ConeGeometry(0.14, 0.18, 10),
          new THREE.MeshStandardMaterial({ color: agentCfg.hatColor, roughness: 0.4 })
        );
        lampHead.position.set(-0.72, 1.32, -0.18);
        lampHead.rotation.z = -0.45;
        station.add(lampPost, lampHead);
      }

      // Swivel chair + Cute Agent seated inside (swivels together!)
      const swivelPivot = new THREE.Group();
      swivelPivot.position.set(0, 0, 0.92);
      swivelPivot.rotation.y = agentCfg.chairRotation;

      const chairMat = new THREE.MeshStandardMaterial({
        color: agentCfg.isPM ? 0xff7e47 : 0x4b5563,
        roughness: 0.55,
      });
      const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.6), chairMat);
      cSeat.position.y = 0.46;
      cSeat.castShadow = true;
      const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.65, 0.1), chairMat);
      cBack.position.set(0, 0.8, -0.26);
      cBack.castShadow = true;
      const cStem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.42, 8), metalMat);
      cStem.position.y = 0.22;
      swivelPivot.add(cSeat, cBack, cStem);

      const character = createCuteCharacter(agentCfg);
      character.root.position.set(0, 0.34, 0.04);
      swivelPivot.add(character.root);
      station.add(swivelPivot);

      // Click hit-box for easy click-to-talk
      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 2.5, 2.3),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(0, 1.15, 0.45);
      hitBox.userData = { type: 'agent', agentId: agentCfg.id };
      station.add(hitBox);
      this.clickTargets.push(hitBox);

      this.scene.add(station);

      // Collider for desk (leaves front/side space for Boss to stand right next to agent)
      this._addCollider(
        agentCfg.deskPos.x - 1.25,
        agentCfg.deskPos.x + 1.25,
        agentCfg.deskPos.z - 0.7,
        agentCfg.deskPos.z + 1.25
      );

      this.agentEntities.set(agentCfg.id, {
        config: agentCfg,
        station,
        swivelPivot,
        character,
        screen,
        baseChairRot: agentCfg.chairRotation,
        state: 'idle',
        speechClearAt: 0,
        celebrateUntil: 0,
        progress: 0,
      });
    });
  }

  _buildBossPlayer() {
    this.boss = createCuteCharacter({
      isBoss: true,
      outfitColor: 0x2b4570,
      skinColor: 0xffe0c4,
    });
    this.boss.root.position.set(BOSS_SPAWN_POS.x, 0, BOSS_SPAWN_POS.z);
    this.scene.add(this.boss.root);
  }

  _buildClickMarker() {
    const geo = new THREE.RingGeometry(0.18, 0.32, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffb703,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.clickMarker = new THREE.Mesh(geo, mat);
    this.clickMarker.rotation.x = -Math.PI / 2;
    this.clickMarker.position.y = 0.04;
    this.clickMarker.visible = false;
    this.scene.add(this.clickMarker);
  }

  _bindEvents() {
    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', this._onResize);

    this._onKeyDown = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (document.querySelector('dialog[open]')) return;

      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        this.keys.add(k);
        this.walkTarget = null;
        this.pendingActionAfterWalk = null;
        if (this.isBossSitting) {
          this.standUpBoss();
        }
      } else if (k === 'q') {
        this.cameraYaw -= 0.25;
      } else if (k === 'r') {
        this.cameraYaw += 0.25;
      } else if (k === 'e') {
        if (this.nearbyTarget) {
          this._triggerInteract(this.nearbyTarget);
        }
      }
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.key.toLowerCase());
    };

    const dom = this.renderer.domElement;

    this._onPointerDown = (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      if (e.button === 2 || e.shiftKey) {
        this.isOrbitDragging = true;
        this.dragStart = { x: e.clientX, y: e.clientY };
      }
    };

    this._onPointerMove = (e) => {
      if (this.isOrbitDragging) {
        const dx = e.clientX - this.dragStart.x;
        this.dragStart = { x: e.clientX, y: e.clientY };
        this.cameraYaw -= dx * 0.008;
      }
    };

    this._onPointerUp = (e) => {
      if (this.isOrbitDragging) {
        this.isOrbitDragging = false;
        return;
      }
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist > 7 || e.button !== 0) return;

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);

      // Check agent or Boss Desk clicks first
      const objHits = this.raycaster.intersectObjects(this.clickTargets, false);
      if (objHits.length > 0) {
        const data = objHits[0].object.userData;
        if (data.type === 'agent') {
          this.walkToAgent(data.agentId);
          return;
        }
        if (data.type === 'boss_desk') {
          this.walkToBossDesk();
          return;
        }
      }

      // Otherwise walk to floor point
      const floorHits = this.raycaster.intersectObject(this.floorMesh, false);
      if (floorHits.length > 0) {
        const pt = floorHits[0].point;
        if (this.isBossSitting) this.standUpBoss();
        this.conversationAgentId = null;
        this.callbacks.onConversationEnd?.();
        const tx = THREE.MathUtils.clamp(pt.x, -8.4, 8.4);
        const tz = THREE.MathUtils.clamp(pt.z, -6.3, 6.4);
        this._setWalkPath(tx, tz, null);
      }
    };

    this._onWheel = (e) => {
      this.cameraZoom = THREE.MathUtils.clamp(this.cameraZoom + e.deltaY * 0.0008, 0.65, 1.5);
    };

    this._onContextMenu = (e) => e.preventDefault();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    dom.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    dom.addEventListener('wheel', this._onWheel, { passive: true });
    dom.addEventListener('contextmenu', this._onContextMenu);
  }

  _isInsideBossOffice(x, z) {
    return x < -1.8 && z < -1.0;
  }

  _setWalkPath(targetX, targetZ, pendingAction = null) {
    const bx = this.boss.root.position.x;
    const bz = this.boss.root.position.z;
    const startInside = this._isInsideBossOffice(bx, bz);
    const endInside = this._isInsideBossOffice(targetX, targetZ);

    this.walkQueue = [];
    // Route smoothly through the open glass doorway whenever entering or exiting the Boss Office
    if (startInside !== endInside) {
      this.walkQueue.push(new THREE.Vector3(-2.55, 0, -2.0));
      if (!endInside) {
        this.walkQueue.push(new THREE.Vector3(-2.55, 0, -0.1));
      }
    }
    this.walkQueue.push(new THREE.Vector3(targetX, 0, targetZ));
    this.walkTarget = this.walkQueue.shift();
    this.pendingActionAfterWalk = pendingAction;
    this.clickMarker.position.set(targetX, 0.04, targetZ);
    this.clickMarker.visible = true;
  }

  walkToAgent(agentId) {
    const ent = this.agentEntities.get(agentId);
    if (!ent) return;
    if (this.isBossSitting) this.standUpBoss();
    if (this.conversationAgentId && this.conversationAgentId !== agentId) {
      this.conversationAgentId = null;
      this.callbacks.onConversationEnd?.();
    }
    const { x, z } = ent.config.deskPos;
    // Stand comfortably in front/side of the agent
    const targetZ = z > 0 ? z - 1.45 : z + 1.95;
    const targetX = agentId === 'barnaby' ? x - 1.35 : x;
    this._setWalkPath(targetX, targetZ, { type: 'agent', agentId });
    this.setCameraMode('follow');
  }

  walkToBossDesk() {
    if (this.isBossSitting) {
      this.callbacks.onOpenBossInbox?.();
      return;
    }
    this.conversationAgentId = null;
    this.callbacks.onConversationEnd?.();
    // Open, collider-free spot right beside the executive desk & chair
    this._setWalkPath(-2.65, -3.45, { type: 'boss_desk' });
    this.setCameraMode('follow');
  }

  sitAtBossDesk() {
    this.isBossSitting = true;
    this.walkTarget = null;
    this.walkQueue = [];
    this.clickMarker.visible = false;
    this.conversationAgentId = null;
    this.boss.root.position.set(BOSS_CHAIR_POS.x, 0.34, BOSS_CHAIR_POS.z + 0.08);
    this.boss.root.rotation.y = 0; // face desk (+Z)
    soundEngine.playPop();
    this.callbacks.onBossSitChange?.(true);
    this.callbacks.onOpenBossInbox?.();
  }

  standUpBoss() {
    if (!this.isBossSitting) return;
    this.isBossSitting = false;
    // Guaranteed collider-free exit spot aligned with the Boss Office doorway!
    this.boss.root.position.set(-2.65, 0, -3.45);
    this.boss.root.rotation.y = 0;
    this.callbacks.onBossSitChange?.(false);
  }

  _triggerInteract(target) {
    if (target.type === 'boss_desk') {
      this.sitAtBossDesk();
    } else if (target.type === 'agent') {
      this.focusConversation(target.agentId);
      this.callbacks.onInteractAgent?.(target.agentId);
    }
  }

  focusConversation(agentId) {
    this.conversationAgentId = agentId;
    if (!agentId) return;
    const ent = this.agentEntities.get(agentId);
    if (ent) {
      // Face Boss toward the agent
      const dx = ent.config.deskPos.x - this.boss.root.position.x;
      const dz = ent.config.deskPos.z + 0.92 - this.boss.root.position.z;
      this.boss.root.rotation.y = Math.atan2(dx, dz);
    }
  }

  setCameraMode(mode) {
    this.cameraMode = mode;
    if (mode !== 'follow') {
      this.conversationAgentId = null;
    }
    this.callbacks.onCameraModeChange?.(mode);
  }

  setAgentState(agentId, state, statusText = null, progress = 0) {
    const ent = this.agentEntities.get(agentId);
    if (!ent) return;
    ent.state = state;
    ent.character.state = state;
    ent.progress = progress;

    if (state === 'celebrating') {
      ent.celebrateUntil = performance.now() + 3600;
      this.showAgentSpeech(agentId, 'Woohoo! Thanks Boss! 🎉', 3400);
    }

    const labelMap = {
      idle: ent.config.slacker ? 'Doing Literally Nothing' : 'Ready for orders',
      listening: 'Listening to Boss...',
      working: statusText || 'Working via Antigravity...',
      celebrating: 'Approved by Boss! ★',
      slacking: 'Vibing (0% Progress)',
    };
    ent.character.badge?.updateBadge(
      ent.config.name,
      statusText || labelMap[state] || 'Ready',
      ent.config.color,
      state === 'working' ? progress : null
    );
  }

  showAgentSpeech(agentId, text, durationMs = 5200) {
    const ent = this.agentEntities.get(agentId);
    if (!ent || !ent.character.speech) return;
    ent.character.speech.updateSpeech(text, '#FFFDF8', ent.config.color);
    ent.speechClearAt = performance.now() + durationMs;
  }

  setAgentSpeaking(agentId, isSpeaking) {
    const ent = this.agentEntities.get(agentId);
    if (!ent) return;
    ent.character.setSpeaking(isSpeaking);
  }

  setUnreadEmails(count) {
    this.unreadEmails = count;
    if (this.bossLabel) {
      this.bossLabel.sprite.visible = count === 0;
    }
    if (this.bossMailBeacon) {
      this.bossMailBeacon.sprite.visible = count > 0;
      if (count > 0) {
        this.bossMailBeacon.updateSpeech(
          count === 1 ? '✉️ 1 New Work Email!' : `✉️ ${count} New Work Emails!`,
          '#FFF5F2',
          '#FF6B57'
        );
      }
    }
  }

  _canMoveTo(nx, nz) {
    if (nx < -8.55 || nx > 8.55 || nz < -6.45 || nz > 6.55) return false;
    const pad = 0.34;
    const curX = this.boss?.root?.position?.x ?? nx;
    const curZ = this.boss?.root?.position?.z ?? nz;
    for (const c of this.colliders) {
      const inNext = nx > c.minX - pad && nx < c.maxX + pad && nz > c.minZ - pad && nz < c.maxZ + pad;
      if (!inNext) continue;
      // Safety escape: if Boss is somehow already overlapping this collider, allow moving away from its center
      const inCur = curX > c.minX - pad && curX < c.maxX + pad && curZ > c.minZ - pad && curZ < c.maxZ + pad;
      if (inCur) {
        const cx = (c.minX + c.maxX) * 0.5;
        const cz = (c.minZ + c.maxZ) * 0.5;
        const curDist = Math.hypot(curX - cx, curZ - cz);
        const nextDist = Math.hypot(nx - cx, nz - cz);
        if (nextDist >= curDist) continue;
      }
      return false;
    }
    return true;
  }

  _updateMovement(dt) {
    if (this.isBossSitting) {
      this.boss.animate(this.elapsed, dt, { sitting: true });
      return;
    }

    let moveX = 0;
    let moveZ = 0;

    if (this.keys.has('w') || this.keys.has('arrowup')) moveZ -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) moveZ += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) moveX -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) moveX += 1;

    let isWalking = false;
    const speed = 4.6;

    if (moveX !== 0 || moveZ !== 0) {
      this.walkTarget = null;
      this.walkQueue = [];
      this.clickMarker.visible = false;

      // Rotate input relative to camera yaw
      const len = Math.hypot(moveX, moveZ);
      moveX /= len;
      moveZ /= len;
      const cos = Math.cos(this.cameraYaw);
      const sin = Math.sin(this.cameraYaw);
      const worldX = moveX * cos + moveZ * sin;
      const worldZ = -moveX * sin + moveZ * cos;

      const nx = this.boss.root.position.x + worldX * speed * dt;
      const nz = this.boss.root.position.z + worldZ * speed * dt;
      if (this._canMoveTo(nx, this.boss.root.position.z)) this.boss.root.position.x = nx;
      if (this._canMoveTo(this.boss.root.position.x, nz)) this.boss.root.position.z = nz;

      const targetYaw = Math.atan2(worldX, worldZ);
      this.boss.root.rotation.y = this._lerpAngle(this.boss.root.rotation.y, targetYaw, dt * 12);
      isWalking = true;
      soundEngine.playFootstep();

      // Break conversation camera if walking far away
      if (this.conversationAgentId) {
        const ent = this.agentEntities.get(this.conversationAgentId);
        if (ent) {
          const d = Math.hypot(
            this.boss.root.position.x - ent.config.deskPos.x,
            this.boss.root.position.z - (ent.config.deskPos.z + 0.92)
          );
          if (d > 3.6) {
            this.conversationAgentId = null;
            this.callbacks.onConversationEnd?.();
          }
        }
      }
    } else if (this.walkTarget) {
      const dx = this.walkTarget.x - this.boss.root.position.x;
      const dz = this.walkTarget.z - this.boss.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25) {
        if (this.walkQueue && this.walkQueue.length > 0) {
          this.walkTarget = this.walkQueue.shift();
        } else {
          this.walkTarget = null;
          this.clickMarker.visible = false;
          if (this.pendingActionAfterWalk) {
            const action = this.pendingActionAfterWalk;
            this.pendingActionAfterWalk = null;
            this._triggerInteract(action);
          }
        }
      } else {
        const stepX = (dx / dist) * speed * dt;
        const stepZ = (dz / dist) * speed * dt;
        const nx = this.boss.root.position.x + stepX;
        const nz = this.boss.root.position.z + stepZ;
        let moved = false;
        if (this._canMoveTo(nx, this.boss.root.position.z)) {
          this.boss.root.position.x = nx;
          moved = true;
        }
        if (this._canMoveTo(this.boss.root.position.x, nz)) {
          this.boss.root.position.z = nz;
          moved = true;
        }
        if (!moved) {
          if (this.walkQueue && this.walkQueue.length > 0) {
            this.walkTarget = this.walkQueue.shift();
          } else {
            this.walkTarget = null;
            this.clickMarker.visible = false;
            if (this.pendingActionAfterWalk) {
              const action = this.pendingActionAfterWalk;
              this.pendingActionAfterWalk = null;
              this._triggerInteract(action);
            }
          }
        } else {
          const targetYaw = Math.atan2(dx, dz);
          this.boss.root.rotation.y = this._lerpAngle(this.boss.root.rotation.y, targetYaw, dt * 12);
          isWalking = true;
          soundEngine.playFootstep();
        }
      }
    }

    this.boss.animate(this.elapsed, dt, { walking: isWalking });

    if (this.clickMarker.visible) {
      const pulse = 0.85 + 0.25 * Math.sin(this.elapsed * 8);
      this.clickMarker.scale.set(pulse, pulse, 1);
    }
  }

  _updateProximity() {
    if (this.isBossSitting) {
      this._setNearby({ type: 'boss_desk', label: 'Open Boss Email Inbox' });
      return;
    }

    const bx = this.boss.root.position.x;
    const bz = this.boss.root.position.z;

    let closest = null;
    let bestDist = 2.85;

    for (const [id, ent] of this.agentEntities.entries()) {
      const ax = ent.config.deskPos.x;
      const az = ent.config.deskPos.z + 0.7;
      const d = Math.hypot(bx - ax, bz - az);
      if (d < bestDist) {
        bestDist = d;
        closest = { type: 'agent', agentId: id, name: ent.config.name, role: ent.config.role };
      }
    }

    const bossDeskDist = Math.hypot(bx - BOSS_CHAIR_POS.x, bz - BOSS_CHAIR_POS.z);
    if (bossDeskDist < 2.4 && bossDeskDist < bestDist) {
      closest = { type: 'boss_desk', label: 'Sit at Boss Desk & Check Mail' };
    }

    this._setNearby(closest);
  }

  _setNearby(target) {
    const prevKey = this.nearbyTarget ? `${this.nearbyTarget.type}:${this.nearbyTarget.agentId || ''}` : '';
    const nextKey = target ? `${target.type}:${target.agentId || ''}` : '';
    if (prevKey !== nextKey) {
      this.nearbyTarget = target;
      this.callbacks.onNearbyChange?.(target);
    }
  }

  _updateAgents(dt) {
    const now = performance.now();
    const bx = this.boss.root.position.x;
    const bz = this.boss.root.position.z;

    for (const [id, ent] of this.agentEntities.entries()) {
      if (ent.state === 'celebrating' && now > ent.celebrateUntil) {
        this.setAgentState(id, 'idle');
      }

      if (ent.speechClearAt && now > ent.speechClearAt) {
        ent.speechClearAt = 0;
        ent.character.speech?.updateSpeech('');
      }

      // Determine chair swivel rotation!
      const isFocused = this.conversationAgentId === id || (this.nearbyTarget?.agentId === id && !this.isBossSitting);
      let desiredChairYaw = ent.baseChairRot;

      if (isFocused) {
        const dx = bx - ent.config.deskPos.x;
        const dz = bz - (ent.config.deskPos.z + 0.92);
        desiredChairYaw = Math.atan2(dx, dz);
      } else if (ent.config.isPM && ent.state === 'coordinating') {
        // Barnaby glances smoothly between Pip, Mochi, and Byte while orchestrating!
        desiredChairYaw = ent.baseChairRot + Math.sin(this.elapsed * 1.1) * 0.45;
      }

      ent.swivelPivot.rotation.y = this._lerpAngle(ent.swivelPivot.rotation.y, desiredChairYaw, dt * 6);

      ent.character.animate(this.elapsed, dt, {
        state: ent.state,
        facingTarget: isFocused,
      });

      // Update animated desk monitors (~15 fps is super crisp & cheap)
      if (Math.floor((this.elapsed - dt) * 15) !== Math.floor(this.elapsed * 15)) {
        const screenMode = ent.config.isPM
          ? ent.state === 'working' || ent.state === 'coordinating'
            ? 'coordinating'
            : 'pm'
          : ent.state;
        ent.screen.render(this.elapsed, screenMode);
      }
    }

    // Update Boss screen & floating mail beacon
    if (Math.floor((this.elapsed - dt) * 10) !== Math.floor(this.elapsed * 10)) {
      this.bossScreen.render(this.elapsed, 'boss', this.unreadEmails);
    }
    if (this.bossMailBeacon?.sprite.visible) {
      this.bossMailBeacon.sprite.position.y = 2.38 + Math.sin(this.elapsed * 4.5) * 0.14;
    }
  }

  _updateCamera(dt) {
    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (this.cameraMode === 'overview') {
      desiredPos.set(0, 14.2 * this.cameraZoom, 13.8 * this.cameraZoom);
      desiredLook.set(0, 0.4, -0.4);
    } else if (this.cameraMode === 'barnaby') {
      const b = this.agentEntities.get('barnaby').config.deskPos;
      desiredPos.set(b.x - 3.6, 3.85, b.z + 5.1);
      desiredLook.set(b.x + 0.05, 1.55, b.z + 0.55);
    } else if (this.cameraMode === 'boss' || this.isBossSitting) {
      desiredPos.set(BOSS_DESK_POS.x + 1.8, 3.5, BOSS_DESK_POS.z - 3.6);
      desiredLook.set(BOSS_DESK_POS.x - 0.15, 1.25, BOSS_DESK_POS.z + 0.2);
    } else if (this.conversationAgentId) {
      // Smooth cinematic close-up framing both Boss and the AI agent with room for speech bubbles!
      const ent = this.agentEntities.get(this.conversationAgentId);
      const ax = ent.config.deskPos.x;
      const az = ent.config.deskPos.z + 0.65;
      const midX = (this.boss.root.position.x + ax) * 0.5;
      const midZ = (this.boss.root.position.z + az) * 0.5;
      desiredLook.set(midX, 1.55, midZ);
      desiredPos.set(midX + Math.sin(this.cameraYaw + 0.38) * 6.2, 4.35, midZ + Math.cos(this.cameraYaw + 0.38) * 6.2);
    } else {
      // Follow Boss isometric camera
      const bx = this.boss.root.position.x;
      const bz = this.boss.root.position.z;
      const radius = 10.6 * this.cameraZoom;
      const height = 8.4 * this.cameraZoom;
      desiredLook.set(bx, 1.0, bz);
      desiredPos.set(
        bx + Math.sin(this.cameraYaw) * radius,
        height,
        bz + Math.cos(this.cameraYaw) * radius
      );
    }

    this.camera.position.lerp(desiredPos, Math.min(1, dt * 5.5));
    this.cameraLookAt.lerp(desiredLook, Math.min(1, dt * 6.5));
    this.camera.lookAt(this.cameraLookAt);
  }

  _lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * Math.min(1, t);
  }

  _animate() {
    this.rafId = requestAnimationFrame(this._animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    this._updateMovement(dt);
    this._updateProximity();
    this._updateAgents(dt);
    this._updateCamera(dt);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.renderer.dispose();
  }
}
