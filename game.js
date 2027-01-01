import * as THREE from 'three';
import { createRunnerMode, loadRunnerBestScore, saveRunnerBestScore } from './runner.js';
import { createFireworksMode } from './fireworks.js?v=4';

const CONFIG = {
    arena: { width: 60, depth: 42, margin: 1.4 },
    initialTime: 90,
    goalBones: 15,
    lives: 3,
    activeBones: 5,
    boneRespawnDelay: 0.9,
    leo: {
        speed: 7.5,
        runSpeed: 12,
        staminaMax: 100,
        regenRate: 24,
        consumeRate: 34,
        radius: 0.85,
        invulnDuration: 2.0
    },
    robots: {
        initialSpeed: 3.4,
        maxSpeed: 5.8,
        spawnAfterBones: 8,
        radius: 0.78
    },
    goldBone: {
        spawnInterval: 20,
        duration: 8,
        points: 5,
        extraTime: 5
    },
    combo: {
        timeout: 4,
        maxMultiplier: 4
    },
    storageKey: 'leo_bolachas_best_score'
};

// --- DOM Elements ---
const canvas = document.getElementById('game-canvas');
const hud = document.getElementById('hud');
const scoreInfo = document.getElementById('score-info');
const bonesInfo = document.getElementById('bones-info');
const timerInfo = document.getElementById('timer-info');
const livesDisplay = document.getElementById('lives-display');
const comboDisplay = document.getElementById('combo-display');
const staminaFill = document.getElementById('stamina-fill');
const staminaWrapper = document.querySelector('.stamina-wrapper');
const toastEl = document.getElementById('toast-message');
const mobileControls = document.getElementById('mobile-controls');

const overlayMenu = document.getElementById('overlay-menu');
const overlayPaused = document.getElementById('overlay-paused');
const overlayResult = document.getElementById('overlay-result');
const overlayNewYear = document.getElementById('overlay-newyear');
const newyearStats = document.getElementById('newyear-stats');
const resultTitle = document.getElementById('result-title');
const resultSubtitle = document.getElementById('result-subtitle');
const resultScore = document.getElementById('result-score');
const resultBones = document.getElementById('result-bones');
const resultTime = document.getElementById('result-time');
const bestScoreEl = document.getElementById('best-score');
const menuBestScoreEl = document.getElementById('menu-best-score');
const menuSubtitleEl = document.getElementById('menu-subtitle');
const menuControlsListEl = document.getElementById('menu-controls-list');
const modeGardenBtn = document.getElementById('mode-garden');
const modeRunnerBtn = document.getElementById('mode-runner');
const modeFireworksBtn = document.getElementById('mode-fireworks');

const btnStart = document.getElementById('btn-start');
const btnResume = document.getElementById('btn-resume');
const btnRestart = document.getElementById('btn-restart');
const btnRetry = document.getElementById('btn-retry');
const btnMenuPause = document.getElementById('btn-menu-pause');
const btnMenuResult = document.getElementById('btn-menu-result');
const btnNewYearReplay = document.getElementById('btn-newyear-replay');
const btnNewYearMenu = document.getElementById('btn-newyear-menu');
const btnMute = document.getElementById('btn-mute');
const btnPause = document.getElementById('btn-pause');
const joystickEl = document.getElementById('joystick');
const joystickKnob = document.getElementById('joystick-knob');
const runBtn = document.getElementById('run-btn');

// --- Game State ---
let gameState = 'menu'; // 'menu' | 'playing' | 'paused' | 'victory' | 'defeat' | 'celebrating'
let selectedMode = 'garden'; // 'garden' | 'runner' | 'fireworks'
let runnerMode = null;
let fireworksMode = null;
const gardenGroup = new THREE.Group();
let score = 0;
let bonesCollected = 0;
let timeLeft = CONFIG.initialTime;
let lives = CONFIG.lives;
let stamina = CONFIG.leo.staminaMax;
let combo = 1;
let comboTimer = 0;
let isMuted = false;

let goldSpawnTimer = CONFIG.goldBone.spawnInterval;
let secondRobotSpawned = false;
let invulnTimer = 0;
let hitFlashTimer = 0;
let walkAnimTime = 0;
let menuOrbitAngle = 0.45;
let toastTimer = 0;
let smokeTimer = 0;
let pendingBoneSpawns = [];
let particles = [];
let smokePuffs = [];
let grassBlades = null;

const keys = Object.create(null);
const mobileInput = { x: 0, z: 0, running: false, activePointerId: null };

// --- Audio (Web Audio API) ---
let audioCtx = null;

function ensureAudio() {
    if (isMuted) return null;
    if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
    }
    return audioCtx;
}

function playTone(freq, duration, type = 'sine', volume = 0.14, slideTo = null) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
}

function playPickupSound(isGold, currentCombo) {
    if (isGold) {
        playTone(587.33, 0.12, 'triangle', 0.16);
        setTimeout(() => playTone(783.99, 0.14, 'triangle', 0.16), 90);
        setTimeout(() => playTone(1046.5, 0.28, 'triangle', 0.18), 180);
    } else {
        const base = 440 + (currentCombo - 1) * 70;
        playTone(base, 0.12, 'sine', 0.14, base * 1.25);
    }
}

function playHitSound() {
    playTone(170, 0.28, 'sawtooth', 0.18, 65);
}

function playVictorySound() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
        setTimeout(() => playTone(n, 0.22, 'triangle', 0.16), i * 110);
    });
}

function playDefeatSound() {
    const notes = [330, 277, 220];
    notes.forEach((n, i) => {
        setTimeout(() => playTone(n, 0.26, 'sawtooth', 0.12), i * 160);
    });
}

// --- Best Score ---
function loadBestScore() {
    try {
        return Number(localStorage.getItem(CONFIG.storageKey)) || 0;
    } catch {
        return 0;
    }
}

function saveBestScore(value) {
    try {
        localStorage.setItem(CONFIG.storageKey, String(value));
    } catch {
        // Ignore storage errors
    }
}

function updateMenuBestScore() {
    const best = loadBestScore();
    menuBestScoreEl.textContent = best > 0 ? `Melhor pontuação: ${best}` : '';
}

// --- Procedural Canvas Textures ---
function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

function seededNoise(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

function configureTexture(canvasEl, repeatX = 1, repeatY = 1, isSRGB = true) {
    const tex = new THREE.CanvasTexture(canvasEl);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function createGrassTextures() {
    const rand = seededNoise(101);
    const colCanvas = makeCanvas(512, 512);
    const ctx = colCanvas.getContext('2d');
    const bumpCanvas = makeCanvas(512, 512);
    const bctx = bumpCanvas.getContext('2d');

    ctx.fillStyle = '#3d6e2e';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#707070';
    bctx.fillRect(0, 0, 512, 512);

    // Organic soil / sunlit moss blotches
    for (let i = 0; i < 90; i++) {
        const x = rand() * 512;
        const y = rand() * 512;
        const r = 18 + rand() * 48;
        const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
        const hue = 84 + rand() * 24;
        const light = 22 + rand() * 14;
        grad.addColorStop(0, `hsla(${hue}, 38%, ${light}%, 0.45)`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }

    // Fine grass blades
    for (let i = 0; i < 4200; i++) {
        const x = rand() * 512;
        const y = rand() * 512;
        const len = 4 + rand() * 9;
        const tilt = (rand() - 0.5) * 4;
        const shade = Math.floor(rand() * 45);
        ctx.strokeStyle = `rgb(${48 + shade}, ${92 + shade}, ${32 + Math.floor(shade * 0.5)})`;
        ctx.lineWidth = 1 + rand() * 1.1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + tilt, y - len);
        ctx.stroke();

        const bval = 90 + Math.floor(rand() * 110);
        bctx.strokeStyle = `rgb(${bval},${bval},${bval})`;
        bctx.lineWidth = 1;
        bctx.beginPath();
        bctx.moveTo(x, y);
        bctx.lineTo(x + tilt, y - len);
        bctx.stroke();
    }

    return {
        map: configureTexture(colCanvas, 12, 9, true),
        bumpMap: configureTexture(bumpCanvas, 12, 9, false)
    };
}

function createWoodTexture(baseHex = '#7c4f2a', darkHex = '#4e2f16', repeatX = 1, repeatY = 1) {
    const rand = seededNoise(202);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 2) {
        const alpha = 0.08 + rand() * 0.22;
        ctx.strokeStyle = rand() > 0.4 ? darkHex : '#a47044';
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1 + rand() * 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        const wave = Math.sin(y * 0.08) * 3;
        ctx.bezierCurveTo(85, y + wave, 170, y - wave, 256, y);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return configureTexture(c, repeatX, repeatY, true);
}

function createBarkTextures() {
    const rand = seededNoise(303);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const b = makeCanvas(256, 256);
    const bctx = b.getContext('2d');

    ctx.fillStyle = '#4e3726';
    ctx.fillRect(0, 0, 256, 256);
    bctx.fillStyle = '#606060';
    bctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 160; i++) {
        const x = rand() * 256;
        const w = 2 + rand() * 6;
        const shade = Math.floor(rand() * 36);
        ctx.fillStyle = `rgb(${55 + shade}, ${38 + Math.floor(shade * 0.7)}, ${26 + Math.floor(shade * 0.5)})`;
        ctx.fillRect(x, 0, w, 256);

        const bv = 50 + Math.floor(rand() * 140);
        bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bctx.fillRect(x, 0, w * 0.7, 256);
    }

    return {
        map: configureTexture(c, 2, 2, true),
        bumpMap: configureTexture(b, 2, 2, false)
    };
}

function createStuccoTexture() {
    const rand = seededNoise(404);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e8dcc8';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 2400; i++) {
        const x = rand() * 256;
        const y = rand() * 256;
        const r = 1 + rand() * 3;
        const shade = Math.floor((rand() - 0.5) * 26);
        ctx.fillStyle = `rgba(${225 + shade}, ${212 + shade}, ${190 + shade}, 0.45)`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    return configureTexture(c, 2, 1.5, true);
}

function createRoofTileTexture() {
    const rand = seededNoise(505);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8b3520';
    ctx.fillRect(0, 0, 256, 256);

    const rows = 8;
    const cols = 10;
    const tw = 256 / cols;
    const th = 256 / rows;

    for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
            const x = col * tw + (r % 2 ? tw * 0.2 : 0);
            const y = r * th;
            const shade = Math.floor((rand() - 0.5) * 32);
            const grad = ctx.createLinearGradient(x, y, x + tw, y);
            grad.addColorStop(0, `rgb(${120 + shade}, ${46 + Math.floor(shade * 0.4)}, ${28})`);
            grad.addColorStop(0.5, `rgb(${176 + shade}, ${74 + Math.floor(shade * 0.4)}, ${44})`);
            grad.addColorStop(1, `rgb(${108 + shade}, ${40 + Math.floor(shade * 0.3)}, ${24})`);
            ctx.fillStyle = grad;
            ctx.fillRect(x, y, tw - 1, th - 2);
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.fillRect(x, y + th - 3, tw, 3);
        }
    }
    return configureTexture(c, 2.5, 2.5, true);
}

