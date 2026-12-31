import * as THREE from 'three';

const CONFIG = {
    arena: { width: 60, depth: 42 },
    initialTime: 90,
    goalBones: 15,
    lives: 3,
    leo: {
        speed: 7,
        runSpeed: 10.5,
        staminaMax: 100,
        regenRate: 0.5,
        consumeRate: 1.5
    },
    robots: {
        initialSpeed: 3.4,
        maxSpeed: 5.8,
        spawnAfterBones: 8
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
    }
};

// --- Game State ---
let gameState = 'menu';
let score = 0;
let bonesCollected = 0;
let timeLeft = CONFIG.initialTime;
let lives = CONFIG.lives;
let stamina = CONFIG.leo.staminaMax;
let combo = 1;
let lastBoneTime = Date.now();
let isMuted = false;

// --- Three.js Scene Setup ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffa500);
scene.fog = new THREE.Fog(0xffa500, 10, 100);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game-canvas'), antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);
const sunLight = new THREE.DirectionalLight(0xffaa33, 1.2);
sunLight.position.set(10, 20, 10);
scene.add(sunLight);

const clock = new THREE.Clock();

// --- Objects & Entities ---
const objects = {
    leo: null,
    robots: [],
    bones: [],
    goldBones: [],
    obstacles: [],
    house: null
};

function createLeo() {
    const group = new THREE.Group();
    // Body
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 1.5), new THREE.MeshStandardMaterial({color: 0x8b4513}));
    body.position.y = 0.6;
    group.add(body);
    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), new THREE.MeshStandardMaterial({color: 0x8b4513}));
    head.position.set(0, 1.2, 0.6);
    group.add(head);
    // Collar
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.1, 8, 16), new THREE.MeshStandardMaterial({color: 0xff0000}));
    collar.rotation.x = Math.PI/2;
    collar.position.set(0, 0.9, 0.5);
    group.add(collar);
    // Tail
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 1), new THREE.MeshStandardMaterial({color: 0x8b4513}));
    tail.position.set(0, 0.7, -0.8);
    tail.rotation.x = 0.4;
    group.add(tail);
    
    group.position.y = 0;
    scene.add(group);
    return group;
}

function createRobot() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.4, 16), new THREE.MeshStandardMaterial({color: 0x333333}));
    body.rotation.x = Math.PI/2;
    group.add(body);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), new THREE.MeshBasicMaterial({color: 0xff0000}));
    light.position.set(0, 0.2, 0.3);
    group.add(light);
    
    group.position.set((Math.random() - 0.5) * 40, 0.2, (Math.random() - 0.5) * 30);
    scene.add(group);
    return { mesh: group, speed: CONFIG.robots.initialSpeed };
}

function createBone(isGold = false) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.8, 8), new THREE.MeshStandardMaterial({color: isGold ? 0xffd700 : 0xeeeeee}));
    core.rotation.z = Math.PI/2;
    group.add(core);
    const end1 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), new THREE.MeshStandardMaterial({color: isGold ? 0xffd700 : 0xeeeeee}));
    end1.position.x = 0.4;
    group.add(end1);
    const end2 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), new THREE.MeshStandardMaterial({color: isGold ? 0xffd700 : 0xeeeeee}));
    end2.position.x = -0.4;
    group.add(end2);
    
    group.position.set((Math.random() - 0.5) * 50, 0.5, (Math.random() - 0.5) * 30);
    group.userData = { isGold: isGold, rotation: 0 };
    scene.add(group);
    return group;
}

function createEnvironment() {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(CONFIG.arena.width, CONFIG.arena.depth), 
        new THREE.MeshStandardMaterial({color: 0x2d5a27}));
    ground.rotation.x = -Math.PI/2;
    scene.add(ground);

    const house = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 6), new THREE.MeshStandardMaterial({color: 0xcccccc}));
    wall.position.set(-20, 3, -10);
    house.add(wall);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5, 4, 4), new THREE.MeshStandardMaterial({color: 0x8b4513}));
    roof.position.set(-20, 9, -10);
    roof.rotation.y = Math.PI/4;
    house.add(roof);
    scene.add(house);
    objects.house = house;

    for(let i=0; i<10; i++) {
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 3), new THREE.MeshStandardMaterial({color: 0x4b3621}));
        trunk.position.y = 1.5;
        tree.add(trunk);
        const foliage = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 8), new THREE.MeshStandardMaterial({color: 0x1a4a1a}));
        foliage.position.y = 3;
        tree.add(foliage);
        tree.position.set((Math.random()-0.5)*50, 0, (Math.random()-0.5)*30);
        scene.add(tree);
        objects.obstacles.push(tree);
    }
}

// --- Game Logic ---
function updateRobots(delta) {
    objects.robots.forEach(robot => {
        const dir = new THREE.Vector3().subVectors(objects.leo.position, robot.mesh.position).normalize();
        
        // Simple obstacle avoidance
        let nextPos = robot.mesh.position.clone().add(dir.multiplyScalar(robot.speed * delta));
        
        // Check if nextPos hits any obstacle
        let collision = false;
        for (const obs of objects.obstacles) {
            if (nextPos.distanceTo(obs.position) < 1.5) {
                collision = true;
                break;
            }
        }
        
        if (!collision) {
            robot.mesh.position.copy(nextPos);
        } else {
            // If blocked, try a slightly different direction
            dir.x += (Math.random() - 0.5) * 0.5;
            dir.z += (Math.random() - 0.5) * 0.5;
            dir.normalize();
        }
        
        robot.mesh.lookAt(objects.leo.position.x, 0.2, objects.leo.position.z);
    });
}

