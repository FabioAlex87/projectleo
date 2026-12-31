import * as THREE from 'three';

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
        radius: 0.75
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
const toastEl = document.getElementById('toast-message');
const mobileControls = document.getElementById('mobile-controls');

const overlayMenu = document.getElementById('overlay-menu');
const overlayPaused = document.getElementById('overlay-paused');
const overlayResult = document.getElementById('overlay-result');
const resultTitle = document.getElementById('result-title');
const resultSubtitle = document.getElementById('result-subtitle');
const resultScore = document.getElementById('result-score');
const resultBones = document.getElementById('result-bones');
const resultTime = document.getElementById('result-time');
const bestScoreEl = document.getElementById('best-score');
const menuBestScoreEl = document.getElementById('menu-best-score');

const btnStart = document.getElementById('btn-start');
const btnResume = document.getElementById('btn-resume');
const btnRestart = document.getElementById('btn-restart');
const btnRetry = document.getElementById('btn-retry');
const btnMute = document.getElementById('btn-mute');
const btnPause = document.getElementById('btn-pause');
const joystickEl = document.getElementById('joystick');
const joystickKnob = document.getElementById('joystick-knob');
const runBtn = document.getElementById('run-btn');

// --- Game State ---
let gameState = 'menu'; // 'menu' | 'playing' | 'paused' | 'victory' | 'defeat'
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
let menuOrbitAngle = 0;
let toastTimer = 0;
let pendingBoneSpawns = [];
let particles = [];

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
        // Ignore storage errors (e.g. private browsing)
    }
}

function updateMenuBestScore() {
    const best = loadBestScore();
    menuBestScoreEl.textContent = best > 0 ? `Melhor pontuação: ${best}` : '';
}

// --- Three.js Scene Setup ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf59f58);
scene.fog = new THREE.Fog(0xf5a261, 24, 92);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 200);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const hemiLight = new THREE.HemisphereLight(0xffe0b2, 0x3b6e34, 0.85);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffcb7d, 1.35);
sunLight.position.set(18, 28, 16);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 1024;
sunLight.shadow.mapSize.height = 1024;
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 90;
sunLight.shadow.camera.left = -36;
sunLight.shadow.camera.right = 36;
sunLight.shadow.camera.top = 30;
sunLight.shadow.camera.bottom = -30;
scene.add(sunLight);

const clock = new THREE.Clock();

// --- Entities ---
const entities = {
    leo: null,
    robots: [],
    bones: [],
    goldBone: null,
    obstacles: [] // { mesh, x, z, radius }
};