function createStoneTexture() {
    const rand = seededNoise(606);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#a69e90';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1200; i++) {
        const x = rand() * 256;
        const y = rand() * 256;
        const s = 1 + rand() * 4;
        const shade = Math.floor((rand() - 0.5) * 55);
        ctx.fillStyle = `rgb(${158 + shade}, ${150 + shade}, ${138 + shade})`;
        ctx.fillRect(x, y, s, s);
    }
    return configureTexture(c, 1, 1, true);
}

function createFoliageTexture(baseR, baseG, baseB) {
    const rand = seededNoise(707 + baseR);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = `rgb(${baseR - 18}, ${baseG - 18}, ${baseB - 12})`;
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 700; i++) {
        const x = rand() * 256;
        const y = rand() * 256;
        const rx = 5 + rand() * 9;
        const ry = 3 + rand() * 6;
        const shade = Math.floor((rand() - 0.35) * 48);
        ctx.fillStyle = `rgb(${Math.max(10, baseR + shade)}, ${Math.max(20, baseG + shade)}, ${Math.max(10, baseB + Math.floor(shade * 0.6))})`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rand() * Math.PI);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
    return configureTexture(c, 1.5, 1.5, true);
}

// Leo's custom procedural fur textures (cream-white base, dark charcoal-brown mask, tan cheeks, flank patch)
function createLeoFurTexture() {
    const rand = seededNoise(808);
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    const b = makeCanvas(512, 512);
    const bctx = b.getContext('2d');

    // Warm cream-white fur base
    ctx.fillStyle = '#efe9dc';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    // Subtle soft fur shading strokes
    for (let i = 0; i < 6500; i++) {
        const x = rand() * 512;
        const y = rand() * 512;
        const len = 6 + rand() * 14;
        const shade = Math.floor((rand() - 0.5) * 24);
        ctx.strokeStyle = `rgba(${232 + shade}, ${224 + shade}, ${208 + shade}, 0.45)`;
        ctx.lineWidth = 1.2 + rand() * 1.1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 3, y + len);
        ctx.stroke();

        const bv = 95 + Math.floor(rand() * 85);
        bctx.strokeStyle = `rgb(${bv},${bv},${bv})`;
        bctx.lineWidth = 1;
        bctx.beginPath();
        bctx.moveTo(x, y);
        bctx.lineTo(x + (rand() - 0.5) * 2, y + len * 0.8);
        bctx.stroke();
    }

    return {
        map: configureTexture(c, 1, 1, true),
        bumpMap: configureTexture(b, 1, 1, false)
    };
}

function createLeoPatchTexture() {
    const rand = seededNoise(909);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');

    // Warm grey-brown / fawn mottled fur matching Leo's photos
    ctx.fillStyle = '#5c4d40';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 3800; i++) {
        const x = rand() * 256;
        const y = rand() * 256;
        const len = 6 + rand() * 12;
        const pick = rand();
        if (pick < 0.35) ctx.strokeStyle = 'rgba(42, 36, 32, 0.55)';
        else if (pick < 0.72) ctx.strokeStyle = 'rgba(132, 108, 86, 0.5)';
        else ctx.strokeStyle = 'rgba(182, 158, 128, 0.35)';
        ctx.lineWidth = 1 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 4, y + len);
        ctx.stroke();
    }
    return configureTexture(c, 1, 1, true);
}

// --- Three.js Scene & Realistic Golden-Hour Atmosphere ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd99262);
scene.fog = new THREE.FogExp2(0xd89c72, 0.0135);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 260);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

// Procedural Sunset Sky Dome
function createSkyDome() {
    const skyGeo = new THREE.SphereGeometry(160, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
            uTopColor: { value: new THREE.Color(0x284777) },
            uMidColor: { value: new THREE.Color(0xbd6e5e) },
            uHorizonColor: { value: new THREE.Color(0xf6b779) },
            uSunDir: { value: new THREE.Vector3(0.58, 0.24, -0.78).normalize() }
        },
        vertexShader: `
            varying vec3 vWorldPos;
            void main() {
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorldPos = wp.xyz;
                gl_Position = projectionMatrix * viewMatrix * wp;
            }
        `,
        fragmentShader: `
            uniform vec3 uTopColor;
            uniform vec3 uMidColor;
            uniform vec3 uHorizonColor;
            uniform vec3 uSunDir;
            varying vec3 vWorldPos;
            void main() {
                vec3 dir = normalize(vWorldPos);
                float h = clamp(dir.y, 0.0, 1.0);
                vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
                col = mix(col, uTopColor, smoothstep(0.28, 0.85, h));
                float sunDot = max(dot(dir, uSunDir), 0.0);
                col += vec3(1.0, 0.86, 0.62) * pow(sunDot, 24.0) * 0.65;
                col += vec3(1.0, 0.96, 0.86) * pow(sunDot, 320.0) * 1.4;
                gl_FragColor = vec4(col, 1.0);
            }
        `
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    scene.add(sky);
    return sky;
}

const skyDome = createSkyDome();

// Generate realistic reflections from sky dome via PMREM
const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
envScene.add(skyDome.clone());
const envRT = pmremGenerator.fromScene(envScene, 0.04);
scene.environment = envRT.texture;
pmremGenerator.dispose();

// Three-point golden-hour lighting
const hemiLight = new THREE.HemisphereLight(0xffdcb8, 0x365229, 0.85);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffcf91, 2.2);
sunLight.position.set(28, 22, -26);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 2048;
sunLight.shadow.mapSize.height = 2048;
sunLight.shadow.camera.near = 4;
sunLight.shadow.camera.far = 110;
sunLight.shadow.camera.left = -38;
sunLight.shadow.camera.right = 38;
sunLight.shadow.camera.top = 34;
sunLight.shadow.camera.bottom = -34;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.025;
scene.add(sunLight);

const rimLight = new THREE.DirectionalLight(0x88a8dc, 0.55);
rimLight.position.set(-22, 14, 24);
scene.add(rimLight);

const clock = new THREE.Clock();

// Shared procedural textures
const leoCreamTex = createLeoFurTexture();
const leoPatchTex = createLeoPatchTexture();

// --- Entities ---
scene.add(gardenGroup);

const entities = {
    leo: null,
    robots: [],
    bones: [],
    goldBone: null,
    obstacles: []
};

