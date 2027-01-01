import * as THREE from 'three';

function createRoundedMaterial(color, roughness = 0.58, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

/**
 * Helper to draw a crisp high-DPI floating label or speech bubble sprite
 */
export function createBubbleSprite(initialText = '', accentColor = '#2EB89B', width = 512, height = 160) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(width / 200, height / 200, 1);
  sprite.renderOrder = 20;

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function updateBadge(name, statusText, statusColor = accentColor, progress = null) {
    ctx.clearRect(0, 0, width, height);

    const padX = 22;
    const padY = 16;
    const boxW = width - padX * 2;
    const boxH = height - padY * 2;

    // Shadow
    ctx.save();
    ctx.shadowColor = 'rgba(40, 28, 22, 0.22)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    drawRoundedRect(padX, padY, boxW, boxH, 32);
    ctx.fillStyle = 'rgba(255, 252, 246, 0.96)';
    ctx.fill();
    ctx.restore();

    // Subtle warm border
    drawRoundedRect(padX, padY, boxW, boxH, 32);
    ctx.lineWidth = 4;
    ctx.strokeStyle = statusColor;
    ctx.stroke();

    // Status dot
    ctx.beginPath();
    ctx.arc(padX + 38, padY + 42, 11, 0, Math.PI * 2);
    ctx.fillStyle = statusColor;
    ctx.fill();

    // Name
    ctx.font = '700 32px "Fredoka", "Nunito", system-ui, sans-serif';
    ctx.fillStyle = '#2B211E';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, padX + 62, padY + 42);

    // Status line
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = '#5E4F48';
    const clipped = statusText.length > 34 ? `${statusText.slice(0, 32)}…` : statusText;
    ctx.fillText(clipped, padX + 30, padY + 88);

    // Optional progress bar neatly inside bottom padding of pill
    if (typeof progress === 'number' && progress > 0 && progress < 100) {
      const barX = padX + 30;
      const barY = padY + 116;
      const barW = boxW - 60;
      const barH = 10;
      drawRoundedRect(barX, barY, barW, barH, 5);
      ctx.fillStyle = '#EFE6DC';
      ctx.fill();
      drawRoundedRect(barX, barY, Math.max(14, (barW * progress) / 100), barH, 5);
      ctx.fillStyle = statusColor;
      ctx.fill();
    }

    texture.needsUpdate = true;
  }

  function updateSpeech(text, bgColor = '#FFFDF8', borderColor = accentColor) {
    ctx.clearRect(0, 0, width, height);
    if (!text) {
      sprite.visible = false;
      texture.needsUpdate = true;
      return;
    }
    sprite.visible = true;

    ctx.save();
    ctx.shadowColor = 'rgba(40, 28, 22, 0.2)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    drawRoundedRect(16, 14, width - 32, height - 42, 28);
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.restore();

    drawRoundedRect(16, 14, width - 32, height - 42, 28);
    ctx.lineWidth = 4;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    // Pointer triangle at bottom
    ctx.beginPath();
    ctx.moveTo(width / 2 - 14, height - 29);
    ctx.lineTo(width / 2, height - 8);
    ctx.lineTo(width / 2 + 14, height - 29);
    ctx.closePath();
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Cover triangle top seam
    ctx.fillStyle = bgColor;
    ctx.fillRect(width / 2 - 12, height - 34, 24, 9);

    // Wrap text nicely into max 2 lines
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = '#2B211E';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const words = text.split(' ');
    const lines = [];
    let current = '';
    for (const w of words) {
      const next = current ? `${current} ${w}` : w;
      if (ctx.measureText(next).width > width - 84 && current) {
        lines.push(current);
        current = w;
        if (lines.length === 2) break;
      } else {
        current = next;
      }
    }
    if (lines.length < 2 && current) lines.push(current);
    if (lines.length === 2 && words.join(' ').length > lines.join(' ').length + 2) {
      lines[1] = `${lines[1].slice(0, Math.max(0, lines[1].length - 2))}…`;
    }

    const centerY = (height - 26) / 2;
    if (lines.length === 1) {
      ctx.fillText(lines[0], width / 2, centerY);
    } else {
      ctx.fillText(lines[0], width / 2, centerY - 16);
      ctx.fillText(lines[1], width / 2, centerY + 16);
    }
    ctx.textAlign = 'left';

    texture.needsUpdate = true;
  }

  if (initialText) updateSpeech(initialText);

  return { sprite, updateBadge, updateSpeech };
}

