const LANE_WIDTH = 3.2;
const LANES = [-LANE_WIDTH, 0, LANE_WIDTH];
const TRAIN_HEIGHT = 2.65;
const TRAIN_WIDTH = 2.45;
const GRAVITY = 42;
const JUMP_VELOCITY = 15.8;
const FAST_FALL_VELOCITY = -24;
const BASE_SPEED = 18;
const MAX_SPEED = 36;
const SPEED_ACCEL = 0.28;
const SEGMENT_LENGTH = 28;
const VISIBLE_SEGMENTS = 6;

const RUNNER_STORAGE_KEY = 'leo_runner_best_score';

function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

function createGravelTexture(THREE) {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#5c5852';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3200; i++) {
        const x = Math.random() * 256;
        const y = Math.random() * 256;
        const s = 1 + Math.random() * 3.5;
        const shade = Math.floor(60 + Math.random() * 75);
        ctx.fillStyle = `rgb(${shade + 4},${shade + 1},${shade - 3})`;
        ctx.fillRect(x, y, s, s);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 6);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function createTrainSideTexture(THREE, bodyHex, stripeHex, accentHex) {
    const c = makeCanvas(512, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = bodyHex;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle metallic horizontal sheen
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(255,255,255,0.18)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Side stripe
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 152, 512, 28);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 180, 512, 10);

    // Warm sunset-lit passenger windows
    for (let i = 0; i < 4; i++) {
        const x = 36 + i * 116;
        ctx.fillStyle = '#1f2833';
        ctx.fillRect(x - 4, 52, 84, 72);
        const wGrad = ctx.createLinearGradient(x, 56, x, 120);
        wGrad.addColorStop(0, '#ffe4a8');
        wGrad.addColorStop(1, '#f5a852');
        ctx.fillStyle = wGrad;
        ctx.fillRect(x, 56, 76, 64);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(x + 6, 60, 12, 56);
    }

    // Corrugated lower skirt
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 200; y < 252; y += 8) {
        ctx.fillRect(0, y, 512, 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

export function loadRunnerBestScore() {
    try {
        return Number(localStorage.getItem(RUNNER_STORAGE_KEY)) || 0;
    } catch {
        return 0;
    }
}

export function saveRunnerBestScore(value) {
    try {
        localStorage.setItem(RUNNER_STORAGE_KEY, String(value));
    } catch {
        // Ignore storage errors
    }
}

export function createRunnerMode(deps) {
    const {
        THREE,
        scene,
        camera,
        leo,
        createBoneMesh,
        spawnParticleBurst,
        playPickupSound,
        playHitSound,
        playDefeatSound,
        showToast
    } = deps;

    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);

    // Shared runner materials
    const gravelTex = createGravelTexture(THREE);
    const gravelMat = new THREE.MeshStandardMaterial({ map: gravelTex, roughness: 0.96 });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x3f7031, roughness: 0.95 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa5b1, metalness: 0.85, roughness: 0.25 });
    const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x4b3220, roughness: 0.92 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3d4852, metalness: 0.6, roughness: 0.4 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4e2a, roughness: 0.86 });
    const warnYellowMat = new THREE.MeshStandardMaterial({ color: 0xf4b41a, roughness: 0.45 });
    const warnRedMat = new THREE.MeshStandardMaterial({ color: 0xd63031, roughness: 0.45 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, metalness: 0.5, roughness: 0.5 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x4d565e, metalness: 0.45, roughness: 0.55 });
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff5c0 });
    const taillightMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x523724, roughness: 0.96 });
    const treeLeafMat = new THREE.MeshStandardMaterial({ color: 0x2d6d30, roughness: 0.88 });

    // Classic Portuguese CP-inspired + vibrant freight train liveries
    const trainLiveries = [
        createTrainSideTexture(THREE, '#d5dce3', '#0055a4', '#d63031'), // Silver/Blue/Red
        createTrainSideTexture(THREE, '#2e5c5a', '#f1c40f', '#e67e22'), // Teal/Gold
        createTrainSideTexture(THREE, '#8e3b2e', '#f5e6cc', '#d63031')  // Terracotta/Cream
    ];

    // --- Track Segments (scrolling infinitely) ---
    const segments = [];

    function buildSegment(zPos) {
        const seg = new THREE.Group();
        seg.position.z = zPos;

        // Gravel ballast bed
        const ballast = new THREE.Mesh(
            new THREE.PlaneGeometry(LANE_WIDTH * 3 + 2.8, SEGMENT_LENGTH + 0.1),
            gravelMat
        );
        ballast.rotation.x = -Math.PI / 2;
        ballast.position.y = 0.01;
        ballast.receiveShadow = true;
        seg.add(ballast);

        // Countryside grass embankments on left & right
        [-1, 1].forEach((side) => {
            const bank = new THREE.Mesh(
                new THREE.PlaneGeometry(42, SEGMENT_LENGTH + 0.1),
                grassMat
            );
            bank.rotation.x = -Math.PI / 2;
            bank.position.set(side * (LANE_WIDTH * 1.5 + 22.4), 0, 0);
            bank.receiveShadow = true;
            seg.add(bank);

            // Trees along embankments
            for (let i = 0; i < 2; i++) {
                const tree = new THREE.Group();
                const tx = side * (LANE_WIDTH * 1.5 + 4.8 + Math.random() * 8.5);
                const tz = (Math.random() - 0.5) * (SEGMENT_LENGTH - 4);
                const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.46, 3.2, 8), treeTrunkMat);
                trunk.position.y = 1.6;
                trunk.castShadow = true;
                const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.85, 1), treeLeafMat);
                crown.position.y = 4.0;
                crown.scale.set(1.05, 0.9, 1.05);
                crown.castShadow = true;
                tree.add(trunk, crown);
                tree.position.set(tx, 0, tz);
                tree.scale.setScalar(0.85 + Math.random() * 0.4);
                seg.add(tree);
            }
        });

        // 3 railway tracks (rails + sleepers)
        const railGeo = new THREE.BoxGeometry(0.11, 0.12, SEGMENT_LENGTH + 0.1);
        const sleeperGeo = new THREE.BoxGeometry(2.35, 0.07, 0.26);

        LANES.forEach((lx) => {
            [-0.78, 0.78].forEach((offset) => {
                const rail = new THREE.Mesh(railGeo, railMat);
                rail.position.set(lx + offset, 0.08, 0);
                rail.receiveShadow = true;
                seg.add(rail);
            });
            for (let sz = -SEGMENT_LENGTH / 2 + 1; sz < SEGMENT_LENGTH / 2; sz += 1.75) {
                const sleeper = new THREE.Mesh(sleeperGeo, sleeperMat);
                sleeper.position.set(lx, 0.035, sz);
                sleeper.receiveShadow = true;
                seg.add(sleeper);
            }
        });

        // Overhead catenary poles & wire frame
        const poleLeft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.2, 0.22), poleMat);
        poleLeft.position.set(-LANE_WIDTH * 1.5 - 1.6, 3.1, 0);
        poleLeft.castShadow = true;
        const poleRight = poleLeft.clone();
        poleRight.position.x = LANE_WIDTH * 1.5 + 1.6;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(LANE_WIDTH * 3 + 3.6, 0.18, 0.18), poleMat);
        beam.position.set(0, 6.0, 0);
        seg.add(poleLeft, poleRight, beam);

        group.add(seg);
        return seg;
    }

    for (let i = 0; i < VISIBLE_SEGMENTS; i++) {
        segments.push(buildSegment(10 - i * SEGMENT_LENGTH));
    }

    // --- State ---
    let active = false;
    let laneIndex = 1; // 0 = left, 1 = center, 2 = right
    let targetX = LANES[1];
    let leoY = 0;
    let velY = 0;
    let grounded = true;
    let slideTimer = 0;
    let speed = BASE_SPEED;
    let distance = 0;
    let bonesCollected = 0;
    let score = 0;
    let lives = 3;
    let combo = 1;
    let comboTimer = 0;
    let invulnTimer = 0;
    let hitFlashTimer = 0;
    let shakeTimer = 0;
    let animTime = 0;
    let spawnCooldown = 1.1;
    let waveCount = 0;

    let obstacles = []; // { type, lane, mesh, length, height, speedOffset, hasRamp, rampLen }
    let coins = [];     // { mesh, lane, y, isGold, phase }

    // --- Entity Builders ---
    function createTrainCarriage(length, liveryIdx, hasRamp = false, isMoving = false) {
        const car = new THREE.Group();
        const sideTex = trainLiveries[liveryIdx % trainLiveries.length];
        const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.42, metalness: 0.25 });
        const endMat = new THREE.MeshStandardMaterial({ color: 0x3b444d, roughness: 0.5, metalness: 0.35 });

        const bodyGeo = new THREE.BoxGeometry(TRAIN_WIDTH, TRAIN_HEIGHT - 0.35, length);
        const materials = [sideMat, sideMat, roofMat, endMat, endMat, endMat];
        const body = new THREE.Mesh(bodyGeo, materials);
        body.position.y = 0.35 + (TRAIN_HEIGHT - 0.35) / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        car.add(body);

        // Roof edge lip / AC pods
        const podGeo = new THREE.BoxGeometry(1.3, 0.22, 1.8);
        const pod1 = new THREE.Mesh(podGeo, poleMat);
        pod1.position.set(0, TRAIN_HEIGHT + 0.1, length * 0.24);
        const pod2 = pod1.clone();
        pod2.position.z = -length * 0.24;
        car.add(pod1, pod2);

        // Front headlights (facing Leo at +Z) if oncoming moving train, else tail lights
        const lightMat = isMoving ? headlightMat : taillightMat;
        [-0.76, 0.76].forEach((lx) => {
            const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), lightMat);
            lamp.position.set(lx, 1.05, length / 2 + 0.04);
            car.add(lamp);
        });

        // Bogies / wheels
        const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.18, 12);
        wheelGeo.rotateZ(Math.PI / 2);
        const numBogies = Math.max(2, Math.floor(length / 5));
        for (let i = 0; i < numBogies; i++) {
            const wz = -length / 2 + 1.8 + (i / (numBogies - 1)) * (length - 3.6);
            [-1.08, 1.08].forEach((wx) => {
                const w = new THREE.Mesh(wheelGeo, wheelMat);
                w.position.set(wx, 0.32, wz);
                car.add(w);
            });
        }

        // Optional wooden/steel jump ramp at front (+Z) so Leo can run onto the roof!
        let rampLen = 0;
        if (hasRamp) {
            rampLen = 4.6;
            const rampGeo = new THREE.BoxGeometry(TRAIN_WIDTH - 0.12, 0.22, Math.hypot(rampLen, TRAIN_HEIGHT));
            const ramp = new THREE.Mesh(rampGeo, warnYellowMat);
            const angle = Math.atan2(TRAIN_HEIGHT, rampLen);
            ramp.rotation.x = angle;
            ramp.position.set(0, TRAIN_HEIGHT / 2 - 0.06, length / 2 + rampLen / 2);
            ramp.castShadow = true;
            ramp.receiveShadow = true;
            car.add(ramp);
        }

        return { mesh: car, rampLen };
    }

    function createLowBarrier() {
        const b = new THREE.Group();
        const postGeo = new THREE.BoxGeometry(0.16, 1.15, 0.16);
        [-1.05, 1.05].forEach((px) => {
            const p = new THREE.Mesh(postGeo, poleMat);
            p.position.set(px, 0.575, 0);
            p.castShadow = true;
            b.add(p);
        });
        const plank = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.48, 0.18), warnRedMat);
        plank.position.set(0, 0.78, 0);
        plank.castShadow = true;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.14, 0.2), warnYellowMat);
        stripe.position.set(0, 0.78, 0);
        b.add(plank, stripe);
        return b;
    }

    function createOverheadBarrier() {
        const b = new THREE.Group();
        const postGeo = new THREE.BoxGeometry(0.18, 2.75, 0.18);
        [-1.15, 1.15].forEach((px) => {
            const p = new THREE.Mesh(postGeo, poleMat);
            p.position.set(px, 1.375, 0);
            p.castShadow = true;
            b.add(p);
        });
        const board = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.25, 0.24), warnYellowMat);
        board.position.set(0, 2.02, 0);
        board.castShadow = true;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.57, 0.26, 0.26), warnRedMat);
        stripe.position.set(0, 1.54, 0);
        b.add(board, stripe);
        return b;
    }

    function addBoneTrail(lane, startZ, count, spacing, yBase = 0.75, arcHeight = 0, isGoldLast = false) {
        for (let i = 0; i < count; i++) {
            const isGold = isGoldLast && i === count - 1;
            const mesh = createBoneMesh(isGold);
            const t = count > 1 ? i / (count - 1) : 0;
            const y = yBase + Math.sin(t * Math.PI) * arcHeight;
            mesh.position.set(LANES[lane], y, startZ - i * spacing);
            mesh.scale.setScalar(isGold ? 1.15 : 0.88);
            group.add(mesh);
            coins.push({ mesh, lane, y, isGold, phase: i * 0.6 });
        }
    }

    function spawnWave() {
        waveCount++;
        const spawnZ = -120;
        const livery = waveCount % trainLiveries.length;

        // Shuffle lane order so every wave has at least 1 clear/navigable path
        const order = [0, 1, 2].sort(() => Math.random() - 0.5);
        const primaryLane = order[0];
        const secondaryLane = order[1];
        const openLane = order[2];

        const pattern = Math.random();

        if (pattern < 0.34) {
            // Moving oncoming train in 1 lane + ramp carriage in another + bones on open lane
            const len1 = 12;
            const t1 = createTrainCarriage(len1, livery, false, true);
            t1.mesh.position.set(LANES[primaryLane], 0, spawnZ);
            group.add(t1.mesh);
            obstacles.push({
                type: 'train',
                lane: primaryLane,
                mesh: t1.mesh,
                length: len1,
                height: TRAIN_HEIGHT,
                speedOffset: 10 + Math.random() * 6,
                hasRamp: false,
                rampLen: 0
            });

            // Ramp carriage you can jump/run onto for bonus bones!
            const len2 = 13;
            const t2 = createTrainCarriage(len2, livery + 1, true, false);
            t2.mesh.position.set(LANES[secondaryLane], 0, spawnZ - 6);
            group.add(t2.mesh);
            obstacles.push({
                type: 'train',
                lane: secondaryLane,
                mesh: t2.mesh,
                length: len2,
                height: TRAIN_HEIGHT,
                speedOffset: 0,
                hasRamp: true,
                rampLen: t2.rampLen
            });
            addBoneTrail(secondaryLane, spawnZ - 2, 5, 2.5, TRAIN_HEIGHT + 0.85, 0, true);

            addBoneTrail(openLane, spawnZ + 4, 4, 2.6, 0.78, 0, false);
        } else if (pattern < 0.68) {
            // Two jumpable low barriers + optional bone arcs over them!
            const b1 = createLowBarrier();
            b1.position.set(LANES[primaryLane], 0, spawnZ);
            group.add(b1);
            obstacles.push({
                type: 'low_barrier',
                lane: primaryLane,
                mesh: b1,
                length: 0.7,
                height: 1.05,
                speedOffset: 0,
                hasRamp: false,
                rampLen: 0
            });
            addBoneTrail(primaryLane, spawnZ + 4.5, 5, 2.25, 0.8, 2.35, false);

            const b2 = createOverheadBarrier();
            b2.position.set(LANES[secondaryLane], 0, spawnZ);
            group.add(b2);
            obstacles.push({
                type: 'high_barrier',
                lane: secondaryLane,
                mesh: b2,
                length: 0.65,
                height: 2.6,
                speedOffset: 0,
                hasRamp: false,
                rampLen: 0
            });

            // Moving train slightly further back on open lane after barriers
            if (waveCount > 2) {
                const tLen = 11;
                const t = createTrainCarriage(tLen, livery + 2, false, true);
                t.mesh.position.set(LANES[openLane], 0, spawnZ - 14);
                group.add(t.mesh);
                obstacles.push({
                    type: 'train',
                    lane: openLane,
                    mesh: t.mesh,
                    length: tLen,
                    height: TRAIN_HEIGHT,
                    speedOffset: 9,
                    hasRamp: false,
                    rampLen: 0
                });
            }
        } else {
            // Two side-by-side moving/stationary trains with a clear center or side escape lane
            [primaryLane, secondaryLane].forEach((ln, idx) => {
                const len = 12 + idx * 2;
                const moving = idx === 0;
                const hasRamp = !moving;
                const t = createTrainCarriage(len, livery + idx, hasRamp, moving);
                t.mesh.position.set(LANES[ln], 0, spawnZ - idx * 4);
                group.add(t.mesh);
                obstacles.push({
                    type: 'train',
                    lane: ln,
                    mesh: t.mesh,
                    length: len,
                    height: TRAIN_HEIGHT,
                    speedOffset: moving ? 8 + Math.random() * 5 : 0,
                    hasRamp,
                    rampLen: t.rampLen
                });
                if (hasRamp) {
                    addBoneTrail(ln, spawnZ - 0.5, 5, 2.5, TRAIN_HEIGHT + 0.85, 0, true);
                }
            });
            addBoneTrail(openLane, spawnZ + 3, 4, 2.6, 0.78, 0, false);
        }

        spawnCooldown = Math.max(0.95, 1.85 - (speed - BASE_SPEED) * 0.045);
    }

    function clearEntities() {
        obstacles.forEach((o) => group.remove(o.mesh));
        obstacles = [];
        coins.forEach((c) => group.remove(c.mesh));
        coins = [];
    }

    function setLeoFlash(on) {
        leo.userData.originalColors.forEach(({ mat, color }) => {
            mat.color.setHex(on ? 0xff6b6b : color);
        });
    }

    function reset() {
        clearEntities();
        laneIndex = 1;
        targetX = LANES[1];
        leoY = 0;
        velY = 0;
        grounded = true;
        slideTimer = 0;
        speed = BASE_SPEED;
        distance = 0;
        bonesCollected = 0;
        score = 0;
        lives = 3;
        combo = 1;
        comboTimer = 0;
        invulnTimer = 0;
        hitFlashTimer = 0;
        shakeTimer = 0;
        animTime = 0;
        spawnCooldown = 0.75;
        waveCount = 0;

        leo.position.set(0, 0, 0);
        leo.rotation.set(0, Math.PI, 0); // Facing away down the tracks (-Z)
        leo.scale.set(1, 1, 1);
        leo.visible = true;
        setLeoFlash(false);

        // Give an inviting initial trail of bones right ahead
        addBoneTrail(1, -12, 5, 2.8, 0.78, 0, false);
    }

    function start() {
        active = true;
        group.visible = true;
        reset();
    }

    function stop() {
        active = false;
        group.visible = false;
        leo.scale.set(1, 1, 1);
        leo.visible = true;
        setLeoFlash(false);
    }

    function moveLeft() {
        if (!active) return;
        laneIndex = Math.max(0, laneIndex - 1);
        targetX = LANES[laneIndex];
    }

    function moveRight() {
        if (!active) return;
        laneIndex = Math.min(2, laneIndex + 1);
        targetX = LANES[laneIndex];
    }

    function jump() {
        if (!active) return;
        if (grounded) {
            velY = JUMP_VELOCITY;
            grounded = false;
            slideTimer = 0;
            spawnParticleBurst(leo.position, 0xd9cbb6, 6);
        }
    }

    function slide() {
        if (!active) return;
        if (!grounded) {
            velY = Math.min(velY, FAST_FALL_VELOCITY);
        }
        slideTimer = 0.65;
    }

    function update(delta) {
        if (!active) return { alive: true, score, bonesCollected, distance, lives, combo, speed };

        speed = Math.min(MAX_SPEED, speed + SPEED_ACCEL * delta);
        distance += speed * delta;
        score = Math.floor(distance * 0.4) + bonesCollected * 5;

        if (combo > 1) {
            comboTimer -= delta;
            if (comboTimer <= 0) {
                combo = 1;
                comboTimer = 0;
            }
        }

        // Scroll railway segments
        segments.forEach((seg) => {
            seg.position.z += speed * delta;
            if (seg.position.z > SEGMENT_LENGTH) {
                seg.position.z -= VISIBLE_SEGMENTS * SEGMENT_LENGTH;
            }
        });

        // Smooth lane switching
        const prevX = leo.position.x;
        leo.position.x += (targetX - leo.position.x) * Math.min(1, delta * 15);
        const bank = (prevX - leo.position.x) * 2.2;

        // Vertical physics & train roof / ramp support
        let supportY = 0;
        const leoZ = leo.position.z;

        for (let i = obstacles.length - 1; i >= 0; i--) {
            const obs = obstacles[i];
            const moveSpd = speed + obs.speedOffset;
            obs.mesh.position.z += moveSpd * delta;

            if (obs.mesh.position.z > 24) {
                group.remove(obs.mesh);
                obstacles.splice(i, 1);
                continue;
            }

            const sameLane = Math.abs(leo.position.x - obs.mesh.position.x) < TRAIN_WIDTH * 0.46;
            if (!sameLane) continue;

            const halfL = obs.length / 2;
            const frontZ = obs.mesh.position.z + halfL;
            const backZ = obs.mesh.position.z - halfL;

            if (obs.type === 'train') {
                // Check ramp climb
                if (obs.hasRamp && leoZ <= frontZ + obs.rampLen && leoZ >= frontZ) {
                    const t = 1 - (leoZ - frontZ) / obs.rampLen;
                    const rampY = THREE.MathUtils.clamp(t, 0, 1) * TRAIN_HEIGHT;
                    supportY = Math.max(supportY, rampY);
                } else if (leoZ <= frontZ + 0.35 && leoZ >= backZ - 0.35) {
                    if (leoY >= TRAIN_HEIGHT - 0.72) {
                        supportY = Math.max(supportY, TRAIN_HEIGHT);
                    } else if (invulnTimer <= 0) {
                        // Hit front/side of moving train!
                        lives--;
                        combo = 1;
                        invulnTimer = 1.8;
                        hitFlashTimer = 0.25;
                        shakeTimer = 0.35;
                        setLeoFlash(true);
                        spawnParticleBurst(leo.position, 0xff4d4d, 16);
                        playHitSound();
                        showToast('Cuidado com o comboio!', 1.5);
                        if (lives <= 0) {
                            playDefeatSound();
                            return { alive: false, score, bonesCollected, distance, lives, combo, speed };
                        }
                    }
                }
            } else if (obs.type === 'low_barrier') {
                if (Math.abs(leoZ - obs.mesh.position.z) < 0.75 && leoY < 0.85 && invulnTimer <= 0) {
                    lives--;
                    combo = 1;
                    invulnTimer = 1.6;
                    hitFlashTimer = 0.25;
                    shakeTimer = 0.28;
                    setLeoFlash(true);
                    spawnParticleBurst(leo.position, 0xff4d4d, 12);
                    playHitSound();
                    if (lives <= 0) {
                        playDefeatSound();
                        return { alive: false, score, bonesCollected, distance, lives, combo, speed };
                    }
                }
            } else if (obs.type === 'high_barrier') {
                const isDucking = slideTimer > 0;
                if (Math.abs(leoZ - obs.mesh.position.z) < 0.72 && !isDucking && leoY < 2.2 && invulnTimer <= 0) {
                    lives--;
                    combo = 1;
                    invulnTimer = 1.6;
                    hitFlashTimer = 0.25;
                    shakeTimer = 0.28;
                    setLeoFlash(true);
                    spawnParticleBurst(leo.position, 0xff4d4d, 12);
                    playHitSound();
                    if (lives <= 0) {
                        playDefeatSound();
                        return { alive: false, score, bonesCollected, distance, lives, combo, speed };
                    }
                }
            }
        }

        // Apply gravity & support floor
        velY -= GRAVITY * delta;
        leoY += velY * delta;
        if (leoY <= supportY) {
            leoY = supportY;
            velY = 0;
            grounded = true;
        } else {
            grounded = false;
        }
        leo.position.y = leoY;

        // Slide / duck squash animation
        if (slideTimer > 0) {
            slideTimer -= delta;
            leo.scale.y = THREE.MathUtils.lerp(leo.scale.y, 0.56, Math.min(1, delta * 18));
            leo.scale.x = THREE.MathUtils.lerp(leo.scale.x, 1.18, Math.min(1, delta * 18));
        } else {
            leo.scale.y = THREE.MathUtils.lerp(leo.scale.y, 1.0, Math.min(1, delta * 14));
            leo.scale.x = THREE.MathUtils.lerp(leo.scale.x, 1.0, Math.min(1, delta * 14));
        }

        // Expressive galloping run cycle for Leo
        const { bodyGroup, headGroup, tailPivot, legs } = leo.userData;
        animTime += delta * (speed * 0.85);
        if (grounded) {
            const swing = Math.sin(animTime) * 0.78;
            legs[0].rotation.x = swing;
            legs[1].rotation.x = swing * 0.85;
            legs[2].rotation.x = -swing;
            legs[3].rotation.x = -swing * 0.85;
            bodyGroup.position.y = 0.86 + Math.abs(Math.sin(animTime)) * 0.14;
            bodyGroup.rotation.x = Math.sin(animTime) * 0.09;
        } else {
            legs[0].rotation.x = -0.6;
            legs[1].rotation.x = -0.5;
            legs[2].rotation.x = 0.65;
            legs[3].rotation.x = 0.6;
            bodyGroup.rotation.x = THREE.MathUtils.clamp(-velY * 0.025, -0.25, 0.25);
        }
        leo.rotation.z = THREE.MathUtils.clamp(bank, -0.28, 0.28);
        headGroup.rotation.x = -0.08;
        tailPivot.rotation.y = Math.sin(performance.now() * 0.022) * 0.45;

        // Collect bones along tracks & train roofs
        for (let i = coins.length - 1; i >= 0; i--) {
            const coin = coins[i];
            coin.mesh.position.z += speed * delta;
            coin.mesh.rotation.y += delta * 2.8;
            coin.mesh.position.y = coin.y + Math.sin(performance.now() * 0.005 + coin.phase) * 0.14;

            if (coin.mesh.position.z > 10) {
                group.remove(coin.mesh);
                coins.splice(i, 1);
                continue;
            }

            const dx = coin.mesh.position.x - leo.position.x;
            const dy = coin.mesh.position.y - (leo.position.y + 0.85);
            const dz = coin.mesh.position.z - leo.position.z;
            if (Math.hypot(dx, dy, dz) < 1.55) {
                combo = Math.min(4, combo + 1);
                comboTimer = 3.5;
                bonesCollected += coin.isGold ? 5 : 1;
                spawnParticleBurst(coin.mesh.position, coin.isGold ? 0xffd700 : 0xfff3c4, coin.isGold ? 16 : 8);
                playPickupSound(coin.isGold, combo);
                if (coin.isGold) {
                    showToast('Osso dourado! +25 pontos!', 1.5);
                }
                group.remove(coin.mesh);
                coins.splice(i, 1);
            }
        }

        // Spawn next wave of moving trains & barriers
        spawnCooldown -= delta;
        if (spawnCooldown <= 0) {
            spawnWave();
        }

        // Hit flash & invulnerability blink
        if (hitFlashTimer > 0) {
            hitFlashTimer -= delta;
            if (hitFlashTimer <= 0) setLeoFlash(false);
        }
        if (invulnTimer > 0) {
            invulnTimer -= delta;
            leo.visible = Math.floor(invulnTimer * 12) % 2 === 0;
            if (invulnTimer <= 0) {
                leo.visible = true;
                setLeoFlash(false);
            }
        }

        // Dynamic Subway-Surfers chase camera looking down the tracks into the sunset!
        let shakeX = 0;
        let shakeY = 0;
        if (shakeTimer > 0) {
            shakeTimer -= delta;
            shakeX = (Math.random() - 0.5) * 0.45;
            shakeY = (Math.random() - 0.5) * 0.35;
        }
        const desiredCamPos = new THREE.Vector3(
            leo.position.x * 0.62 + shakeX,
            leo.position.y * 0.48 + 5.2 + shakeY,
            9.2
        );
        camera.position.lerp(desiredCamPos, Math.min(1, delta * 9));
        camera.lookAt(leo.position.x * 0.45, leo.position.y * 0.45 + 1.9, -18);

        return { alive: true, score, bonesCollected, distance, lives, combo, speed };
    }

    return {
        start,
        stop,
        reset,
        update,
        moveLeft,
        moveRight,
        jump,
        slide,
        getState: () => ({ score, bonesCollected, distance, lives, combo, speed })
    };
}