// Sculpted Leo matching reference photos & LeopoldoPet logo:
// - White/cream fluffy body with brown/grey saddle/flank patch and shoulder band
// - White blaze down forehead into white muzzle & chest
// - Dark charcoal-brown eye mask fading into warm fawn/tan cheeks
// - Tall upright pointed shepherd ears (dark outside, soft pale fur inside)
// - Glossy black nose, expressive dark brown eyes with catchlights, red collar & gold tag
function createLeo() {
    const group = new THREE.Group();

    const creamMat = new THREE.MeshStandardMaterial({
        map: leoCreamTex.map,
        bumpMap: leoCreamTex.bumpMap,
        bumpScale: 0.035,
        roughness: 0.88,
        metalness: 0.0
    });
    const patchMat = new THREE.MeshStandardMaterial({
        map: leoPatchTex.map,
        bumpMap: leoCreamTex.bumpMap,
        bumpScale: 0.04,
        roughness: 0.9,
        metalness: 0.0
    });
    const darkMaskMat = new THREE.MeshStandardMaterial({
        color: 0x332c27,
        bumpMap: leoCreamTex.bumpMap,
        bumpScale: 0.03,
        roughness: 0.88
    });
    const innerEarMat = new THREE.MeshStandardMaterial({ color: 0xcbb6a0, roughness: 0.92 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.42, metalness: 0.08 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.25, metalness: 0.85 });
    const noseMat = new THREE.MeshStandardMaterial({ color: 0x171514, roughness: 0.18, metalness: 0.15 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x26170e, roughness: 0.08, metalness: 0.1 });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pawPadMat = new THREE.MeshStandardMaterial({ color: 0x2b2421, roughness: 0.7 });

    const cast = (mesh) => {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
    };

    // Main sculpted torso
    const bodyGroup = new THREE.Group();
    bodyGroup.position.set(0, 0.86, 0);
    group.add(bodyGroup);

    // Ribcage / chest (slightly deeper)
    const chest = cast(new THREE.Mesh(new THREE.SphereGeometry(0.56, 20, 16), creamMat));
    chest.scale.set(0.92, 0.95, 1.25);
    chest.position.set(0, 0.02, 0.35);
    bodyGroup.add(chest);

    // Waist / belly
    const torso = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.85, 12, 20), creamMat));
    torso.rotation.x = Math.PI / 2;
    torso.scale.set(0.95, 1.0, 0.9);
    torso.position.set(0, 0.04, -0.08);
    bodyGroup.add(torso);

    // Hindquarters
    const rump = cast(new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 14), creamMat));
    rump.scale.set(0.92, 0.92, 1.08);
    rump.position.set(0, 0.04, -0.56);
    bodyGroup.add(rump);

    // Signature brown/grey flank saddle patches matching Leo's puppy photo
    const rightPatch = cast(new THREE.Mesh(new THREE.SphereGeometry(0.43, 16, 12), patchMat));
    rightPatch.scale.set(0.45, 0.78, 1.15);
    rightPatch.position.set(0.32, 0.14, -0.18);
    rightPatch.rotation.z = -0.25;
    bodyGroup.add(rightPatch);

    const leftPatch = cast(new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), patchMat));
    leftPatch.scale.set(0.42, 0.72, 1.08);
    leftPatch.position.set(-0.31, 0.15, -0.22);
    leftPatch.rotation.z = 0.25;
    bodyGroup.add(leftPatch);

    const backSaddle = cast(new THREE.Mesh(new THREE.SphereGeometry(0.44, 16, 12), patchMat));
    backSaddle.scale.set(0.95, 0.42, 1.05);
    backSaddle.position.set(0, 0.34, -0.18);
    bodyGroup.add(backSaddle);

    // Distinctive grey-brown shoulder band (visible in photo!)
    const shoulderBand = cast(new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.095, 10, 20, Math.PI * 1.15), patchMat));
    shoulderBand.position.set(0, 0.12, 0.42);
    shoulderBand.rotation.set(0.28, 0, Math.PI * -0.075);
    bodyGroup.add(shoulderBand);

    // Fluffy white chest ruff (matching adult Leo's fluffy neck!)
    const ruff = cast(new THREE.Mesh(new THREE.SphereGeometry(0.47, 18, 14), creamMat));
    ruff.scale.set(0.96, 1.05, 0.78);
    ruff.position.set(0, 0.22, 0.72);
    bodyGroup.add(ruff);

    // Neck
    const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.42, 0.56, 16), creamMat));
    neck.position.set(0, 0.44, 0.68);
    neck.rotation.x = 0.42;
    bodyGroup.add(neck);

    // Red leather collar + buckle + gold ID tag
    const collar = cast(new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.062, 10, 24), collarMat));
    collar.position.set(0, 0.4, 0.72);
    collar.rotation.x = Math.PI / 2 - 0.38;
    bodyGroup.add(collar);

    const tag = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.028, 16), metalMat));
    tag.rotation.x = Math.PI / 2 - 0.2;
    tag.position.set(0, 0.23, 1.05);
    bodyGroup.add(tag);

    // --- Head Group ---
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.72, 0.88);
    bodyGroup.add(headGroup);

    // Cranium base (warm fawn/grey-brown)
    const cranium = cast(new THREE.Mesh(new THREE.SphereGeometry(0.44, 24, 20), patchMat));
    cranium.scale.set(0.98, 0.94, 1.06);
    headGroup.add(cranium);

    // Cheek fluff (cream-white tapering up into cheeks)
    const leftCheek = cast(new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 14), creamMat));
    leftCheek.scale.set(0.85, 0.72, 0.9);
    leftCheek.position.set(0.24, -0.11, 0.14);
    const rightCheek = leftCheek.clone();
    rightCheek.position.x = -0.24;
    headGroup.add(leftCheek, rightCheek);

    // Iconic white blaze straight up the forehead
    const blaze = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.36, 8, 14), creamMat));
    blaze.position.set(0, 0.19, 0.38);
    blaze.rotation.x = -0.45;
    blaze.scale.set(0.85, 1, 0.45);
    headGroup.add(blaze);

    // Dark charcoal-brown eye masks flanking the white blaze (Leo's signature look!)
    const leftMask = cast(new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), darkMaskMat));
    leftMask.scale.set(0.95, 0.78, 0.55);
    leftMask.position.set(0.21, 0.08, 0.34);
    leftMask.rotation.z = -0.22;
    const rightMask = leftMask.clone();
    rightMask.position.x = -0.21;
    rightMask.rotation.z = 0.22;
    headGroup.add(leftMask, rightMask);

    // Smooth sculpted white muzzle / snout
    const muzzle = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.26, 10, 16), creamMat));
    muzzle.rotation.x = Math.PI / 2 - 0.1;
    muzzle.scale.set(1.06, 1.0, 0.88);
    muzzle.position.set(0, -0.11, 0.45);
    headGroup.add(muzzle);

    // Chin / lower jaw
    const chin = cast(new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), darkMaskMat));
    chin.scale.set(1.05, 0.52, 1.25);
    chin.position.set(0, -0.225, 0.44);
    headGroup.add(chin);

    // Glossy black sculpted nose
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), noseMat);
    nose.scale.set(1.22, 0.84, 0.88);
    nose.position.set(0, -0.055, 0.65);
    headGroup.add(nose);

    // Expressive glossy dark brown eyes with specular catchlight
    const eyeGeo = new THREE.SphereGeometry(0.068, 16, 14);
    const glintGeo = new THREE.SphereGeometry(0.02, 8, 8);

    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(0.2, 0.08, 0.415);
    const leftGlint = new THREE.Mesh(glintGeo, glintMat);
    leftGlint.position.set(0.222, 0.105, 0.472);

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(-0.2, 0.08, 0.415);
    const rightGlint = new THREE.Mesh(glintGeo, glintMat);
    rightGlint.position.set(-0.178, 0.105, 0.472);
    headGroup.add(leftEye, leftGlint, rightEye, rightGlint);

    // Tall upright pointed shepherd-style ears (matching adult photo & LeopoldoPet logo!)
    const buildEar = (side) => {
        const earPivot = new THREE.Group();
        earPivot.position.set(side * 0.25, 0.34, -0.02);
        earPivot.rotation.set(0.1, side * 0.18, side * -0.18);

        const outer = cast(new THREE.Mesh(new THREE.ConeGeometry(0.175, 0.56, 12), darkMaskMat));
        outer.scale.set(0.95, 1.0, 0.58);
        outer.position.set(0, 0.24, 0);
        earPivot.add(outer);

        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 10), innerEarMat);
        inner.scale.set(0.95, 1.0, 0.38);
        inner.position.set(0, 0.2, 0.065);
        earPivot.add(inner);

        return earPivot;
    };
    const leftEar = buildEar(1);
    const rightEar = buildEar(-1);
    headGroup.add(leftEar, rightEar);

    // --- Bushy Curved Tail ---
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.22, -0.96);

    const tailBase = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.42, 8, 12), patchMat));
    tailBase.position.set(0, 0.16, -0.2);
    tailBase.rotation.x = 0.88;
    tailPivot.add(tailBase);

    const tailTip = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.38, 8, 12), creamMat));
    tailTip.position.set(0, 0.42, -0.45);
    tailTip.rotation.x = 0.58;
    tailPivot.add(tailTip);

    bodyGroup.add(tailPivot);

    // --- 4 Sculpted Tapered Legs with Paws ---
    const buildLeg = (x, z, isBack) => {
        const legPivot = new THREE.Group();
        legPivot.position.set(x, 0.72, z);

        const upperGeo = new THREE.CapsuleGeometry(isBack ? 0.17 : 0.145, 0.26, 8, 12);
        const upper = cast(new THREE.Mesh(upperGeo, isBack ? creamMat : creamMat));
        upper.position.set(0, -0.15, isBack ? -0.02 : 0.02);
        upper.rotation.x = isBack ? -0.18 : 0.08;
        legPivot.add(upper);

        const lower = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.34, 8, 12), creamMat));
        lower.position.set(0, -0.46, isBack ? -0.04 : 0.02);
        legPivot.add(lower);

        const paw = cast(new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), creamMat));
        paw.scale.set(1.0, 0.58, 1.38);
        paw.position.set(0, -0.65, 0.08);
        legPivot.add(paw);

        const pad = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), pawPadMat);
        pad.scale.set(1.1, 0.25, 1.2);
        pad.position.set(0, -0.71, 0.07);
        legPivot.add(pad);

        group.add(legPivot);
        return legPivot;
    };

    const legs = [
        buildLeg(0.28, 0.48, false),
        buildLeg(-0.28, 0.48, false),
        buildLeg(0.29, -0.5, true),
        buildLeg(-0.29, -0.5, true)
    ];

    // Save unique materials & original colors so hit flash restores accurately
    const originalColors = [];
    const seen = new Set();
    group.traverse((child) => {
        if (child.isMesh && child.material && child.material.color && !seen.has(child.material)) {
            seen.add(child.material);
            originalColors.push({ mat: child.material, color: child.material.color.getHex() });
        }
    });

    group.userData = {
        bodyGroup,
        headGroup,
        tailPivot,
        legs,
        leftEar,
        rightEar,
        originalColors
    };

    group.position.set(0, 0, 5);
    scene.add(group);
    return group;
}