function createLeo() {
    const group = new THREE.Group();

    const furMat = new THREE.MeshStandardMaterial({ color: 0xa05a2c, roughness: 0.8 });
    const darkFurMat = new THREE.MeshStandardMaterial({ color: 0x6f3b19, roughness: 0.85 });
    const snoutMat = new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.8 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xd63031, roughness: 0.5 });
    const tagMat = new THREE.MeshStandardMaterial({ color: 0xf1c40f, metalness: 0.6, roughness: 0.3 });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.3 });

    // Body
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.72, 1.45), furMat);
    body.position.set(0, 0.72, 0);
    body.castShadow = true;
    group.add(body);

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 0.74), furMat);
    head.position.set(0, 1.2, 0.68);
    head.castShadow = true;
    group.add(head);

    // Snout & nose
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.36), snoutMat);
    snout.position.set(0, 1.07, 1.12);
    snout.castShadow = true;
    group.add(snout);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.1), blackMat);
    nose.position.set(0, 1.14, 1.3);
    group.add(nose);

    // Eyes
    const eyeGeo = new THREE.SphereGeometry(0.065, 8, 8);
    const leftEye = new THREE.Mesh(eyeGeo, blackMat);
    leftEye.position.set(0.2, 1.28, 1.03);
    const rightEye = leftEye.clone();
    rightEye.position.x = -0.2;
    group.add(leftEye, rightEye);

    // Ears
    const earGeo = new THREE.BoxGeometry(0.18, 0.38, 0.24);
    const leftEar = new THREE.Mesh(earGeo, darkFurMat);
    leftEar.position.set(0.42, 1.24, 0.58);
    leftEar.rotation.z = -0.25;
    leftEar.castShadow = true;
    const rightEar = new THREE.Mesh(earGeo, darkFurMat);
    rightEar.position.set(-0.42, 1.24, 0.58);
    rightEar.rotation.z = 0.25;
    rightEar.castShadow = true;
    group.add(leftEar, rightEar);

    // Collar & tag
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.08, 8, 18), collarMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.92, 0.52);
    group.add(collar);

    const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12), tagMat);
    tag.rotation.x = Math.PI / 2;
    tag.position.set(0, 0.78, 0.88);
    group.add(tag);

    // Tail
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.9, -0.72);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.72), darkFurMat);
    tail.position.set(0, 0.12, -0.28);
    tail.rotation.x = 0.45;
    tail.castShadow = true;
    tailPivot.add(tail);
    group.add(tailPivot);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.24, 0.46, 0.24);
    const legPositions = [
        [0.32, 0.23, 0.46],
        [-0.32, 0.23, 0.46],
        [0.32, 0.23, -0.46],
        [-0.32, 0.23, -0.46]
    ];
    const legs = legPositions.map(([x, y, z]) => {
        const leg = new THREE.Mesh(legGeo, darkFurMat);
        leg.position.set(x, y, z);
        leg.castShadow = true;
        group.add(leg);
        return leg;
    });

    // Save original colors so hit flash restores every part properly
    const materialCopies = [];
    group.traverse((child) => {
        if (child.isMesh && child.material && child.material.color) {
            materialCopies.push({ mat: child.material, color: child.material.color.getHex() });
        }
    });

    group.userData = {
        tailPivot,
        legs,
        originalColors: materialCopies
    };

    group.position.set(0, 0, 5);
    scene.add(group);
    return group;
}

function createRobot(spawnX, spawnZ) {
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2f3640, metalness: 0.55, roughness: 0.35 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x718093, metalness: 0.6, roughness: 0.3 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

    const chassis = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.76, 0.38, 20), bodyMat);
    chassis.position.y = 0.24;
    chassis.castShadow = true;
    group.add(chassis);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), trimMat);
    dome.position.y = 0.42;
    dome.castShadow = true;
    group.add(dome);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), eyeMat);
    eye.position.set(0, 0.5, 0.34);
    group.add(eye);

    const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.82, 0.96, 24),
        new THREE.MeshBasicMaterial({ color: 0xff3b30, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    group.add(ring);

    group.position.set(spawnX, 0, spawnZ);
    scene.add(group);

    return {
        mesh: group,
        eye,
        ring,
        speed: CONFIG.robots.initialSpeed,
        strafeDir: Math.random() < 0.5 ? 1 : -1
    };
}

function createBoneMesh(isGold = false) {
    const group = new THREE.Group();
    const color = isGold ? 0xffd700 : 0xf5f1e6;
    const emissive = isGold ? 0xc28a00 : 0x222218;
    const mat = new THREE.MeshStandardMaterial({
        color,
        emissive,
        emissiveIntensity: isGold ? 0.55 : 0.12,
        roughness: isGold ? 0.25 : 0.55,
        metalness: isGold ? 0.65 : 0.05
    });

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.85, 10), mat);
    core.rotation.z = Math.PI / 2;
    core.castShadow = true;
    group.add(core);

    const knobGeo = new THREE.SphereGeometry(0.16, 10, 10);
    const offsets = [
        [0.44, 0, 0.11],
        [0.44, 0, -0.11],
        [-0.44, 0, 0.11],
        [-0.44, 0, -0.11]
    ];
    offsets.forEach(([x, y, z]) => {
        const knob = new THREE.Mesh(knobGeo, mat);
        knob.position.set(x, y, z);
        knob.castShadow = true;
        group.add(knob);
    });

    const glowRing = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.72, 24),
        new THREE.MeshBasicMaterial({
            color: isGold ? 0xffd700 : 0xffffff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: isGold ? 0.65 : 0.3
        })
    );
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.y = -0.45;
    group.add(glowRing);

    const scale = isGold ? 1.25 : 1.0;
    group.scale.setScalar(scale);

    return group;
}

