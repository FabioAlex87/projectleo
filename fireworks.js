const GOAL_HITS = 15;
const PLAY_HALF_WIDTH = 9.2;
const TARGET_MIN_Y = 6.4;
const TARGET_MAX_Y = 12.6;
const ROCKET_SPEED = 24;
const PLAYER_SPEED = 11.5;

function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

// Cozy purple sweater with a big vibrant Unicorn 🦄 graphic + rainbow stars
function createUnicornSweaterTexture(THREE) {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');

    // Knit purple/lavender sweater base
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#6c3fd1');
    grad.addColorStop(1, '#4c289e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle knit texture
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (let x = 0; x < 512; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 512);
        ctx.stroke();
    }

    // Pastel sparkle stars
    const starColors = ['#ffe066', '#ff85d0', '#70e4ef', '#ffffff'];
    for (let i = 0; i < 24; i++) {
        ctx.fillStyle = starColors[i % starColors.length];
        const sx = 30 + ((i * 89) % 452);
        const sy = 30 + ((i * 67) % 440);
        ctx.beginPath();
        ctx.arc(sx, sy, 3 + (i % 4), 0, Math.PI * 2);
        ctx.fill();
    }

    // Soft rainbow arc behind unicorn
    const rColors = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#ff85d0'];
    rColors.forEach((col, i) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(256, 300, 145 - i * 10, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
    });

    // Big cute Unicorn emblem (front & center!)
    ctx.save();
    ctx.translate(256, 260);

    // Rainbow mane
    const maneColors = ['#ff595e', '#ff924c', '#ffca3a', '#70e4ef', '#ff85d0'];
    maneColors.forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(-42, -32 + i * 20, 34, 16, -0.3, 0, Math.PI * 2);
        ctx.fill();
    });

    // White neck & head
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-25, 110);
    ctx.quadraticCurveTo(-50, 20, -15, -45);
    ctx.lineTo(35, -35);
    ctx.quadraticCurveTo(60, 25, 32, 110);
    ctx.closePath();
    ctx.fill();

    // Snout
    ctx.beginPath();
    ctx.ellipse(38, -10, 44, 28, 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Pink cheek blush & cute eye
    ctx.fillStyle = '#ff99c8';
    ctx.beginPath();
    ctx.ellipse(26, 2, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1724';
    ctx.beginPath();
    ctx.arc(14, -22, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(17, -25, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Pointed ear
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-18, -42);
    ctx.lineTo(-42, -88);
    ctx.lineTo(4, -56);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff99c8';
    ctx.beginPath();
    ctx.moveTo(-16, -48);
    ctx.lineTo(-32, -74);
    ctx.lineTo(-2, -55);
    ctx.closePath();
    ctx.fill();

    // Golden unicorn horn
    ctx.fillStyle = '#ffd43b';
    ctx.strokeStyle = '#e67e22';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(2, -46);
    ctx.lineTo(46, -126);
    ctx.lineTo(26, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Emoji badge text at bottom of sweater
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillStyle = '#fff5f8';
    ctx.textAlign = 'center';
    ctx.fillText('UNICÓRNIO', 256, 440);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

// Bright pink striped socks texture
function createPinkSockTexture(THREE) {
    const c = makeCanvas(128, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ff5ca8';
    ctx.fillRect(0, 0, 128, 256);
    // Cute pastel white stripes near top cuff
    ctx.fillStyle = '#ffe3f1';
    ctx.fillRect(0, 22, 128, 16);
    ctx.fillRect(0, 52, 128, 12);
    // Darker pink heel/toe trim
    ctx.fillStyle = '#e03185';
    ctx.fillRect(0, 210, 128, 46);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

// Crisp appetizing plate of Frango com Caril target!
function createCurryTargetTexture(THREE) {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);

    // Bullseye outer rings
    ctx.fillStyle = '#d63031';
    ctx.beginPath();
    ctx.arc(256, 256, 248, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff8eb';
    ctx.beginPath();
    ctx.arc(256, 256, 214, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f59f00';
    ctx.beginPath();
    ctx.arc(256, 256, 184, 0, Math.PI * 2);
    ctx.fill();

    // White porcelain bowl rim
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(256, 256, 162, 0, Math.PI * 2);
    ctx.fill();

    // Rich golden curry sauce!
    const curryGrad = ctx.createRadialGradient(236, 236, 20, 256, 256, 146);
    curryGrad.addColorStop(0, '#ffd43b');
    curryGrad.addColorStop(0.65, '#f08c00');
    curryGrad.addColorStop(1, '#c95c00');
    ctx.fillStyle = curryGrad;
    ctx.beginPath();
    ctx.arc(256, 256, 142, 0, Math.PI * 2);
    ctx.fill();

    // Fluffy white rice mound on one side
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.arc(198, 224, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 24; i++) {
        const rx = 158 + ((i * 29) % 82);
        const ry = 188 + ((i * 19) % 72);
        ctx.fillRect(rx, ry, 8, 4);
    }

    // Tender golden chicken chunks
    const chunks = [
        [292, 218, 32, 22, 0.3],
        [312, 278, 34, 24, -0.4],
        [252, 304, 30, 22, 0.2],
        [262, 252, 26, 20, -0.1],
        [206, 306, 25, 19, 0.5]
    ];
    chunks.forEach(([x, y, rx, ry, rot]) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.fillStyle = '#b8681f';
        ctx.beginPath();
        ctx.ellipse(0, 3, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e89b3c';
        ctx.beginPath();
        ctx.ellipse(0, -1, rx - 3, ry - 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    });

    // Fresh green cilantro leaves
    ctx.fillStyle = '#2b8a3e';
    [[245, 225], [298, 252], [228, 276], [278, 312]].forEach(([gx, gy]) => {
        ctx.beginPath();
        ctx.ellipse(gx, gy, 10, 6, 0.6, 0, Math.PI * 2);
        ctx.fill();
    });

    // Label banner at bottom
    ctx.fillStyle = 'rgba(20, 18, 30, 0.88)';
    ctx.beginPath();
    ctx.roundRect(76, 366, 360, 56, 28);
    ctx.fill();
    ctx.font = 'bold 31px system-ui, sans-serif';
    ctx.fillStyle = '#ffd43b';
    ctx.textAlign = 'center';
    ctx.fillText('FRANGO C/ CARIL', 256, 405);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

export function createFireworksMode(deps) {
    const {
        THREE,
        scene,
        camera,
        playTone,
        onComplete,
        showToast
    } = deps;

    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);

    // Textures
    const sweaterTex = createUnicornSweaterTexture(THREE);
    const pinkSockTex = createPinkSockTexture(THREE);
    const curryTex = createCurryTargetTexture(THREE);

    const faceLoader = new THREE.TextureLoader();
    const faceTex = faceLoader.load('assets/amigo-face.jpg');
    faceTex.colorSpace = THREE.SRGBColorSpace;

    // --- Festive Night Sky & Terrace Environment ---
    const nightSky = new THREE.Mesh(
        new THREE.SphereGeometry(120, 28, 18),
        new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthWrite: false,
            uniforms: {
                uTop: { value: new THREE.Color(0x090d24) },
                uMid: { value: new THREE.Color(0x161c42) },
                uBottom: { value: new THREE.Color(0x3a234f) }
            },
            vertexShader: `
                varying vec3 vPos;
                void main() {
                    vPos = position;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform vec3 uTop;
                uniform vec3 uMid;
                uniform vec3 uBottom;
                varying vec3 vPos;
                void main() {
                    float h = clamp(normalize(vPos).y, 0.0, 1.0);
                    vec3 col = mix(uBottom, uMid, smoothstep(0.0, 0.35, h));
                    col = mix(col, uTop, smoothstep(0.3, 0.85, h));
                    gl_FragColor = vec4(col, 1.0);
                }
            `
        })
    );
    group.add(nightSky);

    // Twinkling stars
    const starPositions = [];
    for (let i = 0; i < 360; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.45;
        const r = 75 + Math.random() * 25;
        starPositions.push(
            Math.sin(phi) * Math.cos(theta) * r,
            Math.cos(phi) * r + 4,
            -Math.abs(Math.sin(phi) * Math.sin(theta) * r) - 10
        );
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: 0xfff8dc, size: 0.45, transparent: true, opacity: 0.9 })
    );
    group.add(stars);

    // Glowing moon
    const moon = new THREE.Mesh(
        new THREE.SphereGeometry(2.2, 20, 20),
        new THREE.MeshBasicMaterial({ color: 0xfff2c2 })
    );
    moon.position.set(14, 18, -32);
    group.add(moon);

    // Dedicated warm spotlight for the character so his face, unicorn sweater & pink socks POP!
    const heroLight = new THREE.PointLight(0xffeed6, 18, 22);
    heroLight.position.set(0, 5.5, 9.5);
    group.add(heroLight);

    const floorLight = new THREE.PointLight(0xff80c0, 6, 16);
    floorLight.position.set(0, 1.2, 4.5);
    group.add(floorLight);

    // Festive terrace deck
    const deck = new THREE.Mesh(
        new THREE.BoxGeometry(36, 0.5, 16),
        new THREE.MeshStandardMaterial({ color: 0x2a2438, roughness: 0.72, metalness: 0.15 })
    );
    deck.position.set(0, -0.25, 2);
    deck.receiveShadow = true;
    group.add(deck);

    // Balustrade rail & warm string lights along back edge
    const rail = new THREE.Mesh(
        new THREE.BoxGeometry(34, 0.18, 0.2),
        new THREE.MeshStandardMaterial({ color: 0x4b425e, metalness: 0.5, roughness: 0.4 })
    );
    rail.position.set(0, 1.15, -3.2);
    group.add(rail);

    const bulbColors = [0xffd43b, 0xff6b9d, 0x63e6be, 0xffa94d];
    for (let x = -14; x <= 14; x += 2) {
        const bulb = new THREE.Mesh(
            new THREE.SphereGeometry(0.14, 8, 8),
            new THREE.MeshBasicMaterial({ color: bulbColors[Math.abs(x / 2) % bulbColors.length] })
        );
        bulb.position.set(x, 1.5 + Math.sin(x * 0.4) * 0.18, -3.2);
        group.add(bulb);
    }

    // --- Build the Man Character (with photo face, unicorn sweater 🦄 & pink socks!) ---
    function createHeroCharacter() {
        const hero = new THREE.Group();

        const skinMat = new THREE.MeshStandardMaterial({ color: 0xdfb193, roughness: 0.72 });
        const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.65 });
        const sweaterMat = new THREE.MeshStandardMaterial({ map: sweaterTex, roughness: 0.78 });
        const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x6138c2, roughness: 0.8 });
        const shortsMat = new THREE.MeshStandardMaterial({ color: 0x252834, roughness: 0.85 });
        const sockMat = new THREE.MeshStandardMaterial({ map: pinkSockTex, roughness: 0.82 });
        const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1b1d24, roughness: 0.6 });

        // Shoes
        const shoeGeo = new THREE.BoxGeometry(0.42, 0.24, 0.68);
        const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
        leftShoe.position.set(-0.34, 0.12, 0.12);
        const rightShoe = leftShoe.clone();
        rightShoe.position.x = 0.34;
        hero.add(leftShoe, rightShoe);

        // Bright PINK SOCKS (clearly visible on both calves!)
        const sockGeo = new THREE.CylinderGeometry(0.21, 0.19, 0.88, 16);
        const leftSock = new THREE.Mesh(sockGeo, sockMat);
        leftSock.position.set(-0.34, 0.66, 0);
        const rightSock = leftSock.clone();
        rightSock.position.x = 0.34;
        hero.add(leftSock, rightSock);

        // Short dark shorts (showing off the pink socks!)
        const shorts = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.68, 0.72), shortsMat);
        shorts.position.set(0, 1.44, 0);
        hero.add(shorts);

        // Unicorn Sweater Torso (front & back clearly showing the unicorn!)
        const torso = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.48, 0.78), [
            sleeveMat, sleeveMat, sleeveMat, sleeveMat, sweaterMat, sweaterMat
        ]);
        torso.position.set(0, 2.48, 0);
        torso.castShadow = true;
        hero.add(torso);

        // Left arm resting on hip/waving
        const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.78, 8, 12), sleeveMat);
        leftArm.position.set(-0.88, 2.55, 0.08);
        leftArm.rotation.z = 0.32;
        hero.add(leftArm);

        // Right arm holding festive firework launcher!
        const launcherPivot = new THREE.Group();
        launcherPivot.position.set(0.86, 2.75, 0.25);

        const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.7, 8, 12), sleeveMat);
        rightArm.position.set(0.05, 0.05, 0.12);
        rightArm.rotation.z = -0.3;
        launcherPivot.add(rightArm);

        const launcherTube = new THREE.Mesh(
            new THREE.CylinderGeometry(0.2, 0.24, 1.55, 16),
            new THREE.MeshStandardMaterial({ color: 0xd63031, roughness: 0.35, metalness: 0.35 })
        );
        launcherTube.position.set(0.12, 0.65, 0.28);
        const goldRing = new THREE.Mesh(
            new THREE.TorusGeometry(0.21, 0.045, 10, 20),
            new THREE.MeshStandardMaterial({ color: 0xffd43b, metalness: 0.85, roughness: 0.25 })
        );
        goldRing.rotation.x = Math.PI / 2;
        goldRing.position.set(0.12, 1.38, 0.28);
        launcherPivot.add(launcherTube, goldRing);

        hero.add(launcherPivot);

        // Sculpted Bald Head with actual photo face!
        const headGroup = new THREE.Group();
        headGroup.position.set(0, 3.85, 0.08);

        // Position skull strictly behind the face plane so it can never cover the photo
        const skull = new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 20), skinMat);
        skull.scale.set(0.92, 1.08, 0.72);
        skull.position.set(0, 0, -0.14);
        headGroup.add(skull);

        // Ears
        const earGeo = new THREE.SphereGeometry(0.15, 10, 10);
        const lEar = new THREE.Mesh(earGeo, skinMat);
        lEar.position.set(-0.56, -0.05, -0.04);
        lEar.scale.set(0.55, 1.1, 0.7);
        const rEar = lEar.clone();
        rEar.position.x = 0.56;
        headGroup.add(lEar, rEar);

        // Photo face disc clearly in front of the skull sphere
        const facePlate = new THREE.Mesh(
            new THREE.CircleGeometry(0.58, 32),
            new THREE.MeshBasicMaterial({ map: faceTex, side: THREE.DoubleSide })
        );
        facePlate.scale.set(0.96, 1.12, 1);
        facePlate.position.set(0, 0.0, 0.34);
        headGroup.add(facePlate);

        hero.add(headGroup);

        hero.userData = { headGroup, launcherPivot, leftArm };
        hero.position.set(0, 0, 2.0);
        group.add(hero);
        return hero;
    }

    const hero = createHeroCharacter();

    // --- State ---
    let active = false;
    let celebrating = false;
    let playerX = 0;
    let hits = 0;
    let shots = 0;
    let score = 0;
    let fireCooldown = 0;
    let finaleTimer = 0;
    let recoilTimer = 0;
    let targets = [];
    let rockets = [];
    let sparks = [];

    const fireworkColors = [0xffd43b, 0xff595e, 0xff6bd6, 0x38d9a9, 0x4dabf7, 0xff922b, 0xffffff];

    function playFireworkBoom(big = false) {
        if (big) {
            playTone(130, 0.35, 'sawtooth', 0.14, 42);
            setTimeout(() => playTone(880 + Math.random() * 520, 0.18, 'triangle', 0.09, 440), 70);
        } else {
            playTone(180, 0.24, 'sawtooth', 0.12, 58);
            setTimeout(() => playTone(660 + Math.random() * 260, 0.16, 'sine', 0.11, 980), 60);
        }
    }

    function spawnFireworkExplosion(pos, colorHex, count = 42, power = 8.2) {
        const geo = new THREE.SphereGeometry(0.2, 6, 6);
        const burstColor = colorHex || fireworkColors[Math.floor(Math.random() * fireworkColors.length)];
        for (let i = 0; i < count; i++) {
            const c = i % 3 === 0 ? 0xffffff : burstColor;
            const mat = new THREE.MeshBasicMaterial({
                color: c,
                transparent: true,
                opacity: 1,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.copy(pos);
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.random() * Math.PI;
            const spd = (0.45 + Math.random() * 0.9) * power;
            group.add(mesh);
            sparks.push({
                mesh,
                vx: Math.sin(phi) * Math.cos(theta) * spd,
                vy: Math.cos(phi) * spd + 1.4,
                vz: Math.sin(phi) * Math.sin(theta) * spd * 0.45,
                life: 0.85 + Math.random() * 0.55,
                maxLife: 1.4
            });
        }
    }

    function getVisibleHalfWidth() {
        const dist = 16.8 - 1.2;
        const vFov = THREE.MathUtils.degToRad(camera.fov);
        const halfH = Math.tan(vFov / 2) * dist;
        return Math.max(2.6, Math.min(10.5, halfH * camera.aspect * 0.82));
    }

    function spawnTarget(rowIdx) {
        const targetGroup = new THREE.Group();
        const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(1.18, 1.18, 0.14, 32),
            new THREE.MeshStandardMaterial({ color: 0xffe8c2, roughness: 0.4, metalness: 0.15 })
        );
        disc.rotation.x = Math.PI / 2;
        // Map curry texture cleanly on the front face
        const face = new THREE.Mesh(
            new THREE.CircleGeometry(1.17, 32),
            new THREE.MeshBasicMaterial({ map: curryTex })
        );
        face.position.z = 0.085;
        targetGroup.add(disc, face);

        const rows = [5.6, 7.2, 8.8, 10.2];
        const y = rows[rowIdx % rows.length];
        const dir = Math.random() < 0.5 ? 1 : -1;
        const bound = getVisibleHalfWidth();
        const startX = (Math.random() * 2 - 1) * bound * 0.85;
        targetGroup.position.set(startX, y, 1.2);
        group.add(targetGroup);

        targets.push({
            mesh: targetGroup,
            rowIdx,
            dir,
            baseY: y,
            speed: (bound < 5 ? 2.1 : 3.2) + (rowIdx % 3) * 0.85 + Math.random() * 0.9,
            phase: Math.random() * Math.PI * 2
        });
    }

    function launchRocket(aimX = null) {
        if (!active || fireCooldown > 0) return;
        fireCooldown = 0.24;
        shots++;
        recoilTimer = 0.16;

        const rocketGroup = new THREE.Group();
        const body = new THREE.Mesh(
            new THREE.CylinderGeometry(0.11, 0.13, 0.72, 10),
            new THREE.MeshBasicMaterial({ color: 0xff595e })
        );
        const cone = new THREE.Mesh(
            new THREE.ConeGeometry(0.15, 0.34, 10),
            new THREE.MeshBasicMaterial({ color: 0xffd43b })
        );
        cone.position.y = 0.5;
        rocketGroup.add(body, cone);

        const startX = playerX + 0.92;
        rocketGroup.position.set(startX, 4.1, 1.2);
        group.add(rocketGroup);

        const vx = aimX !== null ? THREE.MathUtils.clamp((aimX - startX) * 0.9, -4.5, 4.5) : 0;
        rockets.push({ mesh: rocketGroup, vx, vy: ROCKET_SPEED, life: 1.4 });
        playTone(320, 0.16, 'triangle', 0.1, 760);
    }

    function clearDynamic() {
        targets.forEach((t) => group.remove(t.mesh));
        targets = [];
        rockets.forEach((r) => group.remove(r.mesh));
        rockets = [];
        sparks.forEach((s) => {
            group.remove(s.mesh);
            s.mesh.geometry.dispose();
            s.mesh.material.dispose();
        });
        sparks = [];
    }

    function reset() {
        clearDynamic();
        celebrating = false;
        playerX = 0;
        hits = 0;
        shots = 0;
        score = 0;
        fireCooldown = 0;
        finaleTimer = 0;
        recoilTimer = 0;
        hero.position.set(0, 0, 2.0);
        for (let i = 0; i < 4; i++) {
            spawnTarget(i);
        }
    }

    function start() {
        active = true;
        group.visible = true;
        reset();
    }

    function stop() {
        active = false;
        celebrating = false;
        group.visible = false;
        clearDynamic();
    }

    function setTargetPlayerX(normX) {
        if (!active) return;
        const limit = Math.min(PLAY_HALF_WIDTH, getVisibleHalfWidth() * 0.88);
        playerX = THREE.MathUtils.clamp(normX * limit, -limit, limit);
    }

    function update(delta, keys) {
        if (!active) return { hits, goal: GOAL_HITS, score, shots, celebrating };

        if (fireCooldown > 0) fireCooldown -= delta;

        // Horizontal movement kept inside visible screen width
        const visibleBound = getVisibleHalfWidth();
        const playerLimit = Math.min(PLAY_HALF_WIDTH, visibleBound * 0.88);
        let move = 0;
        if (keys['KeyA'] || keys['ArrowLeft']) move -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) move += 1;
        playerX = THREE.MathUtils.clamp(playerX + move * PLAYER_SPEED * delta, -playerLimit, playerLimit);
        hero.position.x = THREE.MathUtils.lerp(hero.position.x, playerX, Math.min(1, delta * 14));
        heroLight.position.x = hero.position.x;

        // Character lively idle & recoil animation
        const t = performance.now() * 0.004;
        hero.userData.headGroup.rotation.z = Math.sin(t) * 0.06;
        hero.userData.leftArm.rotation.z = 0.32 + Math.sin(t * 1.4) * 0.08;
        if (recoilTimer > 0) {
            recoilTimer -= delta;
            hero.userData.launcherPivot.position.y = 2.55;
        } else {
            hero.userData.launcherPivot.position.y = THREE.MathUtils.lerp(hero.userData.launcherPivot.position.y, 2.75, Math.min(1, delta * 12));
        }

        // Move curry chicken targets strictly inside visible viewport bounds
        targets.forEach((tgt) => {
            tgt.mesh.position.x += tgt.dir * tgt.speed * delta;
            tgt.mesh.position.y = tgt.baseY + Math.sin(t * 1.5 + tgt.phase) * 0.25;
            if (tgt.mesh.position.x > visibleBound) {
                tgt.mesh.position.x = visibleBound;
                tgt.dir = -1;
            } else if (tgt.mesh.position.x < -visibleBound) {
                tgt.mesh.position.x = -visibleBound;
                tgt.dir = 1;
            }
        });

        // Safety refill: never run out of curry chicken targets before reaching 15 hits
        if (!celebrating && hits < GOAL_HITS && targets.length < 4) {
            spawnTarget(targets.length);
        }

        // Update rockets & hit detection
        for (let i = rockets.length - 1; i >= 0; i--) {
            const r = rockets[i];
            r.life -= delta;
            r.mesh.position.x += r.vx * delta;
            r.mesh.position.y += r.vy * delta;

            // Golden trail spark
            if (Math.random() < 0.75) {
                const trail = new THREE.Mesh(
                    new THREE.SphereGeometry(0.08, 4, 4),
                    new THREE.MeshBasicMaterial({ color: 0xffd43b, transparent: true, opacity: 0.9 })
                );
                trail.position.copy(r.mesh.position);
                trail.position.y -= 0.4;
                group.add(trail);
                sparks.push({ mesh: trail, vx: (Math.random() - 0.5) * 1.2, vy: -1.5, vz: 0, life: 0.28, maxLife: 0.28 });
            }

            let hitIndex = -1;
            for (let j = 0; j < targets.length; j++) {
                const dist = Math.hypot(
                    r.mesh.position.x - targets[j].mesh.position.x,
                    r.mesh.position.y - targets[j].mesh.position.y
                );
                if (dist < 1.38) {
                    hitIndex = j;
                    break;
                }
            }

            if (hitIndex !== -1) {
                const hitTarget = targets[hitIndex];
                const burstPos = hitTarget.mesh.position.clone();
                spawnFireworkExplosion(burstPos, null, 38, 8.2);
                playFireworkBoom(false);

                group.remove(hitTarget.mesh);
                targets.splice(hitIndex, 1);
                group.remove(r.mesh);
                rockets.splice(i, 1);

                hits++;
                score += 100;
                showToast(`BOOOOM! Frango com caril acertado! (${hits}/${GOAL_HITS})`, 1.4);

                if (hits < GOAL_HITS) {
                    spawnTarget(hitTarget.rowIdx);
                } else if (!celebrating) {
                    celebrating = true;
                    finaleTimer = 0;
                    // Clear remaining targets in fireworks!
                    targets.forEach((rem) => {
                        spawnFireworkExplosion(rem.mesh.position.clone(), null, 32, 7.5);
                        group.remove(rem.mesh);
                    });
                    targets = [];
                    if (onComplete) onComplete({ hits, shots, score });
                }
                continue;
            }

            if (r.life <= 0 || r.mesh.position.y > 11.4) {
                spawnFireworkExplosion(r.mesh.position.clone(), null, 34, 7.2);
                playFireworkBoom(false);
                group.remove(r.mesh);
                rockets.splice(i, 1);
            }
        }

        // Grand Finale Fireworks Show for Feliz Ano Novo 2027!
        if (celebrating) {
            finaleTimer -= delta;
            if (finaleTimer <= 0) {
                finaleTimer = 0.36;
                const fx = (Math.random() - 0.5) * 16;
                const fy = 5.5 + Math.random() * 5.2;
                spawnFireworkExplosion(new THREE.Vector3(fx, fy, -1 + Math.random() * 2), null, 48, 9.5);
                playFireworkBoom(true);
            }
        }

        // Update firework sparks
        for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i];
            s.life -= delta;
            if (s.life <= 0) {
                group.remove(s.mesh);
                s.mesh.geometry.dispose();
                s.mesh.material.dispose();
                sparks.splice(i, 1);
                continue;
            }
            s.vy -= 7.5 * delta;
            s.mesh.position.x += s.vx * delta;
            s.mesh.position.y += s.vy * delta;
            s.mesh.position.z += s.vz * delta;
            s.mesh.material.opacity = Math.max(0, s.life / s.maxLife);
        }

        // Fixed festive showcase camera so his face, unicorn sweater & pink socks are always clear!
        camera.position.lerp(new THREE.Vector3(0, 5.2, 16.8), Math.min(1, delta * 6));
        camera.lookAt(0, 5.8, 0.8);

        return { hits, goal: GOAL_HITS, score, shots, celebrating };
    }

    return {
        start,
        stop,
        reset,
        update,
        launchRocket,
        setTargetPlayerX,
        getGoal: () => GOAL_HITS
    };
}