// Upgraded Realistic Patrol Robot (sleek autonomous rover/lawnmower aesthetic)
function createRobot(spawnX, spawnZ) {
    const group = new THREE.Group();

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.72, roughness: 0.28 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x7b8794, metalness: 0.8, roughness: 0.22 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x181818, roughness: 0.92, metalness: 0.05 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

    const chassis = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.78, 0.34, 28), hullMat);
    chassis.position.y = 0.26;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const bumper = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 10, 28), rubberMat);
    bumper.rotation.x = Math.PI / 2;
    bumper.position.y = 0.16;
    group.add(bumper);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), trimMat);
    dome.scale.set(1.0, 0.65, 1.15);
    dome.position.y = 0.42;
    dome.castShadow = true;
    group.add(dome);

    // Visor & glowing red scanner
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.18), rubberMat);
    visor.position.set(0, 0.48, 0.42);
    group.add(visor);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), eyeMat);
    eye.position.set(0, 0.48, 0.52);
    group.add(eye);

    // Side wheels
    const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 18);
    wheelGeo.rotateZ(Math.PI / 2);
    const leftWheel = new THREE.Mesh(wheelGeo, rubberMat);
    leftWheel.position.set(0.64, 0.22, -0.15);
    leftWheel.castShadow = true;
    const rightWheel = leftWheel.clone();
    rightWheel.position.x = -0.64;
    group.add(leftWheel, rightWheel);

    // Hazard antenna
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 8), trimMat);
    stem.position.set(0, 0.82, -0.2);
    group.add(stem);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), eyeMat);
    beacon.position.set(0, 1.05, -0.2);
    group.add(beacon);

    // Subtle glowing ground hazard ring
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.84, 0.96, 32),
        new THREE.MeshBasicMaterial({ color: 0xff3b30, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    group.add(ring);

    group.position.set(spawnX, 0, spawnZ);
    scene.add(group);

    return {
        mesh: group,
        eye,
        beacon,
        ring,
        wheels: [leftWheel, rightWheel],
        speed: CONFIG.robots.initialSpeed,
        strafeDir: Math.random() < 0.5 ? 1 : -1
    };
}

function createBoneMesh(isGold = false) {
    const group = new THREE.Group();
    const mat = isGold
        ? new THREE.MeshStandardMaterial({
              color: 0xffd54f,
              emissive: 0xa66c00,
              emissiveIntensity: 0.45,
              roughness: 0.22,
              metalness: 0.9
          })
        : new THREE.MeshStandardMaterial({
              color: 0xf4efe4,
              roughness: 0.62,
              metalness: 0.04
          });

    const core = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.62, 8, 14), mat);
    core.rotation.z = Math.PI / 2;
    core.castShadow = true;
    group.add(core);

    const knobGeo = new THREE.SphereGeometry(0.155, 14, 12);
    const offsets = [
        [0.42, 0, 0.11],
        [0.42, 0, -0.11],
        [-0.42, 0, 0.11],
        [-0.42, 0, -0.11]
    ];
    offsets.forEach(([x, y, z]) => {
        const knob = new THREE.Mesh(knobGeo, mat);
        knob.position.set(x, y, z);
        knob.castShadow = true;
        group.add(knob);
    });

    const glowRing = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.72, 28),
        new THREE.MeshBasicMaterial({
            color: isGold ? 0xffd54f : 0xfff5d6,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: isGold ? 0.65 : 0.28
        })
    );
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.y = -0.45;
    group.add(glowRing);

    if (isGold) {
        const glowLight = new THREE.PointLight(0xffcf55, 2.2, 8);
        glowLight.position.y = 0.4;
        group.add(glowLight);
        group.scale.setScalar(1.25);
    }

    return group;
}

function createEnvironment() {
    const grassTex = createGrassTextures();
    const fenceWoodTex = createWoodTexture('#7f522f', '#4e3018', 2, 1);
    const barkTex = createBarkTextures();
    const stuccoTex = createStuccoTexture();
    const roofTex = createRoofTileTexture();
    const stoneTex = createStoneTexture();

    // Extended meadow ground so horizon looks natural & continuous
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 240),
        new THREE.MeshStandardMaterial({
            map: grassTex.map,
            bumpMap: grassTex.bumpMap,
            bumpScale: 0.12,
            roughness: 0.96,
            metalness: 0.0
        })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    gardenGroup.add(ground);

    // Distant rolling hills silhouette around the garden
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x3b5c2d, roughness: 1.0 });
    const hillData = [
        [-70, -68, 42, 14], [0, -78, 52, 18], [72, -65, 44, 15],
        [-84, 5, 36, 12], [86, 8, 38, 13], [0, 82, 58, 16]
    ];
    hillData.forEach(([hx, hz, r, h]) => {
        const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 12), hillMat);
        hill.scale.set(1.2, h / r, 1.0);
        hill.position.set(hx, -h * 0.25, hz);
        gardenGroup.add(hill);
    });

    // Instanced 3D swaying grass tufts across the yard
    const bladeGeo = new THREE.ConeGeometry(0.06, 0.34, 4);
    bladeGeo.translate(0, 0.17, 0);
    const bladeMat = new THREE.MeshStandardMaterial({
        color: 0x5c9436,
        roughness: 0.92,
        side: THREE.DoubleSide
    });
    const tuftCount = 650;
    grassBlades = new THREE.InstancedMesh(bladeGeo, bladeMat, tuftCount);
    const dummy = new THREE.Object3D();
    const rand = seededNoise(1234);
    for (let i = 0; i < tuftCount; i++) {
        const x = (rand() - 0.5) * (CONFIG.arena.width - 2);
        const z = (rand() - 0.5) * (CONFIG.arena.depth - 2);
        dummy.position.set(x, 0, z);
        dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
        const s = 0.7 + rand() * 0.95;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        grassBlades.setMatrixAt(i, dummy.matrix);
    }
    grassBlades.instanceMatrix.needsUpdate = true;
    gardenGroup.add(grassBlades);

    // Wooden fence around playable perimeter
    const fenceMat = new THREE.MeshStandardMaterial({ map: fenceWoodTex, roughness: 0.88 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.7, metalness: 0.2 });
    const halfW = CONFIG.arena.width / 2;
    const halfD = CONFIG.arena.depth / 2;

    const addFenceRail = (w, h, d, x, y, z) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fenceMat);
        rail.position.set(x, y, z);
        rail.castShadow = true;
        rail.receiveShadow = true;
        gardenGroup.add(rail);
    };

    addFenceRail(CONFIG.arena.width + 0.6, 0.22, 0.18, 0, 1.18, -halfD);
    addFenceRail(CONFIG.arena.width + 0.6, 0.22, 0.18, 0, 0.56, -halfD);
    addFenceRail(CONFIG.arena.width + 0.6, 0.22, 0.18, 0, 1.18, halfD);
    addFenceRail(CONFIG.arena.width + 0.6, 0.22, 0.18, 0, 0.56, halfD);
    addFenceRail(0.18, 0.22, CONFIG.arena.depth + 0.6, -halfW, 1.18, 0);
    addFenceRail(0.18, 0.22, CONFIG.arena.depth + 0.6, -halfW, 0.56, 0);
    addFenceRail(0.18, 0.22, CONFIG.arena.depth + 0.6, halfW, 1.18, 0);
    addFenceRail(0.18, 0.22, CONFIG.arena.depth + 0.6, halfW, 0.56, 0);

    const postGeo = new THREE.BoxGeometry(0.36, 1.65, 0.36);
    const capGeo = new THREE.BoxGeometry(0.42, 0.1, 0.42);
    const addPost = (x, z) => {
        const p = new THREE.Mesh(postGeo, fenceMat);
        p.position.set(x, 0.82, z);
        p.castShadow = true;
        p.receiveShadow = true;
        const c = new THREE.Mesh(capGeo, capMat);
        c.position.set(x, 1.68, z);
        gardenGroup.add(p, c);
    };
    for (let x = -halfW; x <= halfW; x += 6) {
        addPost(x, -halfD);
        addPost(x, halfD);
    }
    for (let z = -halfD + 6; z <= halfD - 6; z += 6) {
        addPost(-halfW, z);
        addPost(halfW, z);
    }

    // Rustic Portuguese-inspired Garden House
    const houseX = -20;
    const houseZ = -12;
    const house = new THREE.Group();

    const wallMat = new THREE.MeshStandardMaterial({ map: stuccoTex, roughness: 0.9 });
    const plinthMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.95 });
    const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.78 });
    const doorWoodMat = new THREE.MeshStandardMaterial({ map: createWoodTexture('#5d371e', '#3a2010'), roughness: 0.82 });
    const shutterMat = new THREE.MeshStandardMaterial({ color: 0x3b5b4f, roughness: 0.8 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.7, 6.6), plinthMat);
    plinth.position.y = 0.35;
    plinth.receiveShadow = true;
    house.add(plinth);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.9, 6.2), wallMat);
    wall.position.y = 3.05;
    wall.castShadow = true;
    wall.receiveShadow = true;
    house.add(wall);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(6.35, 3.6, 4), roofMat);
    roof.position.y = 7.2;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    house.add(roof);

    // Porch step & recessed wooden door
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 1.0), plinthMat);
    step.position.set(0, 0.125, 3.55);
    step.receiveShadow = true;
    house.add(step);

    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.68, 2.65, 0.22), shutterMat);
    doorFrame.position.set(0, 1.72, 3.12);
    house.add(doorFrame);

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.42, 0.26), doorWoodMat);
    door.position.set(0, 1.65, 3.14);
    house.add(door);

    const knob = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xe6c15a, metalness: 0.9, roughness: 0.2 })
    );
    knob.position.set(0.45, 1.55, 3.3);
    house.add(knob);

    // Warm glowing windows with mullions & shutters
    const windowGlowMat = new THREE.MeshStandardMaterial({
        color: 0xffd57e,
        emissive: 0xffa834,
        emissiveIntensity: 0.85,
        roughness: 0.25
    });
    [-2.05, 2.05].forEach((wx) => {
        const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.38, 0.18), doorWoodMat);
        winFrame.position.set(wx, 3.3, 3.12);
        const glass = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.18, 0.21), windowGlowMat);
        glass.position.set(wx, 3.3, 3.13);
        const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.2, 0.23), doorWoodMat);
        mullionV.position.set(wx, 3.3, 3.14);
        const mullionH = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.07, 0.23), doorWoodMat);
        mullionH.position.set(wx, 3.3, 3.14);
        const leftShut = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.34, 0.12), shutterMat);
        leftShut.position.set(wx - 0.86, 3.3, 3.14);
        const rightShut = leftShut.clone();
        rightShut.position.x = wx + 0.86;
        house.add(winFrame, glass, mullionV, mullionH, leftShut, rightShut);
    });

    // Warm porch light spilling softly onto the stone path
    const porchLight = new THREE.PointLight(0xffb85c, 4.5, 13);
    porchLight.position.set(0, 3.0, 4.2);
    house.add(porchLight);

    // Stone chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.4, 0.95), plinthMat);
    chimney.position.set(1.8, 7.6, -1.0);
    chimney.castShadow = true;
    house.add(chimney);

    house.position.set(houseX, 0, houseZ);
    gardenGroup.add(house);
    entities.obstacles.push({ mesh: house, x: houseX, z: houseZ, radius: 5.0 });

    // Natural limestone stepping stones from porch
    const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.94 });
    for (let i = 0; i < 6; i++) {
        const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.84, 0.1, 10), stoneMat);
        stone.scale.set(1.0 + (i % 2) * 0.12, 1, 0.85);
        stone.position.set(houseX + i * 0.95, 0.04, houseZ + 4.8 + i * 1.45);
        stone.receiveShadow = true;
        gardenGroup.add(stone);
    }

    // Wooden garden bench near the path (decorative, subtle obstacle)
    const bench = new THREE.Group();
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.72), fenceMat);
    benchSeat.position.y = 0.56;
    benchSeat.castShadow = true;
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.52, 0.12), fenceMat);
    benchBack.position.set(0, 0.92, -0.32);
    benchBack.rotation.x = -0.15;
    benchBack.castShadow = true;
    [-0.95, 0.95].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.6), capMat);
        leg.position.set(lx, 0.28, 0);
        leg.castShadow = true;
        bench.add(leg);
    });
    bench.add(benchSeat, benchBack);
    bench.position.set(-12, 0, 5.5);
    bench.rotation.y = 0.45;
    gardenGroup.add(bench);
    entities.obstacles.push({ mesh: bench, x: -12, z: 5.5, radius: 1.45 });

    // Multi-layered realistic trees with bark texture & clustered leaf canopies
    const treePositions = [
        [-10, -14], [4, -15], [17, -14], [24, -4],
        [22, 10], [10, 14], [-6, 15], [-21, 8],
        [11, -3], [-8, -1]
    ];
    const trunkMat = new THREE.MeshStandardMaterial({
        map: barkTex.map,
        bumpMap: barkTex.bumpMap,
        bumpScale: 0.14,
        roughness: 0.96
    });
    const foliageMats = [
        new THREE.MeshStandardMaterial({ map: createFoliageTexture(44, 96, 36), roughness: 0.88 }),
        new THREE.MeshStandardMaterial({ map: createFoliageTexture(56, 108, 38), roughness: 0.88 }),
        new THREE.MeshStandardMaterial({ map: createFoliageTexture(68, 102, 34), roughness: 0.88 })
    ];

    treePositions.forEach(([tx, tz], idx) => {
        const tree = new THREE.Group();
        const scale = 0.9 + (idx % 3) * 0.14;

        // Flared roots + tapered trunk
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.56, 3.2, 10), trunkMat);
        trunk.position.y = 1.6;
        trunk.castShadow = true;
        trunk.receiveShadow = true;
        tree.add(trunk);

        // Multi-cluster organic canopy
        const fMat = foliageMats[idx % foliageMats.length];
        const clusterOffsets = [
            [0, 4.1, 0, 1.85],
            [1.05, 3.45, 0.5, 1.25],
            [-1.0, 3.55, -0.45, 1.3],
            [0.35, 3.5, -1.0, 1.18],
            [-0.4, 3.6, 0.95, 1.15],
            [0.15, 5.15, 0.15, 1.22]
        ];
        clusterOffsets.forEach(([cx, cy, cz, cr]) => {
            const c = new THREE.Mesh(new THREE.IcosahedronGeometry(cr, 2), fMat);
            c.scale.set(1.06, 0.84, 1.02);
            c.position.set(cx, cy, cz);
            c.castShadow = true;
            c.receiveShadow = true;
            tree.add(c);
        });

        tree.position.set(tx, 0, tz);
        tree.scale.setScalar(scale);
        tree.rotation.y = idx * 1.1;
        gardenGroup.add(tree);
        entities.obstacles.push({ mesh: tree, x: tx, z: tz, radius: 1.25 * scale });
    });

    // Natural bushes & decorative rocks along edges
    const bushMat = new THREE.MeshStandardMaterial({ map: createFoliageTexture(48, 92, 34), roughness: 0.92 });
    const bushSpots = [
        [-26, -15], [-26, 0], [-25, 16], [26, -15], [26, 15], [14, -18], [-2, 18]
    ];
    bushSpots.forEach(([bx, bz], i) => {
        const bush = new THREE.Group();
        const b1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 2), bushMat);
        b1.scale.set(1.3, 0.72, 1.1);
        b1.position.y = 0.55;
        b1.castShadow = true;
        b1.receiveShadow = true;
        const b2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 2), bushMat);
        b2.position.set(0.65, 0.42, 0.25);
        b2.castShadow = true;
        bush.add(b1, b2);
        bush.position.set(bx, 0, bz);
        bush.rotation.y = i * 0.9;
        gardenGroup.add(bush);
    });

    // Multi-petal wildflowers scattered softly
    const flowerColors = [0xff7b7b, 0xffd166, 0xfff3f0, 0xc39bff];
    const stemMat = new THREE.MeshBasicMaterial({ color: 0x3f6e27 });
    for (let i = 0; i < 42; i++) {
        const fx = (rand() - 0.5) * (CONFIG.arena.width - 6);
        const fz = (rand() - 0.5) * (CONFIG.arena.depth - 6);
        const fGroup = new THREE.Group();
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 4), stemMat);
        stem.position.y = 0.12;
        const head = new THREE.Mesh(
            new THREE.SphereGeometry(0.11, 7, 6),
            new THREE.MeshBasicMaterial({ color: flowerColors[i % flowerColors.length] })
        );
        head.scale.set(1.2, 0.45, 1.2);
        head.position.y = 0.25;
        fGroup.add(stem, head);
        fGroup.position.set(fx, 0, fz);
        gardenGroup.add(fGroup);
    }
}