function createEnvironment() {
    // Ground
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(CONFIG.arena.width + 24, CONFIG.arena.depth + 24),
        new THREE.MeshStandardMaterial({ color: 0x3b7a36, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Subtle grass patches
    const patchMat = new THREE.MeshStandardMaterial({ color: 0x326b2d, roughness: 1 });
    for (let i = 0; i < 18; i++) {
        const patch = new THREE.Mesh(new THREE.CircleGeometry(1.8 + Math.random() * 2.5, 16), patchMat);
        patch.rotation.x = -Math.PI / 2;
        patch.position.set(
            (Math.random() - 0.5) * (CONFIG.arena.width - 8),
            0.01,
            (Math.random() - 0.5) * (CONFIG.arena.depth - 8)
        );
        patch.receiveShadow = true;
        scene.add(patch);
    }

    // Wooden fence around playable perimeter
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 });
    const halfW = CONFIG.arena.width / 2;
    const halfD = CONFIG.arena.depth / 2;

    const addFenceRail = (w, h, d, x, y, z) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fenceMat);
        rail.position.set(x, y, z);
        rail.castShadow = true;
        rail.receiveShadow = true;
        scene.add(rail);
    };

    // North & South rails
    addFenceRail(CONFIG.arena.width + 0.6, 0.25, 0.22, 0, 1.15, -halfD);
    addFenceRail(CONFIG.arena.width + 0.6, 0.25, 0.22, 0, 0.55, -halfD);
    addFenceRail(CONFIG.arena.width + 0.6, 0.25, 0.22, 0, 1.15, halfD);
    addFenceRail(CONFIG.arena.width + 0.6, 0.25, 0.22, 0, 0.55, halfD);
    // West & East rails
    addFenceRail(0.22, 0.25, CONFIG.arena.depth + 0.6, -halfW, 1.15, 0);
    addFenceRail(0.22, 0.25, CONFIG.arena.depth + 0.6, -halfW, 0.55, 0);
    addFenceRail(0.22, 0.25, CONFIG.arena.depth + 0.6, halfW, 1.15, 0);
    addFenceRail(0.22, 0.25, CONFIG.arena.depth + 0.6, halfW, 0.55, 0);

    // Fence posts
    const postGeo = new THREE.BoxGeometry(0.36, 1.65, 0.36);
    for (let x = -halfW; x <= halfW; x += 6) {
        const p1 = new THREE.Mesh(postGeo, fenceMat);
        p1.position.set(x, 0.82, -halfD);
        p1.castShadow = true;
        const p2 = p1.clone();
        p2.position.z = halfD;
        scene.add(p1, p2);
    }
    for (let z = -halfD + 6; z <= halfD - 6; z += 6) {
        const p1 = new THREE.Mesh(postGeo, fenceMat);
        p1.position.set(-halfW, 0.82, z);
        p1.castShadow = true;
        const p2 = p1.clone();
        p2.position.x = halfW;
        scene.add(p1, p2);
    }

    // House (fixed position in top-left corner of the garden)
    const houseX = -20;
    const houseZ = -12;
    const house = new THREE.Group();
    const wall = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 5.2, 6.2),
        new THREE.MeshStandardMaterial({ color: 0xefe3d0, roughness: 0.85 })
    );
    wall.position.y = 2.6;
    wall.castShadow = true;
    wall.receiveShadow = true;
    house.add(wall);

    const roof = new THREE.Mesh(
        new THREE.ConeGeometry(6.2, 3.6, 4),
        new THREE.MeshStandardMaterial({ color: 0xa04028, roughness: 0.75 })
    );
    roof.position.y = 7.0;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    house.add(roof);

    const door = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 2.4, 0.2),
        new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.8 })
    );
    door.position.set(0, 1.2, 3.12);
    house.add(door);

    const windowMat = new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xffb703,
        emissiveIntensity: 0.65
    });
    const win1 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 0.16), windowMat);
    win1.position.set(-2.0, 3.0, 3.12);
    const win2 = win1.clone();
    win2.position.x = 2.0;
    house.add(win1, win2);

    const chimney = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 2.2, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x7a4a3a, roughness: 0.9 })
    );
    chimney.position.set(1.8, 7.2, -1.0);
    chimney.castShadow = true;
    house.add(chimney);

    house.position.set(houseX, 0, houseZ);
    scene.add(house);
    entities.obstacles.push({ mesh: house, x: houseX, z: houseZ, radius: 4.9 });

    // Stone path from house
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xbcb3a4, roughness: 0.9 });
    for (let i = 0; i < 6; i++) {
        const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.82, 0.08, 9), stoneMat);
        stone.position.set(houseX + i * 0.9, 0.04, houseZ + 4.4 + i * 1.45);
        stone.receiveShadow = true;
        scene.add(stone);
    }

    // Fixed-ish trees placed cleanly around the yard for great gameplay sightlines
    const treePositions = [
        [-10, -14], [4, -15], [17, -14], [24, -4],
        [22, 10], [10, 14], [-6, 15], [-21, 8],
        [11, -3], [-8, -1]
    ];
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.95 });
    const leafShades = [0x1f6e2b, 0x2c7d32, 0x3b8c3b];

    treePositions.forEach(([tx, tz], idx) => {
        const tree = new THREE.Group();
        const scale = 0.88 + (idx % 3) * 0.14;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.5, 3.0, 8), trunkMat);
        trunk.position.y = 1.5;
        trunk.castShadow = true;
        tree.add(trunk);

        const foliageMat = new THREE.MeshStandardMaterial({
            color: leafShades[idx % leafShades.length],
            roughness: 0.85
        });
        const crown = new THREE.Mesh(new THREE.SphereGeometry(1.75, 10, 10), foliageMat);
        crown.position.y = 3.6;
        crown.castShadow = true;
        tree.add(crown);

        const crownTop = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 10), foliageMat);
        crownTop.position.set(0.35, 4.7, 0.15);
        crownTop.castShadow = true;
        tree.add(crownTop);

        tree.position.set(tx, 0, tz);
        tree.scale.setScalar(scale);
        scene.add(tree);
        entities.obstacles.push({ mesh: tree, x: tx, z: tz, radius: 1.2 * scale });
    });

    // Decorative flowers (non-blocking)
    const flowerColors = [0xff6b6b, 0xffd166, 0xffe5ec, 0x9b5de5];
    for (let i = 0; i < 30; i++) {
        const flower = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 6, 6),
            new THREE.MeshBasicMaterial({ color: flowerColors[i % flowerColors.length] })
        );
        flower.position.set(
            (Math.random() - 0.5) * (CONFIG.arena.width - 6),
            0.18,
            (Math.random() - 0.5) * (CONFIG.arena.depth - 6)
        );
        scene.add(flower);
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
        mat.color.setHex(active ? 0xff4d4d : color);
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