/**
 * Animated canvas screen texture for desk monitors
 */
export function createMonitorScreen(mode = 'idle', accent = '#2EB89B') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  let ballX = 90;
  let ballY = 70;
  let vx = 1.9;
  let vy = 1.5;

  function render(t, currentMode = mode, unreadCount = 0) {
    if (currentMode === 'boss') {
      // Boss executive screen
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, 0, 256, 160);
      // Top bar
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, 256, 24);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 12px system-ui';
      ctx.fillText('ANTIGRAVITY MAIL', 10, 16);

      if (unreadCount > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 6);
        ctx.fillStyle = `rgba(255, 114, 94, ${0.85 + pulse * 0.15})`;
        ctx.fillRect(28, 42, 200, 86);
        ctx.strokeStyle = '#FFF7ED';
        ctx.lineWidth = 3;
        ctx.strokeRect(28, 42, 200, 86);

        // Envelope V lines
        ctx.beginPath();
        ctx.moveTo(28, 42);
        ctx.lineTo(128, 92);
        ctx.lineTo(228, 42);
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 18px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(`${unreadCount} NEW WORK MAIL!`, 128, 118);
        ctx.textAlign = 'left';
      } else {
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(18, 42, 95, 16);
        ctx.fillStyle = '#64748B';
        ctx.fillRect(18, 68, 210, 10);
        ctx.fillRect(18, 86, 175, 10);
        ctx.fillRect(18, 104, 190, 10);
        ctx.fillStyle = '#34D399';
        ctx.font = 'bold 13px system-ui';
        ctx.fillText('Inbox All Clear ✓', 18, 138);
      }
      texture.needsUpdate = true;
      return;
    }

    if (currentMode === 'pm' || currentMode === 'coordinating') {
      // Barnaby's Project Manager live Kanban & pipeline screen!
      ctx.fillStyle = '#181E2C';
      ctx.fillRect(0, 0, 256, 160);
      ctx.fillStyle = '#FF7E47';
      ctx.fillRect(0, 0, 256, 22);
      ctx.fillStyle = '#FFFDF8';
      ctx.font = 'bold 11px system-ui';
      ctx.fillText('📋 PM PIPELINE — SPRINT BOARD', 10, 15);

      const cols = [
        { x: 10, label: 'RESEARCH', color: '#D99B26' },
        { x: 92, label: 'UI/UX', color: '#F26B7A' },
        { x: 174, label: 'DEV', color: '#2EB89B' },
      ];
      cols.forEach((c, idx) => {
        ctx.fillStyle = '#242D42';
        ctx.fillRect(c.x, 30, 72, 114);
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x, 30, 72, 14);
        ctx.fillStyle = '#FFFDF8';
        ctx.font = 'bold 8px system-ui';
        ctx.fillText(c.label, c.x + 6, 40);

        const pulse = currentMode === 'coordinating' ? Math.sin(t * 5 + idx * 1.4) * 3 : 0;
        ctx.fillStyle = '#334155';
        ctx.fillRect(c.x + 6, 52 + pulse, 60, 22);
        ctx.fillRect(c.x + 6, 80, 60, 22);
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x + 10, 58 + pulse, 34, 4);
        ctx.fillRect(c.x + 10, 86, 44, 4);
      });
      texture.needsUpdate = true;
      return;
    }

    if (currentMode === 'working') {
      // Rapid scrolling colorful code / design strokes
      ctx.fillStyle = '#18222F';
      ctx.fillRect(0, 0, 256, 160);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 256, 18);

      const offset = (t * 48) % 24;
      for (let i = 0; i < 8; i++) {
        const y = 26 + i * 16 - (offset % 16);
        const w = 40 + ((i * 53 + Math.floor(t * 7) * 19) % 160);
        ctx.fillStyle = i % 3 === 0 ? accent : i % 3 === 1 ? '#FFD166' : '#CBD5E1';
        ctx.fillRect(16 + (i % 2) * 14, y, w, 7);
      }
      // Blinking cursor
      if (Math.floor(t * 5) % 2 === 0) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(198, 132, 10, 14);
      }
      texture.needsUpdate = true;
      return;
    }

    // Idle cozy wallpaper screen
    ctx.fillStyle = '#243447';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(190, 50, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 14px system-ui';
    ctx.fillText('ANTIGRAVITY READY', 18, 44);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '12px system-ui';
    ctx.fillText('Walk up & speak to assign', 18, 68);
    ctx.fillStyle = accent;
    ctx.fillRect(18, 92, 110, 8);
    ctx.fillStyle = '#475569';
    ctx.fillRect(18, 108, 150, 8);
    texture.needsUpdate = true;
  }

  render(0, mode);
  return { texture, render };
}