// --- Chimney Smoke ---
function updateChimneySmoke(delta) {
    smokeTimer -= delta;
    if (smokeTimer <= 0) {
        smokeTimer = 0.45;
        const puff = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0xf0e8df, transparent: true, opacity: 0.35 })
        );
        puff.position.set(-18.2, 9.0, -13.0);
        gardenGroup.add(puff);
        smokePuffs.push({ mesh: puff, life: 3.4, maxLife: 3.4, drift: (Math.random() - 0.5) * 0.4 });
    }
    for (let i = smokePuffs.length - 1; i >= 0; i--) {
        const p = smokePuffs[i];
        p.life -= delta;
        if (p.life <= 0) {
            gardenGroup.remove(p.mesh);
            p.mesh.geometry.dispose();
            p.mesh.material.dispose();
            smokePuffs.splice(i, 1);
            continue;
        }
        p.mesh.position.y += delta * 1.15;
        p.mesh.position.x += delta * (0.35 + p.drift);
        p.mesh.scale.addScalar(delta * 0.55);
        p.mesh.material.opacity = (p.life / p.maxLife) * 0.3;
    }
}

// --- Helpers ---
function showToast(text, duration = 2.2) {
    toastEl.textContent = text;
    toastEl.classList.remove('hidden');
    toastTimer = duration;
}

function findSafePosition(minDistFromLeo = 4, minDistFromObstacles = 1.6, minDistFromBones = 2.2) {
    const maxX = CONFIG.arena.width / 2 - CONFIG.arena.margin - 1.5;
    const maxZ = CONFIG.arena.depth / 2 - CONFIG.arena.margin - 1.5;

    for (let attempt = 0; attempt < 60; attempt++) {
        const x = (Math.random() * 2 - 1) * maxX;
        const z = (Math.random() * 2 - 1) * maxZ;

        if (entities.leo) {
            const dx = x - entities.leo.position.x;
            const dz = z - entities.leo.position.z;
            if (Math.hypot(dx, dz) < minDistFromLeo) continue;
        }

        let blocked = false;
        for (const obs of entities.obstacles) {
            if (Math.hypot(x - obs.x, z - obs.z) < obs.radius + minDistFromObstacles) {
                blocked = true;
                break;
            }
        }
        if (blocked) continue;

        for (const b of entities.bones) {
            if (Math.hypot(x - b.mesh.position.x, z - b.mesh.position.z) < minDistFromBones) {
                blocked = true;
                break;
            }
        }
        if (blocked) continue;

        return { x, z };
    }
    return { x: 0, z: 0 };
}

function resolveArenaAndObstacles(pos, radius) {
    const limitX = CONFIG.arena.width / 2 - CONFIG.arena.margin;
    const limitZ = CONFIG.arena.depth / 2 - CONFIG.arena.margin;

    pos.x = THREE.MathUtils.clamp(pos.x, -limitX, limitX);
    pos.z = THREE.MathUtils.clamp(pos.z, -limitZ, limitZ);

    for (const obs of entities.obstacles) {
        const dx = pos.x - obs.x;
        const dz = pos.z - obs.z;
        const dist = Math.hypot(dx, dz);
        const minDist = obs.radius + radius;
        if (dist < minDist) {
            const nx = dist > 0.0001 ? dx / dist : 1;
            const nz = dist > 0.0001 ? dz / dist : 0;
            pos.x = obs.x + nx * minDist;
            pos.z = obs.z + nz * minDist;
        }
    }
}

function spawnParticleBurst(position, color, count = 12) {
    const geo = new THREE.SphereGeometry(0.11, 6, 6);
    for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(position.x, position.y + 0.5, position.z);
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const speed = 2.5 + Math.random() * 3.5;
        scene.add(mesh);
        particles.push({
            mesh,
            vx: Math.cos(angle) * speed,
            vy: 3.0 + Math.random() * 2.5,
            vz: Math.sin(angle) * speed,
            life: 0.55 + Math.random() * 0.25,
            maxLife: 0.8
        });
    }
}

function updateParticles(delta) {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= delta;
        if (p.life <= 0) {
            scene.remove(p.mesh);
            p.mesh.geometry.dispose();
            p.mesh.material.dispose();
            particles.splice(i, 1);
            continue;
        }
        p.vy -= 11 * delta;
        p.mesh.position.x += p.vx * delta;
        p.mesh.position.y += p.vy * delta;
        p.mesh.position.z += p.vz * delta;
        p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
    }
}