function startGame() {
    ensureAudio();
    resetGame();
    gameState = 'playing';
    overlayMenu.classList.add('hidden');
    overlayPaused.classList.add('hidden');
    overlayResult.classList.add('hidden');
    hud.classList.remove('hidden');
    mobileControls.classList.remove('hidden');
    clock.getDelta();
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

    if (moving) {
        entities.leo.position.x += moveX * currentSpeed * delta;
        entities.leo.position.z += moveZ * currentSpeed * delta;
        resolveArenaAndObstacles(entities.leo.position, CONFIG.leo.radius);

        // Shortest-angle smooth turn
        const targetAngle = Math.atan2(moveX, moveZ);
        let angleDiff = targetAngle - entities.leo.rotation.y;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        entities.leo.rotation.y += angleDiff * Math.min(1, delta * 12);

        walkAnimTime += delta * (isRunning ? 16 : 10);
        const swing = Math.sin(walkAnimTime) * 0.55;
        const [fl, fr, bl, br] = entities.leo.userData.legs;
        fl.rotation.x = swing;
        br.rotation.x = swing;
        fr.rotation.x = -swing;
        bl.rotation.x = -swing;
        entities.leo.position.y = Math.abs(Math.sin(walkAnimTime)) * 0.1;
    } else {
        entities.leo.userData.legs.forEach((leg) => {
            leg.rotation.x *= 0.8;
        });
        entities.leo.position.y = 0;
    }

    // Always wag tail slightly (faster when running or moving)
    entities.leo.userData.tailPivot.rotation.y = Math.sin(performance.now() * (moving ? 0.018 : 0.008)) * 0.45;

    // Hit flash & invulnerability blink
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
                // Slide perpendicular around obstacle so the robot never gets stuck
                const perp = new THREE.Vector3(-toLeo.z * robot.strafeDir, 0, toLeo.x * robot.strafeDir);
                pos.add(perp.multiplyScalar(robot.speed * delta * 0.95));
            } else {
                pos.copy(candidate);
            }

            resolveArenaAndObstacles(pos, CONFIG.robots.radius);
            robot.mesh.lookAt(entities.leo.position.x, 0, entities.leo.position.z);
        }

        // Subtle sensor pulse
        const pulse = 0.4 + Math.sin(performance.now() * 0.01) * 0.25;
        robot.ring.material.opacity = pulse;
    });
}