function checkCollisions() {
    objects.bones.forEach((bone, index) => {
        if(bone.position.distanceTo(objects.leo.position) < 1.5) {
            const isGold = bone.userData.isGold;
            bonesCollected++;
            if(isGold) {
                score += CONFIG.goldBone.points * combo;
                timeLeft += CONFIG.goldBone.extraTime;
            } else {
                score += combo;
            }
            
            const now = Date.now();
            if(now - lastBoneTime < CONFIG.combo.timeout) {
                combo = Math.min(combo + 1, CONFIG.combo.maxMultiplier);
            } else {
                combo = 1;
            }
            lastBoneTime = now;

            scene.remove(bone);
            objects.bones.splice(index, 1);
            setTimeout(() => {
                objects.bones.push(createBone(isGold));
            }, 1000);
        }
    });

    objects.robots.forEach(robot => {
        if(robot.mesh.position.distanceTo(objects.leo.position) < 1.5) {
            if(!objects.leo.userData.invulnerable) {
                lives--;
                objects.leo.userData.invulnerable = true;
                setTimeout(() => { objects.leo.userData.invulnerable = false; }, 2000);
                objects.leo.children.forEach(c => c.material.color.set(0xff0000));
                setTimeout(() => { objects.leo.children.forEach(c => c.material.color.set(0x8b4513)); }, 200);
            }
        }
    });
}

// --- Main Loop ---
const clock = new THREE.Clock();
function animate() {
    requestAnimationFrame(animate);
    const delta = clock.getDelta();

    if (gameState === 'playing') {
        timeLeft -= delta;
        
        let moveX = 0;
        let moveZ = 0;
        if(keys['KeyW'] || keys['ArrowUp']) moveZ -= 1;
        if(keys['KeyS'] || keys['ArrowDown']) moveZ += 1;
        if(keys['KeyA'] || keys['ArrowLeft']) moveX -= 1;
        if(keys['KeyD'] || keys['ArrowRight']) moveX += 1;

        const isRunning = keys['ShiftLeft'] && stamina > 0;
        const currentSpeed = isRunning ? CONFIG.leo.runSpeed : CONFIG.leo.speed;
        
        if(isRunning) {
            stamina = Math.max(0, stamina - CONFIG.leo.consumeRate * delta);
        } else {
            stamina = Math.min(CONFIG.leo.staminaMax, stamina + CONFIG.leo.regenRate * delta);
        }

        objects.leo.translateZ(moveZ * currentSpeed * delta);
        objects.leo.translateX(moveX * currentSpeed * delta);
        
        if(moveX !== 0 || moveZ !== 0) {
            const targetRotation = Math.atan2(moveX, moveZ);
            objects.leo.rotation.y = THREE.MathUtils.lerp(objects.leo.rotation.y, targetRotation, 0.1);
        }

        if(Math.abs(objects.leo.position.x) > CONFIG.arena.width/2) objects.leo.position.x = Math.sign(objects.leo.position.x) * CONFIG.arena.width/2;
        if(Math.abs(objects.leo.position.z) > CONFIG.arena.depth/2) objects.leo.position.z = Math.sign(objects.leo.position.z) * CONFIG.arena.depth/2;

        updateRobots(delta);
        checkCollisions();

        objects.bones.forEach(bone => {
            bone.rotation.y += 0.02;
            bone.position.y = 0.5 + Math.sin(Date.now() * 0.005) * 0.2;
        });

        if(bonesCollected >= CONFIG.goalBones) {
            gameState = 'victory';
            document.getElementById('overlay-result').classList.remove('hidden');
            document.getElementById('result-title').innerText = "Vitória!";
            document.getElementById('result-score').innerText = `Pontos: ${score}`;
            document.getElementById('result-bones').innerText = `Ossos: ${bonesCollected}`;
            document.getElementById('result-time').innerText = `Tempo: ${Math.max(0, Math.floor(timeLeft))}s`;
        } else if(lives <= 0 || timeLeft <= 0) {
            gameState = 'defeat';
            document.getElementById('overlay-result').classList.remove('hidden');
            document.getElementById('result-title').innerText = "Derrota!";
            document.getElementById('result-score').innerText = `Pontos: ${score}`;
            document.getElementById('result-bones').innerText = `Ossos: ${bonesCollected}`;
            document.getElementById('result-time').innerText = `Tempo: ${Math.max(0, Math.floor(timeLeft))}s`;
        }
    }

    const camOffset = new THREE.Vector3(0, 8, 12);
    camOffset.applyQuaternion(objects.leo.quaternion);
    camera.position.copy(objects.leo.position).add(camOffset);
    camera.lookAt(objects.leo.position.x, objects.leo.position.y + 2, objects.leo.position.z);

    renderer.render(scene, camera);
}

animate();