function clearDynamicEntities() {
    entities.bones.forEach((b) => scene.remove(b.mesh));
    entities.bones = [];

    if (entities.goldBone) {
        scene.remove(entities.goldBone.mesh);
        entities.goldBone = null;
    }

    entities.robots.forEach((r) => scene.remove(r.mesh));
    entities.robots = [];

    particles.forEach((p) => {
        scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
    });
    particles = [];
    pendingBoneSpawns = [];
}

function spawnRegularBone() {
    const pos = findSafePosition(4.5, 1.5, 2.4);
    const mesh = createBoneMesh(false);
    mesh.position.set(pos.x, 0.55, pos.z);
    scene.add(mesh);
    entities.bones.push({ mesh, phase: Math.random() * Math.PI * 2 });
}

function spawnGoldBone() {
    if (entities.goldBone) {
        scene.remove(entities.goldBone.mesh);
        entities.goldBone = null;
    }
    const pos = findSafePosition(6.5, 1.6, 2.0);
    const mesh = createBoneMesh(true);
    mesh.position.set(pos.x, 0.72, pos.z);
    scene.add(mesh);
    entities.goldBone = { mesh, timeLeft: CONFIG.goldBone.duration, phase: 0 };
    showToast('Osso dourado! +5s e pontos extra!', 2.6);
}

function spawnRobotAtSafeSpot() {
    const pos = findSafePosition(12, 1.8, 0);
    const robot = createRobot(pos.x, pos.z);
    entities.robots.push(robot);
}

function setLeoFlash(active) {
    entities.leo.userData.originalColors.forEach(({ mat, color }) => {
        mat.color.setHex(active ? 0xff6b6b : color);
    });
}

function updateHUD() {
    scoreInfo.textContent = `Pontos: ${score}`;
    bonesInfo.textContent = `Ossos: ${bonesCollected}/${CONFIG.goalBones}`;
    const seconds = Math.max(0, Math.ceil(timeLeft));
    timerInfo.textContent = `Tempo: ${seconds}s`;
    timerInfo.classList.toggle('warning', seconds <= 15);

    const filledHearts = '♥'.repeat(Math.max(0, lives));
    const emptyHearts = '♡'.repeat(Math.max(0, CONFIG.lives - Math.max(0, lives)));
    livesDisplay.textContent = filledHearts + emptyHearts;

    comboDisplay.textContent = `Combo: x${combo}`;
    comboDisplay.classList.toggle('active', combo > 1);

    const pct = (stamina / CONFIG.leo.staminaMax) * 100;
    staminaFill.style.width = `${pct}%`;
    staminaFill.style.backgroundColor = pct < 25 ? '#e74c3c' : pct < 55 ? '#f39c12' : '#2ecc71';
}

function resetGame() {
    clearDynamicEntities();

    score = 0;
    bonesCollected = 0;
    timeLeft = CONFIG.initialTime;
    lives = CONFIG.lives;
    stamina = CONFIG.leo.staminaMax;
    combo = 1;
    comboTimer = 0;
    goldSpawnTimer = CONFIG.goldBone.spawnInterval;
    secondRobotSpawned = false;
    invulnTimer = 0;
    hitFlashTimer = 0;
    walkAnimTime = 0;
    toastTimer = 0;
    toastEl.classList.add('hidden');

    entities.leo.position.set(0, 0, 5);
    entities.leo.rotation.y = Math.PI;
    entities.leo.visible = true;
    setLeoFlash(false);

    for (let i = 0; i < CONFIG.activeBones; i++) {
        spawnRegularBone();
    }
    spawnRobotAtSafeSpot();
    updateHUD();
}

function selectMode(mode) {
    if (mode === 'runner') selectedMode = 'runner';
    else if (mode === 'fireworks') selectedMode = 'fireworks';
    else selectedMode = 'garden';

    modeGardenBtn.classList.toggle('active', selectedMode === 'garden');
    modeRunnerBtn.classList.toggle('active', selectedMode === 'runner');
    modeFireworksBtn.classList.toggle('active', selectedMode === 'fireworks');

    if (selectedMode === 'runner') {
        menuSubtitleEl.textContent = 'Corre pelos carris ao pôr do sol! Salta por cima de carruagens em movimento, desvia-te dos comboios e apanha ossos!';
        menuControlsListEl.innerHTML = [
            '<li><kbd>A</kbd>/<kbd>D</kbd> ou <kbd>←</kbd>/<kbd>→</kbd> — Mudar de linha</li>',
            '<li><kbd>W</kbd>/<kbd>↑</kbd>/<kbd>Espaço</kbd> — Saltar (sobe às carruagens!)</li>',
            '<li><kbd>S</kbd>/<kbd>↓</kbd> — Baixar / Descer rápido</li>',
            '<li><strong>Telemóvel</strong> — Desliza (swipe) em qualquer direção</li>'
        ].join('');
    } else if (selectedMode === 'fireworks') {
        menuSubtitleEl.textContent = 'Lança foguetes com a camisola do unicórnio 🦄 e meias cor-de-rosa! Acerta em 5 alvos de frango com caril para o grande final de Ano Novo 2027! 🍾';
        menuControlsListEl.innerHTML = [
            '<li><kbd>A</kbd>/<kbd>D</kbd> ou <kbd>←</kbd>/<kbd>→</kbd> — Mover para os lados</li>',
            '<li><kbd>Espaço</kbd> / <kbd>W</kbd> / <kbd>↑</kbd> ou <strong>Clicar</strong> — Lançar foguete</li>',
            '<li><strong>Telemóvel</strong> — Toca ou arrasta para apontar e disparar</li>'
        ].join('');
    } else {
        menuSubtitleEl.textContent = 'Ajuda o Leo a encontrar 15 ossos num jardim ao fim da tarde antes que o tempo acabe! Cuidado com os robôs patrulha.';
        menuControlsListEl.innerHTML = [
            '<li><kbd>WASD</kbd> / <kbd>Setas</kbd> — Mover</li>',
            '<li><kbd>Shift</kbd> — Correr</li>',
            '<li><kbd>Espaço</kbd> — Pausar / Continuar</li>',
            '<li><kbd>R</kbd> — Reiniciar</li>'
        ].join('');
    }
    updateMenuBestScore();
}

function updateFireworksHUD(state) {
    scoreInfo.textContent = `Pontos: ${state.score}`;
    bonesInfo.textContent = `Frango c/ Caril: ${state.hits}/${state.goal}`;
    timerInfo.textContent = `Foguetes: ${state.shots}`;
    timerInfo.classList.remove('warning');
    livesDisplay.textContent = '🦄 🎆';
    comboDisplay.textContent = state.celebrating ? 'Feliz 2027!' : 'Ano Novo 2027';
    comboDisplay.classList.toggle('active', state.celebrating);
}

function updateRunnerHUD(state) {
    scoreInfo.textContent = `Pontos: ${state.score}`;
    bonesInfo.textContent = `Ossos: ${state.bonesCollected}`;
    timerInfo.textContent = `Distância: ${Math.floor(state.distance)}m`;
    timerInfo.classList.remove('warning');

    const filledHearts = '♥'.repeat(Math.max(0, state.lives));
    const emptyHearts = '♡'.repeat(Math.max(0, 3 - Math.max(0, state.lives)));
    livesDisplay.textContent = filledHearts + emptyHearts;

    comboDisplay.textContent = `Combo: x${state.combo}`;
    comboDisplay.classList.toggle('active', state.combo > 1);
}

function startGame() {
    ensureAudio();
    overlayMenu.classList.add('hidden');
    overlayPaused.classList.add('hidden');
    overlayResult.classList.add('hidden');
    overlayNewYear.classList.add('hidden');
    toastEl.classList.add('hidden');
    hud.classList.remove('hidden');

    if (selectedMode === 'runner') {
        clearDynamicEntities();
        gardenGroup.visible = false;
        entities.leo.visible = true;
        if (fireworksMode) fireworksMode.stop();
        mobileControls.classList.add('hidden');
        staminaWrapper.classList.add('hidden');
        if (runnerMode) runnerMode.start();
    } else if (selectedMode === 'fireworks') {
        clearDynamicEntities();
        gardenGroup.visible = false;
        if (runnerMode) runnerMode.stop();
        entities.leo.visible = false;
        mobileControls.classList.add('hidden');
        staminaWrapper.classList.add('hidden');
        if (fireworksMode) fireworksMode.start();
    } else {
        if (runnerMode) runnerMode.stop();
        if (fireworksMode) fireworksMode.stop();
        gardenGroup.visible = true;
        entities.leo.visible = true;
        staminaWrapper.classList.remove('hidden');
        resetGame();
        mobileControls.classList.remove('hidden');
    }

    gameState = 'playing';
    clock.getDelta();
}

function returnToMenu() {
    gameState = 'menu';
    if (runnerMode) runnerMode.stop();
    if (fireworksMode) fireworksMode.stop();
    clearDynamicEntities();
    gardenGroup.visible = true;
    staminaWrapper.classList.remove('hidden');
    hud.classList.add('hidden');
    mobileControls.classList.add('hidden');
    overlayPaused.classList.add('hidden');
    overlayResult.classList.add('hidden');
    overlayNewYear.classList.add('hidden');
    toastEl.classList.add('hidden');
    entities.leo.position.set(0, 0, 5);
    entities.leo.rotation.set(0, 0.25, 0);
    entities.leo.scale.set(1, 1, 1);
    entities.leo.visible = true;
    setLeoFlash(false);
    overlayMenu.classList.remove('hidden');
    updateMenuBestScore();
}

function togglePause() {
    if (gameState === 'playing') {
        gameState = 'paused';
        overlayPaused.classList.remove('hidden');
    } else if (gameState === 'paused') {
        gameState = 'playing';
        overlayPaused.classList.add('hidden');
        clock.getDelta();
    }
}