/**
 * Builds an adorable stylized chibi character (either the Boss player or one of the 4 AI agents)
 */
export function createCuteCharacter(config) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinMat = createRoundedMaterial(config.skinColor ?? 0xffe2c6, 0.65);
  const outfitMat = createRoundedMaterial(config.outfitColor ?? 0x2d4a6d, 0.55);
  const hatMat = createRoundedMaterial(config.hatColor ?? 0xffcf56, 0.6);
  const darkMat = createRoundedMaterial(0x231d1a, 0.35);
  const blushMat = createRoundedMaterial(0xff94a1, 0.7);
  const whiteMat = createRoundedMaterial(0xffffff, 0.3);

  // Cute chunky bean torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.32, 8, 16), outfitMat);
  torso.position.y = 0.68;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Little shoes / feet
  const footGeo = new THREE.SphereGeometry(0.13, 12, 10);
  footGeo.scale(1, 0.68, 1.35);
  const shoeMat = createRoundedMaterial(config.isBoss ? 0x3b2a22 : 0x453b36, 0.5);
  const leftFoot = new THREE.Mesh(footGeo, shoeMat);
  leftFoot.position.set(-0.15, 0.12, 0.04);
  leftFoot.castShadow = true;
  const rightFoot = new THREE.Mesh(footGeo, shoeMat);
  rightFoot.position.set(0.15, 0.12, 0.04);
  rightFoot.castShadow = true;
  bodyPivot.add(leftFoot, rightFoot);

  // Stubby cute arms
  const armGeo = new THREE.CapsuleGeometry(0.095, 0.24, 6, 10);
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.36, 0.84, 0);
  const leftArm = new THREE.Mesh(armGeo, outfitMat);
  leftArm.position.y = -0.14;
  leftArm.castShadow = true;
  const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), skinMat);
  leftHand.position.y = -0.29;
  leftArmPivot.add(leftArm, leftHand);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.36, 0.84, 0);
  const rightArm = new THREE.Mesh(armGeo, outfitMat);
  rightArm.position.y = -0.14;
  rightArm.castShadow = true;
  const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), skinMat);
  rightHand.position.y = -0.29;
  rightArmPivot.add(rightArm, rightHand);

  bodyPivot.add(leftArmPivot, rightArmPivot);

  // Big squishy round chibi head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.32, 0);
  bodyPivot.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.41, 20, 18), skinMat);
  head.scale.set(1.06, 0.96, 1.0);
  head.castShadow = true;
  head.receiveShadow = true;
  headGroup.add(head);

  // Expressive eyes + sparkle
  const eyeGeo = new THREE.SphereGeometry(0.056, 12, 10);
  const sparkleGeo = new THREE.SphereGeometry(0.018, 8, 8);

  const leftEye = new THREE.Group();
  leftEye.position.set(-0.145, 0.02, 0.37);
  const leftEyeBall = new THREE.Mesh(eyeGeo, darkMat);
  const leftSparkle = new THREE.Mesh(sparkleGeo, whiteMat);
  leftSparkle.position.set(0.018, 0.02, 0.045);
  leftEye.add(leftEyeBall, leftSparkle);

  const rightEye = new THREE.Group();
  rightEye.position.set(0.145, 0.02, 0.37);
  const rightEyeBall = new THREE.Mesh(eyeGeo, darkMat);
  const rightSparkle = new THREE.Mesh(sparkleGeo, whiteMat);
  rightSparkle.position.set(0.018, 0.02, 0.045);
  rightEye.add(rightEyeBall, rightSparkle);
  headGroup.add(leftEye, rightEye);

  // Rosy blush cheeks
  const cheekGeo = new THREE.SphereGeometry(0.06, 10, 8);
  cheekGeo.scale(1.2, 0.7, 0.45);
  const leftCheek = new THREE.Mesh(cheekGeo, blushMat);
  leftCheek.position.set(-0.24, -0.06, 0.33);
  const rightCheek = new THREE.Mesh(cheekGeo, blushMat);
  rightCheek.position.set(0.24, -0.06, 0.33);
  headGroup.add(leftCheek, rightCheek);

  // Cute animated mouth
  const mouth = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 10, 10),
    createRoundedMaterial(0xc95a5a, 0.5)
  );
  mouth.scale.set(1.2, 0.55, 0.5);
  mouth.position.set(0, -0.1, 0.38);
  headGroup.add(mouth);

  // Character-specific cute & funny accessories!
  let bobaCup = null;
  let zzzSprite = null;

  if (config.isBoss) {
    // Boss fluffy curly fringe hairstyle + golden tie + tiny golden boss crown pin!
    const hairMat = createRoundedMaterial(0x3e281d, 0.74);
    const hairHighlightMat = createRoundedMaterial(0x523628, 0.7);
    const hairGroup = new THREE.Group();

    // Base cap covering top and back of head
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.425, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairCap.position.set(0, 0.03, -0.02);
    hairCap.castShadow = true;
    hairGroup.add(hairCap);

    // Fluffy curly fringe draping across the forehead + voluminous curly crown & sides
    const curlPuffs = [
      // Front curly fringe (signature fluffy bangs hanging just above the eyes!)
      [-0.24, 0.19, 0.33, 0.115, 0],
      [-0.13, 0.17, 0.38, 0.125, 1],
      [0.0, 0.16, 0.40, 0.13, 0],
      [0.13, 0.175, 0.38, 0.12, 1],
      [0.24, 0.195, 0.33, 0.11, 0],
      // Upper fringe layer for extra bouncy volume
      [-0.19, 0.29, 0.33, 0.13, 1],
      [-0.06, 0.30, 0.37, 0.135, 0],
      [0.08, 0.30, 0.36, 0.135, 1],
      [0.21, 0.29, 0.31, 0.125, 0],
      // Curly crown puffs on top
      [-0.18, 0.41, 0.16, 0.14, 0],
      [0.0, 0.44, 0.19, 0.15, 1],
      [0.18, 0.41, 0.15, 0.14, 0],
      [-0.16, 0.42, -0.06, 0.145, 1],
      [0.04, 0.45, -0.04, 0.155, 0],
      [0.20, 0.40, -0.08, 0.135, 1],
      [0.0, 0.38, -0.24, 0.14, 0],
      // Soft side curls framing temples & back
      [-0.36, 0.21, 0.16, 0.115, 1],
      [0.36, 0.21, 0.16, 0.115, 0],
      [-0.38, 0.18, -0.06, 0.12, 0],
      [0.38, 0.18, -0.06, 0.12, 1],
      [-0.28, 0.22, -0.27, 0.125, 0],
      [0.28, 0.22, -0.27, 0.125, 1],
      [0.0, 0.20, -0.36, 0.13, 0],
    ];

    const curlGeo = new THREE.SphereGeometry(1, 10, 10);
    curlPuffs.forEach(([cx, cy, cz, r, tone]) => {
      const puff = new THREE.Mesh(curlGeo, tone ? hairHighlightMat : hairMat);
      puff.position.set(cx, cy, cz);
      puff.scale.set(r * 1.06, r * 0.95, r * 1.02);
      puff.castShadow = true;
      hairGroup.add(puff);
    });
    headGroup.add(hairGroup);

    // Cute tiny golden crown perched on top of the curly fringe
    const crownMat = createRoundedMaterial(0xffc940, 0.3, 0.4);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.095, 6), crownMat);
    crown.position.set(-0.22, 0.51, 0.02);
    crown.rotation.z = 0.34;
    headGroup.add(crown);

    // Tie
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.06), crownMat);
    tie.position.set(0, 0.74, 0.31);
    bodyPivot.add(tie);
  } else if (config.species === 'beanie-coder') {
    // Byte: Cute round bear ears + yellow beanie with pom-pom + nerd glasses
    const earGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const lEar = new THREE.Mesh(earGeo, createRoundedMaterial(0x8c5a3c, 0.7));
    lEar.position.set(-0.34, 0.26, 0);
    const rEar = new THREE.Mesh(earGeo, createRoundedMaterial(0x8c5a3c, 0.7));
    rEar.position.set(0.34, 0.26, 0);
    headGroup.add(lEar, rEar);

    const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.425, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), hatMat);
    beanie.position.y = 0.07;
    beanie.castShadow = true;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), whiteMat);
    pom.position.y = 0.52;
    headGroup.add(beanie, pom);

    // Round glasses frames
    const rimMat = createRoundedMaterial(0x2a2624, 0.3, 0.3);
    const rimGeo = new THREE.TorusGeometry(0.095, 0.018, 8, 18);
    const lRim = new THREE.Mesh(rimGeo, rimMat);
    lRim.position.set(-0.145, 0.02, 0.4);
    const rRim = new THREE.Mesh(rimGeo, rimMat);
    rRim.position.set(0.145, 0.02, 0.4);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.02), rimMat);
    bridge.position.set(0, 0.03, 0.4);
    headGroup.add(lRim, rRim, bridge);
  } else if (config.species === 'cat-designer') {
    // Mochi: Cute pink-lined cat ears + cream tilted beret
    const earGeo = new THREE.ConeGeometry(0.12, 0.24, 6);
    const catMat = createRoundedMaterial(0xfff4e6, 0.65);
    const lEar = new THREE.Mesh(earGeo, catMat);
    lEar.position.set(-0.26, 0.37, 0.02);
    lEar.rotation.z = 0.35;
    const rEar = new THREE.Mesh(earGeo, catMat);
    rEar.position.set(0.26, 0.37, 0.02);
    rEar.rotation.z = -0.35;
    headGroup.add(lEar, rEar);

    const beret = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), hatMat);
    beret.scale.set(1.15, 0.38, 1.08);
    beret.position.set(0.08, 0.4, -0.02);
    beret.rotation.z = -0.22;
    beret.castShadow = true;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6), hatMat);
    stem.position.set(0.14, 0.54, -0.02);
    headGroup.add(beret, stem);
  } else if (config.species === 'owl-detective') {
    // Professor Pip: Cute brown hair tufts + gold spectacles + burgundy bowtie
    const tuftMat = createRoundedMaterial(0x6d4c3d, 0.7);
    const lTuft = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 6), tuftMat);
    lTuft.position.set(-0.22, 0.38, 0.1);
    lTuft.rotation.z = 0.4;
    const rTuft = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 6), tuftMat);
    rTuft.position.set(0.22, 0.38, 0.1);
    rTuft.rotation.z = -0.4;
    headGroup.add(lTuft, rTuft);

    const goldMat = createRoundedMaterial(0xd4a024, 0.25, 0.6);
    const rimGeo = new THREE.TorusGeometry(0.1, 0.016, 8, 18);
    const lRim = new THREE.Mesh(rimGeo, goldMat);
    lRim.position.set(-0.145, 0.02, 0.4);
    const rRim = new THREE.Mesh(rimGeo, goldMat);
    rRim.position.set(0.145, 0.02, 0.4);
    headGroup.add(lRim, rRim);

    const bowMat = createRoundedMaterial(0xa4243b, 0.5);
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.06), bowMat);
    bow.position.set(0, 0.88, 0.31);
    bodyPivot.add(bow);
  } else if (config.species === 'slacker-duck') {
    // Barnaby: Cute duck bill, cool indoor sunglasses, chunky headphones, Hawaiian collar & giant Boba Cup!
    const billMat = createRoundedMaterial(0xff9f38, 0.45);
    const bill = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), billMat);
    bill.scale.set(1.3, 0.55, 1.15);
    bill.position.set(0, -0.07, 0.42);
    headGroup.add(bill);
    mouth.visible = false;

    // Cool dark indoor sunglasses
    const shadesMat = createRoundedMaterial(0x16161a, 0.15, 0.5);
    const lLens = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.05), shadesMat);
    lLens.position.set(-0.145, 0.04, 0.41);
    const rLens = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.05), shadesMat);
    rLens.position.set(0.145, 0.04, 0.41);
    const shadesBridge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.04), shadesMat);
    shadesBridge.position.set(0, 0.06, 0.41);
    headGroup.add(lLens, rLens, shadesBridge);

    // Chunky orange over-ear headphones
    const hpMat = createRoundedMaterial(0xff6b35, 0.4);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.042, 8, 22, Math.PI), hpMat);
    band.position.y = 0.04;
    const lCup = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 14), hpMat);
    lCup.rotation.z = Math.PI / 2;
    lCup.position.set(-0.44, 0.02, 0);
    const rCup = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 14), hpMat);
    rCup.rotation.z = Math.PI / 2;
    rCup.position.set(0.44, 0.02, 0);
    headGroup.add(band, lCup, rCup);

    // Hawaiian shirt bright floral stripes
    const stripeMat = createRoundedMaterial(0xff7e47, 0.6);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16), stripeMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.9, 0.03);
    bodyPivot.add(collar);

    // Boba tea cup held in right hand!
    bobaCup = new THREE.Group();
    const cupMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.065, 0.22, 12),
      createRoundedMaterial(0xf3d5b5, 0.35)
    );
    const lidMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.092, 0.092, 0.025, 12),
      createRoundedMaterial(0xff7e47, 0.4)
    );
    lidMesh.position.y = 0.12;
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.16, 8),
      createRoundedMaterial(0x2b211e, 0.4)
    );
    straw.position.set(0.02, 0.19, 0);
    straw.rotation.z = -0.15;
    bobaCup.add(cupMesh, lidMesh, straw);
    bobaCup.position.set(0.02, -0.28, 0.12);
    rightArmPivot.add(bobaCup);

    // Floating Zzz sprite for Barnaby's micro-naps (offset to side so it never collides with badge)
    const zzz = createBubbleSprite('', '#FF7E47', 220, 120);
    zzz.updateSpeech('Zzz...', '#FFF4E6', '#FF7E47');
    zzz.sprite.position.set(0.76, 1.58, 0.12);
    zzz.sprite.scale.set(0.88, 0.48, 1);
    zzz.sprite.visible = false;
    root.add(zzz.sprite);
    zzzSprite = zzz.sprite;
  }

  // Nameplate + Speech bubble sprites for AI agents
  let badge = null;
  let speech = null;
  if (!config.isBoss) {
    badge = createBubbleSprite('', config.color || '#2EB89B', 520, 184);
    badge.updateBadge(config.name, config.isPM ? 'Project Manager • Ready' : 'Ready to chat or work', config.color);
    badge.sprite.position.set(0, 2.15, 0);
    badge.sprite.scale.set(1.88, 0.66, 1);
    root.add(badge.sprite);

    speech = createBubbleSprite('', config.color || '#2EB89B', 600, 160);
    speech.sprite.position.set(0, 2.78, 0);
    speech.sprite.scale.set(2.38, 0.64, 1);
    speech.sprite.visible = false;
    root.add(speech.sprite);
  }

  let blinkTimer = 2 + Math.random() * 3;
  let talkingUntil = 0;

  return {
    root,
    bodyPivot,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftFoot,
    rightFoot,
    leftEye,
    rightEye,
    mouth,
    bobaCup,
    zzzSprite,
    badge,
    speech,
    state: 'idle',
    setSpeaking(isSpeaking) {
      talkingUntil = isSpeaking ? performance.now() + 9000 : 0;
    },
    animate(t, dt, { walking = false, sitting = false, talking = false, state = null, facingTarget = null } = {}) {
      const activeState = state || this.state;
      const isTalking = talking || performance.now() < talkingUntil;

      // Blinking eyes
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        leftEye.scale.y = 0.14;
        rightEye.scale.y = 0.14;
        if (blinkTimer < -0.11) {
          leftEye.scale.y = 1;
          rightEye.scale.y = 1;
          blinkTimer = 2.4 + Math.random() * 3.2;
        }
      }

      // Talking mouth bounce
      if (isTalking) {
        mouth.scale.y = 0.55 + Math.abs(Math.sin(t * 16)) * 1.1;
        headGroup.rotation.z = Math.sin(t * 7) * 0.08;
      } else {
        mouth.scale.y = 0.55;
        headGroup.rotation.z *= 0.88;
      }

      // Boss walking / sitting
      if (config.isBoss) {
        if (sitting) {
          bodyPivot.position.y = -0.18;
          leftFoot.position.set(-0.16, 0.25, 0.3);
          rightFoot.position.set(0.16, 0.25, 0.3);
          leftArmPivot.rotation.x = -0.95;
          rightArmPivot.rotation.x = -0.95;
          headGroup.rotation.x = 0.08 + Math.sin(t * 2) * 0.03;
          return;
        }

        leftFoot.position.set(-0.15, 0.12, 0.04);
        rightFoot.position.set(0.15, 0.12, 0.04);
        if (walking) {
          const stride = Math.sin(t * 13);
          bodyPivot.position.y = Math.abs(stride) * 0.12;
          leftFoot.position.z = stride * 0.2;
          rightFoot.position.z = -stride * 0.2;
          leftArmPivot.rotation.x = -stride * 0.65;
          rightArmPivot.rotation.x = stride * 0.65;
          bodyPivot.rotation.z = stride * 0.05;
        } else {
          bodyPivot.position.y = Math.sin(t * 2.6) * 0.025;
          leftArmPivot.rotation.x *= 0.85;
          rightArmPivot.rotation.x *= 0.85;
          bodyPivot.rotation.z *= 0.85;
        }
        return;
      }

      // Barnaby (Project Manager) — charismatic duck PM who sips boba while orchestrating the squad!
      if (config.isPM) {
        bodyPivot.position.y = -0.15;
        leftFoot.position.set(-0.17, 0.28, 0.32);
        rightFoot.position.set(0.17, 0.28, 0.32);
        if (zzzSprite) zzzSprite.visible = false;

        if (activeState === 'celebrating') {
          bodyPivot.position.y = -0.06 + Math.abs(Math.sin(t * 11)) * 0.26;
          leftArmPivot.rotation.x = -2.3 + Math.sin(t * 13) * 0.3;
          rightArmPivot.rotation.x = -2.1 - Math.sin(t * 13) * 0.25;
          headGroup.rotation.x = -0.1;
        } else if (isTalking || facingTarget) {
          bodyPivot.rotation.x = -0.06;
          leftArmPivot.rotation.x = -0.7 + Math.sin(t * 7) * 0.22;
          leftArmPivot.rotation.z = 0.25;
          rightArmPivot.rotation.x = -0.9 + Math.cos(t * 5) * 0.14;
          rightArmPivot.rotation.z = -0.15;
          headGroup.rotation.x = -0.06;
          headGroup.rotation.y = Math.sin(t * 2.5) * 0.08;
        } else if (activeState === 'working' || activeState === 'coordinating') {
          // Actively managing sprint board & directing team!
          bodyPivot.rotation.x = 0.08;
          leftArmPivot.rotation.x = -1.1 + Math.sin(t * 16) * 0.2;
          leftArmPivot.rotation.z = 0.1;
          rightArmPivot.rotation.x = -0.95 + Math.cos(t * 10) * 0.16;
          rightArmPivot.rotation.z = -0.1;
          headGroup.rotation.x = 0.05;
          headGroup.rotation.y = Math.sin(t * 2.6) * 0.26;
        } else {
          // Relaxed PM checking roadmap & occasional celebratory boba sip
          bodyPivot.rotation.x = -0.04;
          const sipPhase = t % 9;
          leftArmPivot.rotation.x = -0.78 + Math.sin(t * 2) * 0.06;
          leftArmPivot.rotation.z = 0.08;
          rightArmPivot.rotation.x = sipPhase > 6.5 ? -1.35 - Math.sin((sipPhase - 6.5) * 1.6) * 0.35 : -0.82;
          rightArmPivot.rotation.z = -0.1;
          headGroup.rotation.x = Math.sin(t * 1.5) * 0.05;
          headGroup.rotation.y = Math.sin(t * 1.1) * 0.22;
        }
        return;
      }

      // Productive AI Agents (Byte, Mochi, Pip)
      bodyPivot.position.y = -0.16;
      leftFoot.position.set(-0.15, 0.22, 0.26);
      rightFoot.position.set(0.15, 0.22, 0.26);

      if (activeState === 'celebrating') {
        bodyPivot.position.y = -0.08 + Math.abs(Math.sin(t * 11)) * 0.28;
        leftArmPivot.rotation.x = -2.4 + Math.sin(t * 14) * 0.3;
        rightArmPivot.rotation.x = -2.4 - Math.sin(t * 14) * 0.3;
        headGroup.rotation.x = -0.1;
      } else if (activeState === 'working') {
        // Furious cute typing!
        bodyPivot.rotation.x = 0.12;
        leftArmPivot.rotation.x = -1.1 + Math.sin(t * 24) * 0.22;
        rightArmPivot.rotation.x = -1.1 + Math.cos(t * 26) * 0.22;
        headGroup.rotation.x = 0.1 + Math.sin(t * 4.5) * 0.06;
        headGroup.rotation.y = Math.sin(t * 2.2) * 0.12;
      } else if (activeState === 'listening' || isTalking) {
        bodyPivot.rotation.x = -0.04;
        leftArmPivot.rotation.x = -0.55 + Math.sin(t * 6) * 0.18;
        rightArmPivot.rotation.x = -0.55 - Math.sin(t * 6) * 0.18;
        headGroup.rotation.x = -0.08;
        headGroup.rotation.y = 0;
      } else {
        // Relaxed idle breathing
        bodyPivot.rotation.x = 0.04;
        leftArmPivot.rotation.x = -0.82 + Math.sin(t * 2) * 0.04;
        rightArmPivot.rotation.x = -0.82 + Math.cos(t * 2) * 0.04;
        headGroup.rotation.x = Math.sin(t * 1.6) * 0.05;
        headGroup.rotation.y = Math.sin(t * 0.9) * 0.16;
      }
    },
  };
}