function updateBonesAndCollisions(delta) {
    const nowSec = performance.now() * 0.001;

    // Combo expiration
    if (combo > 1) {
        comboTimer -= delta;
        if (comboTimer <= 0) {
            combo = 1;
            comboTimer = 0;
        }
    }

    // Pending regular bone respawns
    for (let i = pendingBoneSpawns.length - 1; i >= 0; i--) {
        pendingBoneSpawns[i] -= delta;
        if (pendingBoneSpawns[i] <= 0) {
            pendingBoneSpawns.splice(i, 1);
            spawnRegularBone();
        }
    }

    // Gold bone spawn timer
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

    // Regular bones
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

    // Spawn 2nd robot at threshold
    if (!secondRobotSpawned && bonesCollected >= CONFIG.robots.spawnAfterBones) {
        secondRobotSpawned = true;
        spawnRobotAtSafeSpot();
        showToast('Atenção! Chegou outro robô!', 2.4);
    }

    // Robot collisions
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

                // Gentle knockback away from robot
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
        menuOrbitAngle += delta * 0.16;
        const r = 24;
        camera.position.set(Math.sin(menuOrbitAngle) * r, 13.5, Math.cos(menuOrbitAngle) * r);
        camera.lookAt(0, 1.5, 0);
        return;
    }

    const desiredPos = new THREE.Vector3(
        entities.leo.position.x,
        entities.leo.position.y + 12.5,
        entities.leo.position.z + 13.5
    );
    camera.position.lerp(desiredPos, Math.min(1, delta * 6));
    camera.lookAt(entities.leo.position.x, entities.leo.position.y + 1.0, entities.leo.position.z - 0.5);
}

// --- Event Listeners ---
btnStart.addEventListener('click', startGame);
btnResume.addEventListener('click', togglePause);
btnRestart.addEventListener('click', startGame);
btnRetry.addEventListener('click', startGame);
btnPause.addEventListener('click', togglePause);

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
    if (e.code === 'Space' && (gameState === 'playing' || gameState === 'paused')) {
        togglePause();
    } else if (e.code === 'KeyR' && gameState !== 'menu') {
        startGame();
    } else if (e.code === 'Enter' && gameState === 'menu') {
        startGame();
    }
});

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

// --- Initialization ---
createEnvironment();
entities.leo = createLeo();
updateMenuBestScore();

// --- Main Loop ---
function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);

    if (gameState === 'playing') {
        timeLeft -= delta;

        if (toastTimer > 0) {
            toastTimer -= delta;
            if (toastTimer <= 0) toastEl.classList.add('hidden');
        }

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
        // Gentle tail wag on title screen
        entities.leo.userData.tailPivot.rotation.y = Math.sin(performance.now() * 0.006) * 0.35;
    }

    updateCamera(delta);
    renderer.render(scene, camera);
}

animate();