function endRunnerGame(state) {
    gameState = 'defeat';
    overlayPaused.classList.add('hidden');
    toastEl.classList.add('hidden');
    entities.leo.visible = true;
    setLeoFlash(false);

    const prevBest = loadRunnerBestScore();
    const isNewRecord = state.score > prevBest;
    const best = isNewRecord ? state.score : prevBest;
    if (isNewRecord) saveRunnerBestScore(best);

    resultTitle.textContent = 'Fim de Corrida!';
    resultSubtitle.textContent = `O Leo percorreu ${Math.floor(state.distance)} metros pelos carris!`;
    resultScore.textContent = `Pontos: ${state.score}`;
    resultBones.textContent = `Ossos apanhados: ${state.bonesCollected}`;
    resultTime.textContent = `Distância: ${Math.floor(state.distance)}m`;
    bestScoreEl.textContent = isNewRecord ? `Novo recorde: ${best}!` : `Melhor pontuação: ${best}`;

    overlayResult.classList.remove('hidden');
    updateMenuBestScore();
}

function endGame(victory) {
    gameState = victory ? 'victory' : 'defeat';
    mobileControls.classList.add('hidden');
    overlayPaused.classList.add('hidden');
    toastEl.classList.add('hidden');
    entities.leo.visible = true;
    setLeoFlash(false);

    const prevBest = loadBestScore();
    const isNewRecord = score > prevBest;
    const best = isNewRecord ? score : prevBest;
    if (isNewRecord) {
        saveBestScore(best);
    }

    resultTitle.textContent = victory ? 'Vitória!' : 'Fim de Jogo';
    resultSubtitle.textContent = victory
        ? 'O Leo apanhou todos os ossos a tempo!'
        : lives <= 0
            ? 'Os robôs patrulha apanharam o Leo!'
            : 'O tempo acabou!';
    resultScore.textContent = `Pontos: ${score}`;
    resultBones.textContent = `Ossos: ${bonesCollected}/${CONFIG.goalBones}`;
    resultTime.textContent = `Tempo restante: ${Math.max(0, Math.ceil(timeLeft))}s`;
    bestScoreEl.textContent = isNewRecord
        ? `Novo recorde: ${best}!`
        : `Melhor pontuação: ${best}`;

    overlayResult.classList.remove('hidden');
    updateMenuBestScore();

    if (victory) playVictorySound();
    else playDefeatSound();
}

// --- Movement & Logic ---
function updateLeo(delta) {
    let moveX = mobileInput.x;
    let moveZ = mobileInput.z;

    if (keys['KeyW'] || keys['ArrowUp']) moveZ -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) moveZ += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) moveX -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) moveX += 1;

    const inputLen = Math.hypot(moveX, moveZ);
    const moving = inputLen > 0.08;
    if (inputLen > 1) {
        moveX /= inputLen;
        moveZ /= inputLen;
    }

    const wantsRun = Boolean(keys['ShiftLeft'] || keys['ShiftRight'] || mobileInput.running);
    const isRunning = moving && wantsRun && stamina > 0.5;
    const currentSpeed = isRunning ? CONFIG.leo.runSpeed : CONFIG.leo.speed;

    if (isRunning) {
        stamina = Math.max(0, stamina - CONFIG.leo.consumeRate * delta);
    } else {
        stamina = Math.min(CONFIG.leo.staminaMax, stamina + CONFIG.leo.regenRate * delta);
    }

    const { bodyGroup, headGroup, tailPivot, legs } = entities.leo.userData;

    if (moving) {
        entities.leo.position.x += moveX * currentSpeed * delta;
        entities.leo.position.z += moveZ * currentSpeed * delta;
        resolveArenaAndObstacles(entities.leo.position, CONFIG.leo.radius);

        // Smooth shortest-angle rotation
        const targetAngle = Math.atan2(moveX, moveZ);
        let angleDiff = targetAngle - entities.leo.rotation.y;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        entities.leo.rotation.y += angleDiff * Math.min(1, delta * 12);

        walkAnimTime += delta * (isRunning ? 16 : 11);
        const swing = Math.sin(walkAnimTime) * (isRunning ? 0.65 : 0.48);
        const [fl, fr, bl, br] = legs;
        fl.rotation.x = swing;
        br.rotation.x = swing;
        fr.rotation.x = -swing;
        bl.rotation.x = -swing;
        bodyGroup.position.y = 0.86 + Math.abs(Math.sin(walkAnimTime)) * (isRunning ? 0.09 : 0.05);
        bodyGroup.rotation.x = isRunning ? Math.sin(walkAnimTime) * 0.06 : 0;
        headGroup.rotation.x = isRunning ? -0.08 : 0.0;
    } else {
        legs.forEach((leg) => {
            leg.rotation.x *= 0.82;
        });
        const breath = Math.sin(performance.now() * 0.003) * 0.015;
        bodyGroup.position.y = 0.86 + breath;
        bodyGroup.rotation.x *= 0.85;
        headGroup.rotation.x = breath * 0.8;
    }

    tailPivot.rotation.y = Math.sin(performance.now() * (moving ? 0.02 : 0.007)) * 0.42;

    if (hitFlashTimer > 0) {
        hitFlashTimer -= delta;
        if (hitFlashTimer <= 0) setLeoFlash(false);
    }
    if (invulnTimer > 0) {
        invulnTimer -= delta;
        entities.leo.visible = Math.floor(invulnTimer * 12) % 2 === 0;
        if (invulnTimer <= 0) {
            entities.leo.visible = true;
            setLeoFlash(false);
        }
    }
}

function updateRobots(delta) {
    const speedProgress = Math.min(1, bonesCollected / CONFIG.goalBones);
    const currentRobotSpeed = THREE.MathUtils.lerp(
        CONFIG.robots.initialSpeed,
        CONFIG.robots.maxSpeed,
        speedProgress
    );

    entities.robots.forEach((robot) => {
        robot.speed = currentRobotSpeed;
        const pos = robot.mesh.position;
        const toLeo = new THREE.Vector3(
            entities.leo.position.x - pos.x,
            0,
            entities.leo.position.z - pos.z
        );
        const dist = toLeo.length();
        if (dist > 0.05) {
            toLeo.divideScalar(dist);
            const step = toLeo.clone().multiplyScalar(robot.speed * delta);
            const candidate = pos.clone().add(step);

            let blocked = false;
            for (const obs of entities.obstacles) {
                if (Math.hypot(candidate.x - obs.x, candidate.z - obs.z) < obs.radius + CONFIG.robots.radius) {
                    blocked = true;
                    break;
                }
            }

            if (blocked) {
                const perp = new THREE.Vector3(-toLeo.z * robot.strafeDir, 0, toLeo.x * robot.strafeDir);
                pos.add(perp.multiplyScalar(robot.speed * delta * 0.95));
            } else {
                pos.copy(candidate);
            }

            resolveArenaAndObstacles(pos, CONFIG.robots.radius);
            robot.mesh.lookAt(entities.leo.position.x, 0, entities.leo.position.z);
            robot.wheels.forEach((w) => {
                w.rotation.x += robot.speed * delta * 2.5;
            });
        }

        const pulse = 0.35 + Math.sin(performance.now() * 0.01) * 0.25;
        robot.ring.material.opacity = pulse;
        robot.beacon.scale.setScalar(0.9 + Math.sin(performance.now() * 0.014) * 0.2);
    });
}

function updateBonesAndCollisions(delta) {
    const nowSec = performance.now() * 0.001;

    if (combo > 1) {
        comboTimer -= delta;
        if (comboTimer <= 0) {
            combo = 1;
            comboTimer = 0;
        }
    }

    for (let i = pendingBoneSpawns.length - 1; i >= 0; i--) {
        pendingBoneSpawns[i] -= delta;
        if (pendingBoneSpawns[i] <= 0) {
            pendingBoneSpawns.splice(i, 1);
            spawnRegularBone();
        }
    }

    if (!entities.goldBone) {
        goldSpawnTimer -= delta;
        if (goldSpawnTimer <= 0) {
            goldSpawnTimer = CONFIG.goldBone.spawnInterval;
            spawnGoldBone();
        }
    } else {
        entities.goldBone.timeLeft -= delta;
        entities.goldBone.phase += delta * 4;
        entities.goldBone.mesh.rotation.y += delta * 2.6;
        entities.goldBone.mesh.position.y = 0.72 + Math.sin(entities.goldBone.phase) * 0.22;

        const gPos = entities.goldBone.mesh.position;
        if (Math.hypot(gPos.x - entities.leo.position.x, gPos.z - entities.leo.position.z) < 1.65) {
            combo = Math.min(CONFIG.combo.maxMultiplier, combo + 1);
            comboTimer = CONFIG.combo.timeout;
            const gained = CONFIG.goldBone.points * combo;
            score += gained;
            bonesCollected++;
            timeLeft += CONFIG.goldBone.extraTime;
            spawnParticleBurst(gPos, 0xffd700, 18);
            playPickupSound(true, combo);
            showToast(`+${gained} pontos e +${CONFIG.goldBone.extraTime}s!`, 1.8);
            scene.remove(entities.goldBone.mesh);
            entities.goldBone = null;
        } else if (entities.goldBone.timeLeft <= 0) {
            scene.remove(entities.goldBone.mesh);
            entities.goldBone = null;
        }
    }

    for (let i = entities.bones.length - 1; i >= 0; i--) {
        const bone = entities.bones[i];
        bone.mesh.rotation.y += delta * 1.8;
        bone.mesh.position.y = 0.55 + Math.sin(nowSec * 3.2 + bone.phase) * 0.16;

        const bPos = bone.mesh.position;
        if (Math.hypot(bPos.x - entities.leo.position.x, bPos.z - entities.leo.position.z) < 1.5) {
            bonesCollected++;
            score += combo;
            combo = Math.min(CONFIG.combo.maxMultiplier, combo + 1);
            comboTimer = CONFIG.combo.timeout;

            spawnParticleBurst(bPos, 0xfff3c4, 10);
            playPickupSound(false, combo);

            scene.remove(bone.mesh);
            entities.bones.splice(i, 1);
            pendingBoneSpawns.push(CONFIG.boneRespawnDelay);
        }
    }

    if (!secondRobotSpawned && bonesCollected >= CONFIG.robots.spawnAfterBones) {
        secondRobotSpawned = true;
        spawnRobotAtSafeSpot();
        showToast('Atenção! Chegou outro robô!', 2.4);
    }

    if (invulnTimer <= 0) {
        for (const robot of entities.robots) {
            const dx = robot.mesh.position.x - entities.leo.position.x;
            const dz = robot.mesh.position.z - entities.leo.position.z;
            if (Math.hypot(dx, dz) < CONFIG.leo.radius + CONFIG.robots.radius) {
                lives--;
                combo = 1;
                comboTimer = 0;
                invulnTimer = CONFIG.leo.invulnDuration;
                hitFlashTimer = 0.25;
                setLeoFlash(true);
                spawnParticleBurst(entities.leo.position, 0xff4d4d, 14);
                playHitSound();

                const dist = Math.hypot(dx, dz) || 1;
                entities.leo.position.x -= (dx / dist) * 2.2;
                entities.leo.position.z -= (dz / dist) * 2.2;
                resolveArenaAndObstacles(entities.leo.position, CONFIG.leo.radius);
                break;
            }
        }
    }
}

function updateCamera(delta) {
    if (gameState === 'menu') {
        menuOrbitAngle += delta * 0.2;
        const r = 7.2;
        const lx = entities.leo.position.x;
        const lz = entities.leo.position.z;
        camera.position.set(lx + Math.sin(menuOrbitAngle) * r, 3.3, lz + Math.cos(menuOrbitAngle) * r);
        camera.lookAt(lx, 1.15, lz + 0.35);
        return;
    }

    const desiredPos = new THREE.Vector3(
        entities.leo.position.x,
        entities.leo.position.y + 11.8,
        entities.leo.position.z + 13.0
    );
    camera.position.lerp(desiredPos, Math.min(1, delta * 6));
    camera.lookAt(entities.leo.position.x, entities.leo.position.y + 1.1, entities.leo.position.z - 0.5);
}

// --- Event Listeners ---
btnStart.addEventListener('click', startGame);
btnResume.addEventListener('click', togglePause);
btnRestart.addEventListener('click', startGame);
btnRetry.addEventListener('click', startGame);
btnMenuPause.addEventListener('click', returnToMenu);
btnMenuResult.addEventListener('click', returnToMenu);
btnNewYearReplay.addEventListener('click', startGame);
btnNewYearMenu.addEventListener('click', returnToMenu);
btnPause.addEventListener('click', togglePause);
modeGardenBtn.addEventListener('click', () => selectMode('garden'));
modeRunnerBtn.addEventListener('click', () => selectMode('runner'));
modeFireworksBtn.addEventListener('click', () => selectMode('fireworks'));

btnMute.addEventListener('click', () => {
    isMuted = !isMuted;
    btnMute.textContent = isMuted ? 'Som: OFF' : 'Som: ON';
});

window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
    }
    keys[e.code] = true;

    if (e.repeat) return;

    if (gameState === 'playing' && selectedMode === 'fireworks' && fireworksMode) {
        if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') fireworksMode.launchRocket();
        else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
        else if (e.code === 'KeyR') startGame();
        return;
    }

    if (gameState === 'playing' && selectedMode === 'runner' && runnerMode) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') runnerMode.moveLeft();
        else if (e.code === 'ArrowRight' || e.code === 'KeyD') runnerMode.moveRight();
        else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') runnerMode.jump();
        else if (e.code === 'ArrowDown' || e.code === 'KeyS') runnerMode.slide();
        else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
        else if (e.code === 'KeyR') startGame();
        return;
    }

    if ((e.code === 'Space' || e.code === 'KeyP' || e.code === 'Escape') && (gameState === 'playing' || gameState === 'paused')) {
        togglePause();
    } else if (e.code === 'KeyR' && gameState !== 'menu') {
        startGame();
    } else if (e.code === 'Enter' && gameState === 'menu') {
        startGame();
    }
});

// Pointer aim & launch for Fireworks mode (works on desktop click & mobile tap/drag!)
window.addEventListener('pointerdown', (e) => {
    if (gameState !== 'playing' || selectedMode !== 'fireworks' || !fireworksMode) return;
    if (e.target.closest('button')) return;
    const normX = (e.clientX / window.innerWidth) * 2 - 1;
    fireworksMode.setTargetPlayerX(normX);
    fireworksMode.launchRocket(normX * 9.5);
});

window.addEventListener('pointermove', (e) => {
    if (gameState !== 'playing' || selectedMode !== 'fireworks' || !fireworksMode) return;
    if (e.buttons === 0 && e.pointerType === 'mouse') return;
    const normX = (e.clientX / window.innerWidth) * 2 - 1;
    fireworksMode.setTargetPlayerX(normX);
});

// Touch swipe gestures for Runner mode (Subway Surfers feel on Android/iOS!)
let touchStartX = 0;
let touchStartY = 0;
let touchTracking = false;

window.addEventListener('touchstart', (e) => {
    if (gameState !== 'playing' || selectedMode !== 'runner') return;
    if (e.target.closest('button')) return;
    const t = e.touches[0];
    touchStartX = t.clientX;
    touchStartY = t.clientY;
    touchTracking = true;
}, { passive: true });

window.addEventListener('touchend', (e) => {
    if (!touchTracking || gameState !== 'playing' || selectedMode !== 'runner' || !runnerMode) return;
    touchTracking = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    const threshold = 28;
    if (Math.hypot(dx, dy) < threshold) return;

    if (Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) runnerMode.moveLeft();
        else runnerMode.moveRight();
    } else {
        if (dy < 0) runnerMode.jump();
        else runnerMode.slide();
    }
}, { passive: true });

window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
});

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Mobile virtual joystick
const maxStickRadius = 38;

function updateJoystick(clientX, clientY) {
    const rect = joystickEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxStickRadius) {
        dx = (dx / dist) * maxStickRadius;
        dy = (dy / dist) * maxStickRadius;
    }
    joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    mobileInput.x = dx / maxStickRadius;
    mobileInput.z = dy / maxStickRadius;
}

function resetJoystick() {
    mobileInput.x = 0;
    mobileInput.z = 0;
    mobileInput.activePointerId = null;
    joystickKnob.style.transform = 'translate(0px, 0px)';
}

joystickEl.addEventListener('pointerdown', (e) => {
    mobileInput.activePointerId = e.pointerId;
    joystickEl.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
});

joystickEl.addEventListener('pointermove', (e) => {
    if (e.pointerId === mobileInput.activePointerId) {
        updateJoystick(e.clientX, e.clientY);
    }
});

joystickEl.addEventListener('pointerup', resetJoystick);
joystickEl.addEventListener('pointercancel', resetJoystick);

runBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    mobileInput.running = true;
    runBtn.classList.add('active');
});

const stopMobileRun = () => {
    mobileInput.running = false;
    runBtn.classList.remove('active');
};
runBtn.addEventListener('pointerup', stopMobileRun);
runBtn.addEventListener('pointercancel', stopMobileRun);
runBtn.addEventListener('pointerleave', stopMobileRun);

// --- Splash Screen ---
const splashScreen = document.getElementById('splash-screen');
let splashDismissed = false;

function dismissSplash() {
    if (splashDismissed || !splashScreen) return;
    splashDismissed = true;
    splashScreen.classList.add('fade-out');
    setTimeout(() => {
        splashScreen.classList.add('hidden');
    }, 620);
}

if (splashScreen) {
    setTimeout(dismissSplash, 2400);
    splashScreen.addEventListener('click', dismissSplash);
    splashScreen.addEventListener('keydown', (e) => {
        if (e.code === 'Enter' || e.code === 'Space') {
            e.preventDefault();
            dismissSplash();
        }
    });
}

// --- Initialization ---
createEnvironment();
entities.leo = createLeo();
entities.leo.rotation.y = 0.25;
runnerMode = createRunnerMode({
    THREE,
    scene,
    camera,
    leo: entities.leo,
    createBoneMesh,
    spawnParticleBurst,
    playPickupSound,
    playHitSound,
    playDefeatSound,
    showToast
});
fireworksMode = createFireworksMode({
    THREE,
    scene,
    camera,
    playTone,
    showToast,
    onComplete: ({ hits, shots }) => {
        gameState = 'celebrating';
        playVictorySound();
        newyearStats.textContent = `${hits} alvos de frango com caril acertados em ${shots} foguetes! 🦄`;
        overlayNewYear.classList.remove('hidden');
    }
});
updateMenuBestScore();

// --- Main Loop ---
function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);

    if (gardenGroup.visible) {
        updateChimneySmoke(delta);
    }

    if (toastTimer > 0) {
        toastTimer -= delta;
        if (toastTimer <= 0) toastEl.classList.add('hidden');
    }

    if (gameState === 'playing' || gameState === 'celebrating') {
        if (selectedMode === 'fireworks') {
            const state = fireworksMode.update(delta, keys);
            updateFireworksHUD(state);
            renderer.render(scene, camera);
            return;
        }
        if (selectedMode === 'runner') {
            const state = runnerMode.update(delta);
            updateParticles(delta);
            updateRunnerHUD(state);
            if (!state.alive) {
                endRunnerGame(state);
            }
            renderer.render(scene, camera);
            return;
        }

        timeLeft -= delta;
        updateLeo(delta);
        updateRobots(delta);
        updateBonesAndCollisions(delta);
        updateParticles(delta);
        updateHUD();

        if (bonesCollected >= CONFIG.goalBones) {
            endGame(true);
        } else if (lives <= 0 || timeLeft <= 0) {
            endGame(false);
        }
    } else if (gameState === 'menu') {
        const t = performance.now();
        entities.leo.userData.tailPivot.rotation.y = Math.sin(t * 0.006) * 0.35;
        entities.leo.userData.headGroup.rotation.y = Math.sin(t * 0.0012) * 0.2;
        entities.leo.userData.bodyGroup.position.y = 0.86 + Math.sin(t * 0.003) * 0.015;
    }

    if (selectedMode === 'garden' || gameState === 'menu') {
        updateCamera(delta);
    }
    renderer.render(scene, camera);
}

animate();
