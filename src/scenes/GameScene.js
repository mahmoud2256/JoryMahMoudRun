import Phaser from "phaser";
import SaveManager from "../managers/SaveManager.js";

// =========================
// أشكال جوري (اللبس)
// نفس الرسم بالحرف: بنغيّر لون التيشيرت والبنطلون والجزمة بس.
// المقاسات والحركة والهيت بوكس زي ما هم، مفيش أي تغيير في الشكل.
// =========================

export const JORY_LOOKS = [
    { id: "classic", name: "CLASSIC", tee: null,     jeans: null,     shoe: null,     logo: null },
    { id: "pink",    name: "PINK",    tee: 0xe8467c, jeans: 0x2b2f38, shoe: null,     logo: 0xffffff },
    { id: "mint",    name: "MINT",    tee: 0x4fd1a5, jeans: 0x243a63, shoe: null,     logo: 0xffffff },
    { id: "sunset",  name: "SUNSET",  tee: 0xf2803c, jeans: 0xe8dcc0, shoe: 0x3a3a44, logo: 0xffffff }
];

const LOOK_STORAGE = "joryLook";
const SHEET_KEY = "playerRunAnim";
const FRAME_W = 160;
const FRAME_H = 320;
const MIN_PART = 250;

export function getSavedLookId() {
    let id = null;
    try { id = localStorage.getItem(LOOK_STORAGE); } catch (e) { id = null; }
    for (const look of JORY_LOOKS) {
        if (look.id === id) return id;
    }
    return "classic";
}

export function saveLookId(id) {
    for (const look of JORY_LOOKS) {
        if (look.id !== id) continue;
        try { localStorage.setItem(LOOK_STORAGE, id); } catch (e) { /* ignore */ }
        return;
    }
}

function lookConfig(id) {
    for (const look of JORY_LOOKS) {
        if (look.id === id) return look;
    }
    return JORY_LOOKS[0];
}

function hasColors(cfg) {
    return !!(cfg && (cfg.tee || cfg.jeans || cfg.shoe || cfg.logo));
}

function rgbToHsv(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const v = max;
    const d = max - min;
    const s = max === 0 ? 0 : d / max;
    let h = 0;
    if (d !== 0) {
        if (max === rn) h = ((gn - bn) / d) % 6;
        else if (max === gn) h = (bn - rn) / d + 2;
        else h = (rn - gn) / d + 4;
        h *= 60;
        if (h < 0) h += 360;
    }
    return [h, s, v];
}

function hsvToRgb(h, s, v) {
    const c = v * s;
    const hp = (((h % 360) + 360) % 360) / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    let r = 0, g = 0, b = 0;
    if (hp < 1) { r = c; g = x; }
    else if (hp < 2) { r = x; g = c; }
    else if (hp < 3) { g = c; b = x; }
    else if (hp < 4) { g = x; b = c; }
    else if (hp < 5) { r = x; b = c; }
    else { r = c; b = x; }
    const m = v - c;
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

// 0 = مش بتاعنا، 1 = التيشيرت، 2 = البنطلون، 3 = الجزمة، 4 = الشعار
function partOf(r, g, b, a, y, h) {
    if (a < 200) return 0;
    const hsv = rgbToHsv(r, g, b);
    const hd = hsv[0], s = hsv[1], v = hsv[2];
    const yf = y / h;
    if (yf > 0.80 && s < 0.30 && v > 0.42) return 3;
    if (hd >= 190 && hd <= 235 && s > 0.40 && yf > 0.45 && yf < 0.95) return 2;
    if (hd >= 180 && hd <= 240 && s <= 0.30 && v > 0.22 && v < 0.55 && yf > 0.18 && yf < 0.62) return 1;
    if ((hd > 300 || hd < 20) && s > 0.25 && v > 0.40 && yf > 0.18 && yf < 0.62) return 4;
    return 0;
}

function recolor(source, cfg) {
    const w = source.width;
    const h = source.height;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(source, 0, 0);

    const image = ctx.getImageData(0, 0, w, h);
    const data = image.data;
    const count = w * h;

    const part = new Uint8Array(count);
    const value = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        const o = i * 4;
        if (data[o + 3] < 200) continue;
        const x = i % w;
        const y = (i - x) / w;
        const p = partOf(data[o], data[o + 1], data[o + 2], data[o + 3], y, h);
        part[i] = p;
        if (p) value[i] = rgbToHsv(data[o], data[o + 1], data[o + 2])[2];
    }

    const targets = [null, cfg.tee, cfg.jeans, cfg.shoe, cfg.logo];
    const seen = new Uint8Array(count);
    const keep = new Uint8Array(count);
    const stack = new Int32Array(count);
    const chunk = new Int32Array(count);

    for (let k = 1; k <= 4; k++) {
        const target = targets[k];
        if (!target) continue;

        // درجة اللون الأساسية للقطعة = الوسيط، عشان الظل والنور يفضلوا زي ما هم
        const samples = [];
        for (let i = 0; i < count; i++) {
            if (part[i] === k) samples.push(value[i]);
        }
        if (!samples.length) continue;
        samples.sort((p, q) => p - q);
        const base = samples[Math.floor(samples.length / 2)] || 1;

        // بنسيب القطع الكبيرة بس ونرمي البقع الصغيرة على الحواف
        keep.fill(0);
        for (let i = 0; i < count; i++) {
            if (part[i] !== k || seen[i]) continue;
            let top = 0;
            stack[top++] = i;
            seen[i] = 1;
            let size = 0;
            while (top > 0) {
                const idx = stack[--top];
                const x = idx % w;
                const y = (idx - x) / w;
                chunk[size++] = idx;
                for (let dy = -1; dy <= 1; dy++) {
                    const ny = y + dy;
                    if (ny < 0 || ny >= h) continue;
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = x + dx;
                        if (nx < 0 || nx >= w) continue;
                        const ni = ny * w + nx;
                        if (part[ni] === k && !seen[ni]) {
                            seen[ni] = 1;
                            stack[top++] = ni;
                        }
                    }
                }
            }
            if (size >= MIN_PART) {
                for (let j = 0; j < size; j++) keep[chunk[j]] = 1;
            }
        }

        const tc = rgbToHsv((target >> 16) & 255, (target >> 8) & 255, target & 255);
        const th = tc[0], ts = tc[1], tv = tc[2];

        for (let i = 0; i < count; i++) {
            if (!keep[i]) continue;
            const o = i * 4;
            const f = value[i] / base;
            const nv = Math.max(0, Math.min(1, tv * f));
            const rgb = hsvToRgb(th, ts, nv);
            data[o] = rgb[0];
            data[o + 1] = rgb[1];
            data[o + 2] = rgb[2];
        }
    }

    ctx.putImageData(image, 0, 0);
    return canvas;
}

function addSheetFrames(scene, key, canvas) {
    if (scene.textures.exists(key)) return key;
    const texture = scene.textures.addCanvas(key, canvas);
    if (!texture) return null;
    const cols = Math.floor(canvas.width / FRAME_W);
    const rows = Math.floor(canvas.height / FRAME_H);
    let i = 0;
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            texture.add(i, 0, col * FRAME_W, row * FRAME_H, FRAME_W, FRAME_H);
            i++;
        }
    }
    return key;
}

// شيت الجري كامل بالشكل المختار (بيتبني مرة واحدة ويفضل في الذاكرة)
export function ensureLookSheet(scene, lookId) {
    const cfg = lookConfig(lookId);
    if (!hasColors(cfg)) return scene.textures.exists(SHEET_KEY) ? SHEET_KEY : null;
    const key = "look-" + cfg.id + "-sheet";
    if (scene.textures.exists(key)) return key;
    if (!scene.textures.exists(SHEET_KEY)) return null;
    const source = scene.textures.get(SHEET_KEY).getSourceImage();
    if (!source) return null;
    return addSheetFrames(scene, key, recolor(source, cfg));
}

// صورة صغيرة للشكل، بتستخدم في القائمة
// (مقطوعة من أول فريم من نفس الشيت، يعني نفس الرسم بالظبط)
export function ensureLookThumb(scene, lookId) {
    const cfg = lookConfig(lookId);
    if (!hasColors(cfg) || !scene.textures.exists(SHEET_KEY)) {
        return { key: SHEET_KEY, frame: 0 };
    }
    const key = "look-" + cfg.id + "-thumb";
    if (scene.textures.exists(key)) return { key: key, frame: 0 };

    const source = scene.textures.get(SHEET_KEY).getSourceImage();
    if (!source) return { key: SHEET_KEY, frame: 0 };

    const crop = document.createElement("canvas");
    crop.width = FRAME_W;
    crop.height = FRAME_H;
    crop.getContext("2d").drawImage(source, 0, 0, FRAME_W, FRAME_H, 0, 0, FRAME_W, FRAME_H);

    if (!scene.textures.addCanvas(key, recolor(crop, cfg))) {
        return { key: SHEET_KEY, frame: 0 };
    }
    return { key: key, frame: 0 };
}

export default class GameScene extends Phaser.Scene {

    constructor() {
        super("GameScene");
    }

    create() {

        const width = this.scale.width;
        const height = this.scale.height;

        // =========================
        // خلفية ثابتة تملأ الشاشة
        // =========================
        this.background = this.add.image(width / 2, height / 2, "background");
        this.bgZoom = 1;
     
        if (this.cache.audio.exists("music") && this.registry.get("musicOn") !== false) {
            this.music = this.sound.add("music", { loop: true, volume: 0.4 });
            this.music.play();
        }

        // =========================
        // الأرضية (شريط أسفل)
        // =========================
        this.groundY = height - 80;

            
        // =========================
        // إعدادات المنظور
        // horizonY = نقطة الأفق في الشاشة (حيث تختفي الحاجات في البعد)
        // nearHalfWidth = نص عرض المسارات قرب اللاعب
        // farHalfWidth = نص عرض المسارات عند الأفق
        // =========================
        this.horizonY = height * 0.52;
        this.nearHalfWidth = width * 0.36;
        this.farHalfWidth = width * 0.05;

        this.SPAWN_Z = 60;
        this.HIT_Z = 4;
        this.CLEANUP_Z = -4;

        // =========================
        // الكاميرا ماشية لقدام في خط مستقيم:
        // الخلفية مربوطة على نقطة الأفق وبتكبر ناحيتها
        // =========================
        const bgW = this.background.width;
        const bgH = this.background.height;
        const horizonFrac = 0.52;
        this.background.setOrigin(0.5, horizonFrac);
        this.background.setPosition(width / 2, this.horizonY);
        this.bgBaseScale = Math.max(
            this.horizonY / (bgH * horizonFrac),
            (height - this.horizonY) / (bgH * (1 - horizonFrac)),
            (width / 2) / (bgW * 0.5)
        );
        this.background.setScale(this.bgBaseScale);
        this.background.setDepth(0);

        // =========================
        // بيئات مصر: بنلف عليهم كلهم بالتدريج
        // كلهم بنفس المقاس ونفس نقطة الاختفاء، فمفيش حاجة في اللعبة بتتحرك
        // =========================
        this.envKeys = [
            "background",           // بيته الأصلي
            "backgroundDesert",
            "backgroundAswan",
            "backgroundAlex",
            "backgroundCountry",
            "backgroundSinai"
        ];
        this.envStepDistance = 500;     // كل كام متر نغيّر البيئة
        this.envFadeSeconds = 1.2;
        this.envIndex = 0;              // البيئة اللي ظاهرة دلوقتي
        this.envNextAt = this.envStepDistance;
        this.envFadeT = -1;             // -1 = مفيش تبديل شغال

        // طبقتين بنبدّل بينهم: الجديدة بتظهر فوق القديمة بالتدريج
        this.envLayers = [];
        for (let i = 0; i < 2; i++) {
            const layer = this.add.image(width / 2, this.horizonY, this.envKeys[0]);
            layer.setOrigin(0.5, horizonFrac);
            layer.setPosition(width / 2, this.horizonY);
            layer.setScale(this.bgBaseScale);
            layer.setDepth(1 + i);
            layer.setAlpha(0);
            this.envLayers.push(layer);
        }
        this.envTopLayer = 0;

        this.dollyPhase = 0;
        this.dollyDistance = 320;
        this.dollyAmount = 0.12;

        this.currentLane = 1;

        // =========================
        // الشخصية
        // =========================
        // =========================
        // شكل جوري المختار من القائمة
        // =========================
        this.lookId = getSavedLookId();
        this.lookSheetKey = ensureLookSheet(this, this.lookId);
        this.runAnimKey = "run";

        if (this.lookSheetKey && this.lookSheetKey !== SHEET_KEY) {
            this.runAnimKey = "run-" + this.lookId;
            if (!this.anims.exists(this.runAnimKey)) {
                this.anims.create({
                    key: this.runAnimKey,
                    frames: this.anims.generateFrameNumbers(this.lookSheetKey, { start: 0, end: 5 }),
                    frameRate: 12,
                    repeat: -1
                });
            }
        }

        if (!this.anims.exists("run")) {
            this.anims.create({
                key: "run",
                frames: this.anims.generateFrameNumbers("playerRunAnim", { start: 0, end: 5 }),
                frameRate: 12,
                repeat: -1
            });
        }

        const hasAnim = this.textures.exists("playerRunAnim");

        this.player = this.add.sprite(
            this.laneXAtDepth(this.currentLane, 0),
            0,
            hasAnim ? (this.lookSheetKey || "playerRunAnim") : "playerRun"
        );

        const targetPlayerHeight = height * 0.14;
        const nativeAspect = hasAnim ? (160 / 320) : (this.player.width / this.player.height);
        this.player.setDisplaySize(targetPlayerHeight * nativeAspect, targetPlayerHeight);

        this.baseScaleX = this.player.scaleX;
        this.baseScaleY = this.player.scaleY;
        this.player.setDepth(50);

        this.standHeight = this.player.displayHeight;
        this.baseY = this.groundY - (this.standHeight / 2);
        this.player.y = this.baseY;

        this.hasAnim = hasAnim;
        if (this.hasAnim) this.player.play(this.runAnimKey);

        this.isJumping = false;
        this.isDucking = false;
        this.invincible = false;
        this.gameOver = false;
        this.isPaused = false;
        this.bestScore = SaveManager.getBestScore();

        const isDesktop = this.sys.game.device.os.desktop;
        this.duckScaleFactor = isDesktop ? 0.55 : 0.4;

        // =========================
        // إحساس الحركة: خطوط السرعة + اهتزاز الكاميرا
        // =========================
        this.camSway = 0;
        this.speedLines = this.add.graphics().setDepth(45);
        this.lineData = [];
        for (let i = 0; i < 20; i++) {
            this.lineData.push({
                a: Phaser.Math.FloatBetween(Math.PI * 0.18, Math.PI * 0.82),
                r: Math.random(),
                len: Phaser.Math.FloatBetween(0.10, 0.22)
            });
        }

        // =========================
        // الأسفلت بيتحرك ناحية اللاعب (إحساس الجري للأمام)
        // =========================
        this.roadGfx = this.add.graphics().setDepth(6);
        this.roadDashes = [];
        const DASH_COUNT = 22;
        this.dashLenZ = 1.7;
        for (let i = 0; i < DASH_COUNT; i++) {
            this.roadDashes.push({ z: (i / DASH_COUNT) * this.SPAWN_Z });
        }

        // =========================
        // دورة الليل والنهار
        // =========================
        this.edgeNearHalf = width * 0.375;
        this.dayCycleSeconds = 190;
        this.timeOverlay = this.add.rectangle(
            width / 2, height / 2, width * 2.4, height * 2.4, 0x0a1440, 0
        ).setDepth(3);
        this.dayStops = [
            { t: 0.00, color: 0x000000, a: 0.00 }, // نهار
            { t: 0.22, color: 0xff8a3d, a: 0.22 }, // عصر
            { t: 0.34, color: 0xff5a1f, a: 0.34 }, // غروب
            { t: 0.46, color: 0x0a1440, a: 0.58 }, // ليل
            { t: 0.62, color: 0x0a1440, a: 0.58 }, // ليل
            { t: 0.76, color: 0x3a2a6a, a: 0.34 }, // فجر
            { t: 0.88, color: 0xffb27a, a: 0.16 }, // شروق
            { t: 1.00, color: 0x000000, a: 0.00 }  // نهار
        ];

        // =========================
        // أشكال العوائق
        // =========================
        this.buildObstacleTextures();

        // =========================
        // أشكال القوى الخاصة (مغناطيس، درع، x2، سكوتر)
        // =========================
        this.buildPowerupTextures();
        this.buildBoardTexture();
        this.buildStreetObstacleTextures();

        // =========================
        // العوائق والعملات
        // =========================
        this.entities = [];

        // =========================
        // السرعة والسكور
        // =========================
        // السرعة بتبدأ هادية وبتزيد بالتدريج مع الوقت لحد سقف معقول
        // 16 → 32 في حوالي ٧٣ ثانية، وبعد كده بتفضل ثابتة
        this.zBaseSpeed = 16;
        this.zMaxSpeed = 32;
        this.zSpeed = this.zBaseSpeed;
        this.zRampRate = 0.22;
        this.zScooterMul = 1.35;
        this.elapsedTime = 0;

        // الصعوبة اللي اختارها من المنيو
        let diffId = "easy";
        try { diffId = localStorage.getItem("joryDifficulty") || "easy"; } catch (e) {}
        this.difficulty = (diffId === "hard") ? "hard" : "easy";

        // =========================
        // زرار الإيقاف المؤقت
        // =========================
        this.pauseBtn = this.add.text(width - 16, 16, "II", {
            fontSize: "20px", fontStyle: "bold", color: "#ffffff",
            backgroundColor: "#000000", padding: { left: 14, right: 14, top: 8, bottom: 8 }
        }).setOrigin(1, 0).setAlpha(0.65).setDepth(120).setInteractive({ useHandCursor: true });
        this.pauseBtn.on("pointerdown", () => this.togglePause());

        // =========================
        // HUD
        // =========================
        this.hudBackdrop = this.add.graphics();
        this.hudBackdrop.setDepth(99);
        this.hudBackdrop.fillStyle(0x000000, 0.35);
        this.hudBackdrop.fillRoundedRect(10, 10, 175, 120, 12);

        this.score = 0;
        this.scoreText = this.add.text(20, 20, "Score : 0", {
            fontSize: "26px", color: "#ffffff", fontStyle: "bold",
            stroke: "#000000", strokeThickness: 4
        }).setDepth(100);

        this.coinsCollected = 0;
        this.coinsText = this.add.text(20, 55, "Coins : 0", {
            fontSize: "22px", color: "#ffd54f", fontStyle: "bold",
            stroke: "#000000", strokeThickness: 3
        }).setDepth(100);

        this.lives = 3;
        this.lifeText = this.add.text(20, 90, "Lives : 3", {
            fontSize: "22px", color: "#ff6666", fontStyle: "bold",
            stroke: "#000000", strokeThickness: 3
        }).setDepth(100);

        // =========================
        // القوى الخاصة: الحالة والعدادات
        // =========================
        this.puMagnet = 0;          // ثواني المغناطيس الباقية
        this.puX2 = 0;              // ثواني مضاعفة السكور الباقية
        this.puScooter = 0;         // ثواني السكوتر الباقية
        this.puDurations = { magnet: 8, x2: 10, scooter: 9 };
        this.shieldOn = false;
        this.flyLift = 0;           // ارتفاع الطيران فوق الطريق
        this.flyLevel = 1;          // مستوى الطيران: 1 = واطي، 2 = عالي
        this.flyFracs = { 1: 0.19, 2: 0.34 };   // نسبة الارتفاع من الشاشة
        this.scoreMul = 1;
        this.speedMul = 1;
        this.puSpawnChance = 0.18;

        // =========================
        // إعدادات الصعوبة
        // سهل: السرعة تزيد بالراحة والعوائق تيجي أقل
        // صعب: السرعة تزيد بسرعة والعوائق تيجي أكتر وأقرب من بعض
        // =========================
        const diffCfg = (this.difficulty === "hard")
            ? { ramp: 0.34, gapMin: 900,  gapMax: 1300, pu: 0.15 }
            : { ramp: 0.15, gapMin: 1500, gapMax: 2200, pu: 0.22 };
        this.zRampRate = diffCfg.ramp;
        this.diffGapMin = diffCfg.gapMin;
        this.diffGapMax = diffCfg.gapMax;
        this.puSpawnChance = diffCfg.pu;

        this.playerFx = this.add.graphics().setDepth(49);
        this.boardSprite = this.add.image(0, 0, "boardTex")
            .setDepth(48).setVisible(false);
        this.boardSprite.setDisplaySize(186, 92);

        this.buildPowerupHud();

        // =========================
        // المهمّات
        // =========================
        this.distance = 0;
        this.powerupsTaken = 0;
        this.buildMissions();

        // =========================
        // التحكم بالكيبورد
        // =========================
        this.cursors = this.input.keyboard.createCursorKeys();

        // =========================
        // التحكم باللمس
        // =========================
        this.pointerStartX = 0;
        this.pointerStartY = 0;
        this.pointerStartTime = 0;
        this.duckHoldActive = false;
        this.pointerDown = false;
        this.slideUntil = 0;

        const SWIPE_THRESHOLD = 35;
        const SWIPE_MAX_TIME = 600;

        this.input.on("pointerdown", (pointer) => {
            if (this.gameOver) return;
            this.pointerStartX = pointer.x;
            this.pointerStartY = pointer.y;
            this.pointerStartTime = this.time.now;
            this.duckHoldActive = false;
            this.pointerDown = true;
        });

        this.input.on("pointermove", (pointer) => {
            if (this.gameOver || !pointer.isDown || this.duckHoldActive || this.isJumping) return;
            const dx = pointer.x - this.pointerStartX;
            const dy = pointer.y - this.pointerStartY;
            if (dy > SWIPE_THRESHOLD && Math.abs(dy) > Math.abs(dx)) {
                this.duckHoldActive = true;
                this.startSlide(750);
            }
        });

        this.input.on("pointerup", (pointer) => {
            if (this.gameOver) return;
            this.pointerDown = false;
            if (this.duckHoldActive) {
                this.duckHoldActive = false;
                return;
            }
            const dx = pointer.x - this.pointerStartX;
            const dy = pointer.y - this.pointerStartY;
            const dt2 = this.time.now - this.pointerStartTime;
            if (dt2 <= SWIPE_MAX_TIME) {
                if (Math.abs(dx) > Math.abs(dy)) {
                    if (dx > SWIPE_THRESHOLD) this.changeLane(1);
                    else if (dx < -SWIPE_THRESHOLD) this.changeLane(-1);
                } else {
                    if (dy < -SWIPE_THRESHOLD) this.tryJump();
                    else if (dy > SWIPE_THRESHOLD) this.startSlide(750);
                }
            }
        });

        this.spawnTimer = 0;
        this.nextSpawnIn = this.diffGapMin;

    }

    // =========================
    // حسابات المنظور
    // =========================

    // إيه x الشاشة لمسار معين على عمق معين
    // lane: 0=شمال, 1=وسط, 2=يمين
    // depthT: 0=عند اللاعب (قريب), 1=عند الأفق (بعيد)
    laneXAtDepth(lane, depthT) {
        const cx = this.scale.width / 2;
        const hw = this.nearHalfWidth + (this.farHalfWidth - this.nearHalfWidth) * depthT;
        return cx + (lane - 1) * hw;
    }

    // تحويل z (عمق) لـ depthT (0=قريب, 1=بعيد)
    depthTForZ(z) {
        return Phaser.Math.Clamp(z / this.SPAWN_Z, 0, 1);
    }

    // إيه y الشاشة لعمق معين
    // depthT=1 (بعيد) → horizonY (فوق)
    // depthT=0 (قريب) → baseY (تحت عند اللاعب)
    screenYForDepth(depthT) {
        const eased = Math.pow(depthT, 1.6);
        return this.baseY + (this.horizonY - this.baseY) * eased;
    }

    get cxRoad() { return this.scale.width / 2; }

    roadHalfAtDepth(depthT) {
        return this.nearHalfWidth + (this.farHalfWidth - this.nearHalfWidth) * depthT;
    }

    // =========================
    // حركة الصورة ناحية اللاعب
    // =========================
    // =========================
    // تقدّم الكاميرا لقدام
    // =========================
    updateDolly(dt, speedOverride) {
        // بنفس سرعة العوائق والأسفلت
        const raw = (speedOverride === undefined) ? this.zSpeed : speedOverride;
        const speed = Phaser.Math.Clamp(raw, this.zBaseSpeed, this.zMaxSpeed * this.zScooterMul);
        this.dollyPhase += (speed * dt) / this.dollyDistance;
        if (this.dollyPhase >= 1) this.dollyPhase -= 1;
        this.bgZoom = 1 + this.dollyAmount * this.dollyPhase;
        this.background.setScale(this.bgBaseScale * this.bgZoom);
        if (this.envLayers) {
            for (const layer of this.envLayers) layer.setScale(this.bgBaseScale * this.bgZoom);
        }
    }

    zoomX(x) { return this.cxRoad + (x - this.cxRoad) * this.bgZoom; }
    zoomY(y) { return this.horizonY + (y - this.horizonY) * this.bgZoom; }

    // حدود الأسفلت جنب الرصيف: بتضيق لحد ما تختفي عند الأفق
    edgeHalfAtY(y) {
        const t = (y - this.horizonY) / (this.scale.height - this.horizonY);
        return this.edgeNearHalf * Phaser.Math.Clamp(t, 0, 1.15);
    }

    // إسقاط خط الأسفلت على الشاشة (من الأفق لآخر الشاشة)
    roadYForDepth(depthT) {
        const eased = Math.pow(depthT, 1.6);
        return this.horizonY + (this.scale.height + 40 - this.horizonY) * eased;
    }

    // نفس الحساب بس لخط الأرض (رجل اللاعب) بدل مركزه
    screenGroundYForDepth(depthT) {
        const eased = Math.pow(depthT, 1.6);
        return this.groundY + (this.horizonY - this.groundY) * eased;
    }

    // حجم الجسم حسب العمق
    relativeScaleForDepth(depthT) {
        const eased = Math.pow(depthT, 1.6);
        return 1.0 + (0.1 - 1.0) * eased;
    }

    // ---------------------------------------------------------------
    // المنطقة القريبة من اللاعب:
    // منحنى العمق الأصلي بيبطأ جداً في آخر 10 وحدات، والعائق كان
    // بيقف مكانه بعد اللاعب لحد ما يختفي. هنا بنكمّل الحركة لتحت
    // بنفس معدل ثابت (وبيزيد شوية) لحد ما يطلع برة الشاشة.
    // ---------------------------------------------------------------
    nearPassOffset(z) {
        const HZ = this.HIT_Z;
        if (z >= HZ) {
            // قبل اللاعب: تسريع بسيط يمنع الإحساس بالتباطؤ
            const k = Phaser.Math.Clamp((14 - z) / (14 - HZ), 0, 1);
            return k * k * 40;
        }
        // بعد اللاعب: بيكمل لتحت بسرعة ثابتة ويطلع برة الشاشة فوراً
        return 40 + (HZ - z) * 34;
    }

    updateEntityVisual(ent) {
        const depthT = this.depthTForZ(ent.z);
        const laneF = (ent.laneF === undefined) ? ent.lane : ent.laneF;
        const sx = this.laneXAtDepth(laneF, depthT);
        const pass = this.nearPassOffset(ent.z);
        let rel = this.relativeScaleForDepth(depthT);
        if (ent.z < this.HIT_Z) rel = 1 + (this.HIT_Z - ent.z) * 0.10;
        const groundY = this.screenGroundYForDepth(depthT) + pass;

        ent.sprite.setDepth(10 + (1 - depthT) * 40);
        ent.sprite.setDisplaySize(ent.nearWidth * rel, ent.nearHeight * rel);

        if (ent.type === "coin") {
            const lift = (ent.highFrac || 0) * this.scale.height;
            ent.sprite.setPosition(sx, groundY - ent.nearHeight * rel * 1.15 - lift);
        } else if (ent.type === "powerup") {
            // القوة بتعوم فوق الأرض وبتتنفس
            const bob = Math.sin(this.elapsedTime * 4 + ent.bob) * 7 * rel;
            ent.sprite.setPosition(sx, groundY - ent.nearHeight * rel * 1.75 + bob);
            ent.sprite.setAngle(Math.sin(this.elapsedTime * 3 + ent.bob) * 7);
        } else {
            ent.sprite.setPosition(sx, groundY);
        }
    }

    // =========================
    // حركات اللاعب
    // =========================

    changeLane(dir) {
        const next = this.currentLane + dir;
        if (next < 0 || next > 2 || this.isDucking) return;
        this.currentLane = next;
        this.tweens.add({
            targets: this.player,
            x: this.laneXAtDepth(this.currentLane, 0),
            duration: 180, ease: "Sine.easeOut"
        });
    }

    tryJump() {
        // وهي طايرة: السحب لفوق بيرفعها للمستوى الأعلى
        if (this.flyLift > 18) { this.setFlyLevel(2); return; }
        if (this.isJumping || this.isDucking) return;
        this.isJumping = true;
        if (this.hasAnim) this.player.stop();
        else this.player.setTexture("playerJump");
        if (this.registry.get("sfxOn") !== false && this.cache.audio.exists("jump")) this.sound.play("jump");
        this.tweens.add({
            targets: this.player,
            y: this.baseY - this.standHeight * 1.55,
            duration: 300, ease: "Sine.easeOut", yoyo: true,
            onComplete: () => {
                this.isJumping = false;
                this.player.y = this.baseY;
                if (this.hasAnim) this.player.play(this.runAnimKey);
                else this.player.setTexture("playerRun");
            }
        });
    }

    beginDuck() {
        // وهي طايرة: السحب لتحت بينزلها للمستوى الواطي
        if (this.flyLift > 18) { this.setFlyLevel(1); return; }
        if (this.isJumping || this.isDucking) return;
        this.isDucking = true;
        if (this.hasAnim) this.player.stop();
        else this.player.setTexture("playerIdle");
        this.player.setAngle(-9);
        this.tweens.add({
            targets: this.player,
            scaleY: this.baseScaleY * this.duckScaleFactor,
            y: this.groundY - (this.standHeight * this.duckScaleFactor) / 2,
            duration: 150, ease: "Sine.easeOut"
        });
    }

    endDuck() {
        if (!this.isDucking) return;
        this.isDucking = false;
        this.player.setAngle(0);
        if (this.hasAnim) this.player.play(this.runAnimKey);
        else this.player.setTexture("playerRun");
        this.tweens.add({
            targets: this.player,
            scaleY: this.baseScaleY,
            y: this.baseY,
            duration: 150, ease: "Sine.easeOut"
        });
    }

    startSlide(ms) {
        if (this.isJumping) return;
        this.slideUntil = this.time.now + (ms || 750);
        if (!this.isDucking) this.beginDuck();
    }

    // =========================
    // Update loop
    // =========================

    update(time, delta) {

        if (this.gameOver || this.isPaused) return;

        if (Phaser.Input.Keyboard.JustDown(this.cursors.up)) this.tryJump();
        if (Phaser.Input.Keyboard.JustDown(this.cursors.left)) this.changeLane(-1);
        if (Phaser.Input.Keyboard.JustDown(this.cursors.right)) this.changeLane(1);
        if (this.cursors.down.isDown) this.startSlide(250);
        if (this.isDucking && !this.cursors.down.isDown && !this.pointerDown && this.time.now > this.slideUntil) this.endDuck();

        const dt = delta / 1000;

        this.elapsedTime += dt;
        this.zSpeed = Math.min(this.zMaxSpeed, this.zBaseSpeed + this.elapsedTime * this.zRampRate);

        // القوى الخاصة: العدادات والتأثيرات
        this.updatePowerups(dt);
        const speed = this.zSpeed * this.speedMul;

        // إحساس الحركة: الكاميرا بتتحرك ناحية الحارة اللي فيها اللاعب وبتتنفس مع الجري
        const swayTarget = (this.currentLane - 1) * 10;
        this.camSway = Phaser.Math.Linear(this.camSway, swayTarget, 0.05);
        const speedT = Phaser.Math.Clamp((this.zSpeed - this.zBaseSpeed) / (this.zMaxSpeed - this.zBaseSpeed), 0, 1);
        this.cameras.main.scrollX = this.camSway;
        this.cameras.main.scrollY = 0;
        this.drawSpeedLines(dt, Math.min(1, speedT + (this.puScooter > 0 ? 0.35 : 0)));

        // الكاميرا بتتقدم لقدام
        this.updateDolly(dt, speed);

        // الأسفلت بيتحرك ناحية اللاعب
        this.updateRoadScroll(dt, speed);

        // دورة الليل والنهار
        this.updateDayCycle();

        // انيميشن الجري
        if (!this.isJumping && !this.isDucking) {
            if (this.hasAnim && !this.player.anims.isPlaying) this.player.play(this.runAnimKey);
            else if (!this.hasAnim) this.player.setTexture("playerRun");
        }

        // المسافة المقطوعة (بالمتر)
        this.distance += speed * dt;

        // تبديل البيئة كل شوية مسافة (مصر كلها بالتدريج وبترجع من الأول)
        if (this.envFadeT < 0 && this.distance >= this.envNextAt) {
            this.envIndex = (this.envIndex + 1) % this.envKeys.length;
            const incoming = this.envLayers[1 - this.envTopLayer];
            const outgoing = this.envLayers[this.envTopLayer];
            incoming.setTexture(this.envKeys[this.envIndex]);
            incoming.setAlpha(0);
            incoming.setDepth(2);
            outgoing.setDepth(1);
            this.envFadeT = 0;
            this.envNextAt += this.envStepDistance;
        }
        if (this.envFadeT >= 0 && this.envFadeT < 1) {
            this.envFadeT = Math.min(1, this.envFadeT + dt / this.envFadeSeconds);
            const incoming = this.envLayers[1 - this.envTopLayer];
            incoming.setAlpha(this.envFadeT);
            if (this.envFadeT >= 1) {
                this.envTopLayer = 1 - this.envTopLayer;
                this.envFadeT = -1;
            }
        }

        // السكور
        this.score += dt * 12 * this.scoreMul;
        this.scoreText.setText("Score : " + Math.floor(this.score));

        // المهمّات
        this.updateMissions();

        // تحريك العوائق والعملات
        for (let i = this.entities.length - 1; i >= 0; i--) {
            const ent = this.entities[i];
            ent.z -= speed * dt;

            // المغناطيس: بيشفط العملات القريبة
            if (this.puMagnet > 0 && ent.type === "coin" && !ent.resolved
                && Math.abs(this.flyLift / this.scale.height - (ent.highFrac || 0)) < 0.07) {
                const pull = Phaser.Math.Clamp(1 - (ent.z - this.HIT_Z) / 45, 0, 1);
                if (pull > 0) {
                    ent.z -= 26 * pull * dt;
                    ent.laneF = Phaser.Math.Linear(ent.laneF, this.currentLane, Math.min(1, 7 * pull * dt + 0.02));
                }
            }

            this.updateEntityVisual(ent);

            const magnetCoin = this.puMagnet > 0 && ent.type === "coin";
            const airborne = this.flyLift > 18;
            const myFrac = this.flyLift / this.scale.height;
            const heightOk = (ent.type !== "coin") || (Math.abs(myFrac - (ent.highFrac || 0)) < 0.07);
            if (!ent.resolved && !(airborne && ent.type !== "coin") && ent.z <= this.HIT_Z && heightOk && (ent.lane === this.currentLane || magnetCoin)) {
                ent.resolved = true;
                this.resolveEntity(ent, i);
            }

            const offBottom = ent.sprite && ent.sprite.y - ent.sprite.displayHeight > this.scale.height + 60;
            if (ent.z <= this.CLEANUP_Z || offBottom) {
                if (ent.sprite && ent.sprite.active) ent.sprite.destroy();
                this.entities.splice(i, 1);
            }
        }

        // spawn
        this.spawnTimer += delta;
        if (this.spawnTimer >= this.nextSpawnIn) {
            this.spawnTimer = 0;
            // المسافة بين الموجات بتفضل ثابتة بالمتر مهما كانت السرعة
            // (بما فيها دفعة السكوتر)، عشان العوائق والعملات تفضل بنفس التباعد
            this.nextSpawnIn = Phaser.Math.Between(this.diffGapMin, this.diffGapMax) * (this.zBaseSpeed / (this.zSpeed * this.speedMul));
            this.spawnWave();
        }

    }

    // =========================
    // Spawning
    // =========================

    spawnEntity(type, lane, zOffset) {
        const defs = {
            slime: { tex: "slime", w: 82, h: 64 },
            cone:  { tex: "coneTex", w: 64, h: 88 },
            crate: { tex: "crateTex", w: 88, h: 82 },
            barrier:    { tex: "obs_barrier",    w: 160, h: 160 },
            foodcart:   { tex: "obs_foodcart",   w: 150, h: 150 },
            orangecart: { tex: "obs_handcart",   w: 145, h: 145 },
            tuktuk:     { tex: "obs_tuktuk",     w: 150, h: 150 },
            coin:  { tex: "coin", w: 40, h: 40 },
            powerup: { tex: "pu_magnet", w: 62, h: 62 }
        };
        const def = defs[type] || defs.slime;

        const sprite = this.add.image(0, 0, def.tex);
        sprite.setOrigin(0.5, 1);

        const ent = {
            type, lane,
            laneF: lane,
            z: this.SPAWN_Z + (zOffset || 0),
            sprite, resolved: false,
            nearWidth: def.w,
            nearHeight: def.h,
            bob: Math.random() * Math.PI * 2,
            highFrac: (type === "coin" && this.puScooter > 0) ? this.flyFracs[this.flyLevel] : 0,
            dodge: type === "barrier" ? "slide" : ((type === "coin" || type === "powerup") ? null : "jump")
        };
        this.updateEntityVisual(ent);
        this.entities.push(ent);
        return ent;
    }

    // قوة خاصة: مغناطيس / درع / x2 / سكوتر
    spawnPowerup(kind) {
        const pool = ["magnet", "shield", "x2", "scooter"];
        const pu = kind || Phaser.Utils.Array.GetRandom(pool);
        const lane = Phaser.Math.Between(0, 2);
        const ent = this.spawnEntity("powerup", lane, 8);
        ent.pu = pu;
        ent.sprite.setTexture("pu_" + pu);
        ent.nearWidth = 62;
        ent.nearHeight = 62;
        return ent;
    }

    spawnWave() {
        const roll = Math.random();
        const lane = Phaser.Math.Between(0, 2);
        if (roll < 0.09) {
            this.spawnEntity("slime", lane, 0);
        } else if (roll < 0.17) {
            this.spawnEntity("cone", lane, 0);
        } else if (roll < 0.28) {
            this.spawnEntity("crate", lane, 0);
        } else if (roll < 0.46) {
            this.spawnEntity("barrier", lane, 0);
        } else if (roll < 0.58) {
            this.spawnEntity("foodcart", lane, 0);
        } else if (roll < 0.70) {
            this.spawnEntity("orangecart", lane, 0);
        } else if (roll < 0.80) {
            this.spawnEntity("tuktuk", lane, 0);
        } else {
            for (let i = 0; i < 4; i++) this.spawnEntity("coin", lane, i * 5);
        }
        if (Math.random() < 0.3) {
            this.spawnEntity("coin", Phaser.Math.Between(0, 2), 12);
        }
        // قوة خاصة من وقت للتاني
        if (Math.random() < this.puSpawnChance) this.spawnPowerup();
    }

    // =========================
    // Collisions
    // =========================

    resolveEntity(ent, index) {
        if (ent.type === "coin") {
            ent.sprite.destroy();
            this.entities.splice(index, 1);
            if (this.registry.get("sfxOn") !== false && this.cache.audio.exists("coinSound")) this.sound.play("coinSound");
            this.score += 15 * this.scoreMul;
            this.coinsCollected++;
            this.coinsText.setText("Coins : " + this.coinsCollected);
            return;
        }
        if (ent.type === "powerup") {
            const kind = ent.pu;
            ent.sprite.destroy();
            this.entities.splice(index, 1);
            this.activatePowerup(kind);
            return;
        }
        if (ent.dodge === "jump" && this.isJumping) return;
        if (ent.dodge === "slide" && this.isDucking) return;

        // السكوتر بيكسر العوائق ولا بيخسر أرواح
        if (this.puScooter > 0) {
            this.smashObstacle(ent, index);
            return;
        }

        this.applyHit();
    }

    smashObstacle(ent, index) {
        const x = ent.sprite.x;
        const y = ent.sprite.y;
        ent.sprite.destroy();
        this.entities.splice(index, 1);
        this.score += 5 * this.scoreMul;
        this.burstFx(x, y, 0x69f0ae);
        this.cameras.main.shake(90, 0.004);
    }

    applyHit() {
        if (this.invincible) return;

        // الدرع بيمتص الضربة الواحدة
        if (this.shieldOn) {
            this.shieldOn = false;
            this.breakShieldFx();
            this.invincible = true;
            this.time.delayedCall(700, () => { this.invincible = false; });
            return;
        }

        this.lives--;
        this.lifeText.setText("Lives : " + this.lives);
        this.invincible = true;
        this.cameras.main.shake(180, 0.008);
        this.player.setTint(0xff0000);
        this.time.delayedCall(500, () => {
            this.player.clearTint();
            this.invincible = false;
        });
        if (this.lives <= 0) {
            if (this.registry.get("sfxOn") !== false && this.cache.audio.exists("gameOver")) this.sound.play("gameOver");
            this.showGameOver();
        }
    }

    // =========================
    // الأسفلت بيتحرك ناحية اللاعب
    // =========================
    updateRoadScroll(dt, speedOverride) {
        const g = this.roadGfx;
        g.clear();
        const speed = (speedOverride === undefined) ? this.zSpeed : speedOverride;

        for (const d of this.roadDashes) {
            d.z -= speed * dt;
            if (d.z < 0) d.z += this.SPAWN_Z;

            const zA = d.z;
            const zB = d.z + this.dashLenZ;
            if (zB > this.SPAWN_Z) continue;

            const dA = this.depthTForZ(zA);
            const dB = this.depthTForZ(zB);
            const yA0 = this.roadYForDepth(dA);
            const yB0 = this.roadYForDepth(dB);
            if (yA0 > this.scale.height + 120) continue;

            const yA = this.zoomY(yA0);
            const yB = this.zoomY(yB0);
            const hA = this.edgeHalfAtY(yA0) * this.bgZoom;
            const hB = this.edgeHalfAtY(yB0) * this.bgZoom;
            const wA = 9 * (hA / this.edgeNearHalf);
            const wB = 9 * (hB / this.edgeNearHalf);
            const alpha = 0.72 * (1 - Math.pow(dA, 2.2));

            g.fillStyle(0xf4f4ee, alpha);
            for (const side of [-1, 1]) {
                const xA = this.cxRoad + side * hA;
                const xB = this.cxRoad + side * hB;
                g.fillPoints([
                    { x: xA - wA / 2, y: yA },
                    { x: xA + wA / 2, y: yA },
                    { x: xB + wB / 2, y: yB },
                    { x: xB - wB / 2, y: yB }
                ], true);
            }
        }
    }

    // =========================
    // الليل والنهار
    // =========================
    updateDayCycle() {
        const phase = (this.elapsedTime / this.dayCycleSeconds) % 1;
        const stops = this.dayStops;
        let a = stops[0], b = stops[stops.length - 1];
        for (let i = 0; i < stops.length - 1; i++) {
            if (phase >= stops[i].t && phase <= stops[i + 1].t) { a = stops[i]; b = stops[i + 1]; break; }
        }
        const span = (b.t - a.t) || 1;
        const k = Phaser.Math.Clamp((phase - a.t) / span, 0, 1);
        const ca = Phaser.Display.Color.ValueToColor(a.color);
        const cb = Phaser.Display.Color.ValueToColor(b.color);
        const mix = Phaser.Display.Color.Interpolate.ColorWithColor(ca, cb, 100, Math.round(k * 100));
        this.timeOverlay.setFillStyle(Phaser.Display.Color.GetColor(mix.r, mix.g, mix.b), 1);
        this.timeOverlay.setAlpha(Phaser.Math.Linear(a.a, b.a, k));
    }

    // =========================
    // رسم أشكال العوائق (من غير ملفات صور)
    // =========================
    buildObstacleTextures() {
        if (this.textures.exists("crateTex")) return;
        const g = this.make.graphics({ x: 0, y: 0, add: false });


        // ---- كون (مخروط مرور) ----
        g.clear();
        g.fillStyle(0x000000, 0.18);
        g.fillEllipse(100, 188, 130, 26);
        g.fillStyle(0xff6d00, 1);
        g.fillTriangle(100, 26, 46, 182, 154, 182);
        g.fillStyle(0xffffff, 1);
        g.fillRect(66, 104, 68, 26);
        g.fillStyle(0xe05a00, 1);
        g.fillRect(52, 176, 96, 20);
        g.fillStyle(0xffffff, 0.35);
        g.fillTriangle(100, 26, 88, 182, 100, 182);
        g.generateTexture("coneTex", 200, 200);

        // ---- صندوق خشب ----
        g.clear();
        g.fillStyle(0x000000, 0.18);
        g.fillEllipse(100, 190, 152, 22);
        // وش الصندوق
        g.fillStyle(0xb07a3f, 1);
        g.fillRect(30, 74, 140, 114);
        // السطح العلوي (إحساس 3D)
        g.fillStyle(0xd39a58, 1);
        g.fillPoints([
            { x: 30, y: 74 }, { x: 52, y: 52 }, { x: 192, y: 52 }, { x: 170, y: 74 }
        ], true);
        // ألواح أفقية
        g.fillStyle(0x8d5c2b, 1);
        g.fillRect(30, 108, 140, 7);
        g.fillRect(30, 145, 140, 7);
        // حواف
        g.fillStyle(0x6d4520, 1);
        g.fillRect(30, 74, 8, 114);
        g.fillRect(162, 74, 8, 114);
        g.fillRect(30, 180, 140, 8);
        g.fillStyle(0xe0c090, 0.55);
        g.fillRect(40, 82, 122, 5);
        g.generateTexture("crateTex", 200, 200);

        g.destroy();
    }


    // =========================
    // حواجز الشارع الجديدة (مرسومة بالكود، نفس ستايل اللعبة)
    // =========================
    buildStreetObstacleTextures() {
        const S = 200;

        const mk = (key, draw) => {
            if (this.textures.exists(key)) return;
            const tex = this.textures.createCanvas(key, S, S);
            const ctx = tex.getContext();
            ctx.clearRect(0, 0, S, S);
            ctx.lineJoin = "round";
            ctx.lineCap = "round";
            draw(ctx);
            tex.refresh();
        };

        const shadow = (ctx, w, h, y, a) => {
            ctx.beginPath();
            ctx.ellipse(100, y, w / 2, h / 2, 0, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(0,0,0," + a + ")";
            ctx.fill();
        };

        const rr = (ctx, x, y, w, h, r) => {
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.arcTo(x + w, y, x + w, y + h, r);
            ctx.arcTo(x + w, y + h, x, y + h, r);
            ctx.arcTo(x, y + h, x, y, r);
            ctx.arcTo(x, y, x + w, y, r);
            ctx.closePath();
        };

        // خط نحيف وهادي بدل الخط الأسود التخين
        const outline = (ctx, w) => {
            ctx.lineWidth = (w || 7) * 0.45;
            ctx.strokeStyle = "rgba(40,30,25,0.28)";
            ctx.stroke();
        };

    mk("obs_tuktuk", (ctx) => {
        shadow(ctx, 150, 24, 186, 0.22);

        // عجل
        ctx.fillStyle = "#20242b";
        rr(ctx, 40, 140, 34, 40, 12); ctx.fill(); outline(ctx, 5);
        rr(ctx, 126, 140, 34, 40, 12); ctx.fill(); outline(ctx, 5);

        // جسم
        const body = ctx.createLinearGradient(0, 70, 0, 165);
        body.addColorStop(0, "#ffe066");
        body.addColorStop(0.55, "#ffc107");
        body.addColorStop(1, "#e08e00");
        ctx.fillStyle = body;
        rr(ctx, 46, 74, 108, 92, 18); ctx.fill(); outline(ctx);

        // سقف
        const roof = ctx.createLinearGradient(0, 34, 0, 80);
        roof.addColorStop(0, "#e53935");
        roof.addColorStop(1, "#9e1b18");
        ctx.fillStyle = roof;
        rr(ctx, 38, 34, 124, 44, 14); ctx.fill(); outline(ctx);

        // إزاز
        const glass = ctx.createLinearGradient(0, 84, 0, 128);
        glass.addColorStop(0, "#d6f2ff");
        glass.addColorStop(1, "#7cc4e8");
        ctx.fillStyle = glass;
        rr(ctx, 62, 86, 76, 44, 10); ctx.fill(); outline(ctx, 5);
        ctx.beginPath();
        ctx.moveTo(70, 92); ctx.lineTo(92, 92); ctx.lineTo(76, 122); ctx.lineTo(66, 122);
        ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.fill();

        // كشاف
        ctx.beginPath(); ctx.arc(100, 146, 15, 0, Math.PI * 2);
        ctx.fillStyle = "#fff8d6"; ctx.fill(); outline(ctx, 5);
        ctx.beginPath(); ctx.arc(100, 146, 7, 0, Math.PI * 2);
        ctx.fillStyle = "#ffd54f"; ctx.fill();

        // إكصدام
        ctx.fillStyle = "#4a5058";
        rr(ctx, 44, 158, 112, 14, 6); ctx.fill(); outline(ctx, 5);

        // مرايات
        ctx.fillStyle = "#ffc107";
        rr(ctx, 30, 86, 14, 10, 4); ctx.fill(); outline(ctx, 4);
        rr(ctx, 156, 86, 14, 10, 4); ctx.fill(); outline(ctx, 4);
    });
    mk("obs_foodcart", (ctx) => {
        shadow(ctx, 150, 24, 186, 0.22);

        // عجل
        ctx.fillStyle = "#2b2f36";
        ctx.beginPath(); ctx.arc(48, 164, 20, 0, Math.PI * 2); ctx.fill(); outline(ctx, 5);
        ctx.beginPath(); ctx.arc(152, 164, 20, 0, Math.PI * 2); ctx.fill(); outline(ctx, 5);
        ctx.fillStyle = "#8d949c";
        ctx.beginPath(); ctx.arc(48, 164, 7, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(152, 164, 7, 0, Math.PI * 2); ctx.fill();

        // جسم خشب
        const wood = ctx.createLinearGradient(0, 108, 0, 168);
        wood.addColorStop(0, "#c98a4b");
        wood.addColorStop(1, "#8a5a28");
        ctx.fillStyle = wood;
        rr(ctx, 34, 108, 132, 56, 8); ctx.fill(); outline(ctx);
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(34, 128, 132, 5);
        ctx.fillRect(34, 148, 132, 5);

        // مظلة مخططة
        ctx.fillStyle = "#fafafa";
        ctx.beginPath();
        ctx.moveTo(24, 62); ctx.lineTo(176, 62); ctx.lineTo(158, 30); ctx.lineTo(42, 30);
        ctx.closePath(); ctx.fill(); outline(ctx);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(24, 62); ctx.lineTo(176, 62); ctx.lineTo(158, 30); ctx.lineTo(42, 30);
        ctx.closePath(); ctx.clip();
        ctx.fillStyle = "#e53935";
        for (let i = 0; i < 5; i++) ctx.fillRect(28 + i * 32, 26, 16, 40);
        ctx.restore();
        ctx.beginPath();
        ctx.moveTo(24, 62); ctx.lineTo(176, 62); ctx.lineTo(158, 30); ctx.lineTo(42, 30);
        ctx.closePath(); outline(ctx);

        // أعمدة المظلة
        ctx.strokeStyle = "#6d4520"; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(46, 62); ctx.lineTo(46, 110); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(154, 62); ctx.lineTo(154, 110); ctx.stroke();

        // حلّة فوق
        const pot = ctx.createLinearGradient(0, 84, 0, 112);
        pot.addColorStop(0, "#e6edf3");
        pot.addColorStop(1, "#9aa7b3");
        ctx.fillStyle = pot;
        rr(ctx, 66, 84, 68, 26, 8); ctx.fill(); outline(ctx, 5);
        ctx.fillStyle = "#7f8b96";
        rr(ctx, 60, 104, 80, 8, 4); ctx.fill(); outline(ctx, 4);

        // بخار
        ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(86, 78); ctx.quadraticCurveTo(78, 62, 88, 50); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(112, 78); ctx.quadraticCurveTo(120, 62, 110, 48); ctx.stroke();
    });
    mk("obs_barrier", (ctx) => {
        shadow(ctx, 160, 22, 186, 0.22);

        // قوائم
        ctx.fillStyle = "#4a5058";
        rr(ctx, 34, 96, 16, 86, 6); ctx.fill(); outline(ctx, 5);
        rr(ctx, 150, 96, 16, 86, 6); ctx.fill(); outline(ctx, 5);
        ctx.fillStyle = "#6b7480";
        rr(ctx, 22, 168, 40, 14, 6); ctx.fill(); outline(ctx, 4);
        rr(ctx, 138, 168, 40, 14, 6); ctx.fill(); outline(ctx, 4);

        // العارضة العلوية
        ctx.fillStyle = "#fafafa";
        rr(ctx, 18, 74, 164, 34, 8); ctx.fill();
        ctx.save();
        rr(ctx, 18, 74, 164, 34, 8); ctx.clip();
        ctx.fillStyle = "#e53935";
        for (let i = -1; i < 6; i++) {
            ctx.beginPath();
            ctx.moveTo(18 + i * 34, 108);
            ctx.lineTo(18 + i * 34 + 18, 108);
            ctx.lineTo(18 + i * 34 + 44, 74);
            ctx.lineTo(18 + i * 34 + 26, 74);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
        rr(ctx, 18, 74, 164, 34, 8); outline(ctx, 6);

        // العارضة السفلية
        ctx.fillStyle = "#fafafa";
        rr(ctx, 30, 132, 140, 22, 6); ctx.fill();
        ctx.save();
        rr(ctx, 30, 132, 140, 22, 6); ctx.clip();
        ctx.fillStyle = "#e53935";
        for (let i = -1; i < 5; i++) ctx.fillRect(30 + i * 34, 132, 17, 22);
        ctx.restore();
        rr(ctx, 30, 132, 140, 22, 6); outline(ctx, 5);

        // لمبات
        ctx.fillStyle = "#ffb300";
        ctx.beginPath(); ctx.arc(52, 66, 10, 0, Math.PI * 2); ctx.fill(); outline(ctx, 4);
        ctx.beginPath(); ctx.arc(148, 66, 10, 0, Math.PI * 2); ctx.fill(); outline(ctx, 4);
    });
    mk("obs_handcart", (ctx) => {
        shadow(ctx, 160, 24, 186, 0.22);

        // عجل
        ctx.fillStyle = "#2b2f36";
        ctx.beginPath(); ctx.arc(58, 166, 22, 0, Math.PI * 2); ctx.fill(); outline(ctx, 5);
        ctx.beginPath(); ctx.arc(142, 166, 22, 0, Math.PI * 2); ctx.fill(); outline(ctx, 5);
        ctx.fillStyle = "#8d949c";
        ctx.beginPath(); ctx.arc(58, 166, 8, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(142, 166, 8, 0, Math.PI * 2); ctx.fill();

        // هيكل
        ctx.fillStyle = "#7d5a3c";
        rr(ctx, 34, 140, 132, 16, 5); ctx.fill(); outline(ctx, 5);
        ctx.strokeStyle = "#6d4520"; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(44, 140); ctx.lineTo(58, 100); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(156, 140); ctx.lineTo(142, 100); ctx.stroke();

        // صناديق
        const crate = (x, y, w, h, c1, c2) => {
            const g = ctx.createLinearGradient(0, y, 0, y + h);
            g.addColorStop(0, c1); g.addColorStop(1, c2);
            ctx.fillStyle = g;
            rr(ctx, x, y, w, h, 6); ctx.fill(); outline(ctx, 5);
        };
        crate(46, 96, 54, 46, "#d8a35f", "#a4742f");
        crate(102, 104, 52, 38, "#d8a35f", "#a4742f");

        // برتقان
        ctx.fillStyle = "#ff8f1f";
        for (const [x, y] of [[58, 90], [74, 86], [90, 90], [66, 100], [84, 100], [112, 98], [128, 94], [142, 98], [120, 106], [136, 106]]) {
            ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 3; ctx.stroke();
        }

        // مسكة
        ctx.strokeStyle = "#4a5058"; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(160, 140); ctx.lineTo(176, 118); ctx.stroke();
    });
    }

    // =========================
    // القوى الخاصة: الرسم والعدادات والتأثيرات
    // =========================

    // أيقونات القوى (نفس شكل العملة اللامعة)
    buildPowerupTextures() {

        const drawBadge = (key, c1, c2, iconFn) => {
            if (this.textures.exists(key)) return;
            const size = 200;
            const tex = this.textures.createCanvas(key, size, size);
            const ctx = tex.getContext();
            const cx = size / 2, cy = size / 2, r = 88;

            ctx.clearRect(0, 0, size, size);

            // ظل تحت الشارة
            ctx.beginPath();
            ctx.arc(cx, cy + 8, r, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(0,0,0,0.20)";
            ctx.fill();

            // جسم الشارة
            const grad = ctx.createRadialGradient(cx - 26, cy - 34, 18, cx, cy, r);
            grad.addColorStop(0, c1);
            grad.addColorStop(1, c2);
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.lineWidth = 9;
            ctx.strokeStyle = "rgba(0,0,0,0.30)";
            ctx.stroke();

            // حلقة داخلية
            ctx.beginPath();
            ctx.arc(cx, cy, r - 14, 0, Math.PI * 2);
            ctx.lineWidth = 5;
            ctx.strokeStyle = "rgba(255,255,255,0.45)";
            ctx.stroke();

            // لمعة فوق
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, r - 6, 0, Math.PI * 2);
            ctx.clip();
            const gl = ctx.createLinearGradient(0, 14, 0, 108);
            gl.addColorStop(0, "rgba(255,255,255,0.55)");
            gl.addColorStop(1, "rgba(255,255,255,0)");
            ctx.beginPath();
            ctx.ellipse(cx, 34, 74, 40, 0, 0, Math.PI * 2);
            ctx.fillStyle = gl;
            ctx.fill();
            ctx.restore();

            iconFn(ctx, cx, cy);
            tex.refresh();
        };

        // ---- مغناطيس ----
        drawBadge("pu_magnet", "#ff8a80", "#c62828", (ctx, cx, cy) => {
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.beginPath();
            ctx.moveTo(cx - 34, cy - 40);
            ctx.lineTo(cx - 34, cy + 2);
            ctx.arc(cx, cy + 2, 34, Math.PI, 0, true);
            ctx.lineTo(cx + 34, cy - 40);
            ctx.lineWidth = 30;
            ctx.strokeStyle = "rgba(0,0,0,0.32)";
            ctx.stroke();
            ctx.lineWidth = 22;
            ctx.strokeStyle = "#ffffff";
            ctx.stroke();
            // أطراف معدنية
            ctx.fillStyle = "#ffe082";
            ctx.fillRect(cx - 45, cy - 52, 22, 20);
            ctx.fillRect(cx + 23, cy - 52, 22, 20);
            ctx.strokeStyle = "rgba(0,0,0,0.32)";
            ctx.lineWidth = 4;
            ctx.strokeRect(cx - 45, cy - 52, 22, 20);
            ctx.strokeRect(cx + 23, cy - 52, 22, 20);
        });

        // ---- درع ----
        drawBadge("pu_shield", "#90caf9", "#1565c0", (ctx, cx, cy) => {
            ctx.beginPath();
            ctx.moveTo(cx, cy - 50);
            ctx.quadraticCurveTo(cx + 44, cy - 38, cx + 44, cy - 8);
            ctx.quadraticCurveTo(cx + 44, cy + 26, cx, cy + 50);
            ctx.quadraticCurveTo(cx - 44, cy + 26, cx - 44, cy - 8);
            ctx.quadraticCurveTo(cx - 44, cy - 38, cx, cy - 50);
            ctx.closePath();
            ctx.fillStyle = "#ffffff";
            ctx.fill();
            ctx.lineWidth = 7;
            ctx.strokeStyle = "rgba(0,0,0,0.32)";
            ctx.stroke();
            // علامة صح
            ctx.beginPath();
            ctx.moveTo(cx - 20, cy + 2);
            ctx.lineTo(cx - 4, cy + 18);
            ctx.lineTo(cx + 22, cy - 16);
            ctx.lineWidth = 12;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.strokeStyle = "#1e88e5";
            ctx.stroke();
        });

        // ---- x2 ----
        drawBadge("pu_x2", "#ffe082", "#ef6c00", (ctx, cx, cy) => {
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.font = "bold italic 96px Arial, Helvetica, sans-serif";
            ctx.lineWidth = 12;
            ctx.strokeStyle = "rgba(0,0,0,0.32)";
            ctx.strokeText("x2", cx, cy + 4);
            ctx.fillStyle = "#ffffff";
            ctx.fillText("x2", cx, cy + 4);
        });

        // ---- هوفر بورد ----
        drawBadge("pu_scooter", "#a5ffd6", "#00897b", (ctx, cx, cy) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            // اللوح
            ctx.beginPath();
            ctx.ellipse(0, 10, 56, 17, 0, 0, Math.PI * 2);
            ctx.fillStyle = "#ffffff";
            ctx.fill();
            ctx.lineWidth = 7;
            ctx.strokeStyle = "rgba(0,0,0,0.32)";
            ctx.stroke();
            // سطح علوي
            ctx.beginPath();
            ctx.ellipse(0, 2, 42, 8, 0, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(0,150,136,0.35)";
            ctx.fill();
            // سهم لفوق (إحساس الطفو)
            ctx.beginPath();
            ctx.moveTo(0, -18);
            ctx.lineTo(0, -46);
            ctx.lineWidth = 10;
            ctx.strokeStyle = "#ffffff";
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-16, -34);
            ctx.lineTo(0, -50);
            ctx.lineTo(16, -34);
            ctx.stroke();
            ctx.restore();
        });

        // ---- حلقة التأثير ----
        if (!this.textures.exists("fxRing")) {
            const t2 = this.textures.createCanvas("fxRing", 200, 200);
            const c2 = t2.getContext();
            c2.beginPath();
            c2.arc(100, 100, 86, 0, Math.PI * 2);
            c2.lineWidth = 12;
            c2.strokeStyle = "#ffffff";
            c2.stroke();
            t2.refresh();
        }
    }

    // لوح السكوتر اللي بيركبه اللاعب
    buildBoardTexture() {
        if (this.textures.exists("boardTex")) return;
        const w = 220, h = 110;
        const tex = this.textures.createCanvas("boardTex", w, h);
        const ctx = tex.getContext();
        const cx = w / 2, cy = h / 2;

        // هالة
        const halo = ctx.createRadialGradient(cx, cy + 8, 6, cx, cy + 8, 104);
        halo.addColorStop(0, "rgba(80,255,220,0.55)");
        halo.addColorStop(1, "rgba(80,255,220,0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 8, 106, 50, 0, 0, Math.PI * 2);
        ctx.fill();

        // جسم اللوح
        const g = ctx.createLinearGradient(0, cy - 34, 0, cy + 30);
        g.addColorStop(0, "#b6fff0");
        g.addColorStop(0.35, "#3ce0c0");
        g.addColorStop(0.7, "#0e9c88");
        g.addColorStop(1, "#04564d");
        ctx.beginPath();
        ctx.ellipse(cx, cy, 100, 34, 0, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.lineWidth = 7;
        ctx.strokeStyle = "rgba(0,40,35,0.6)";
        ctx.stroke();

        // حد أبيض لامع
        ctx.beginPath();
        ctx.ellipse(cx, cy - 2, 96, 30, 0, 0, Math.PI * 2);
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(255,255,255,0.75)";
        ctx.stroke();

        // سطح علوي لامع
        ctx.beginPath();
        ctx.ellipse(cx, cy - 12, 76, 13, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.fill();

        // فتحات الدفع
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        for (const dx of [-62, 0, 62]) {
            ctx.beginPath();
            ctx.ellipse(cx + dx, cy + 20, 14, 6, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        tex.refresh();
    }

    // شريط القوى اللي بيبان فوق الشمال
    buildPowerupHud() {
        this.puHudItems = {};
        const defs = [
            { key: "magnet",  tex: "pu_magnet",  label: "MAGNET" },
            { key: "shield",  tex: "pu_shield",  label: "SHIELD" },
            { key: "x2",      tex: "pu_x2",      label: "SCORE x2" },
            { key: "scooter", tex: "pu_scooter", label: "BOARD LO" }
        ];

        const w = 158, h = 50;

        for (const d of defs) {
            const c = this.add.container(10, 150).setDepth(101).setVisible(false);

            const bg = this.add.graphics();
            bg.fillStyle(0x000000, 0.42);
            bg.fillRoundedRect(0, 0, w, h, 10);
            bg.lineStyle(2, 0xffffff, 0.22);
            bg.strokeRoundedRect(0, 0, w, h, 10);

            const icon = this.add.image(27, h / 2, d.tex).setDisplaySize(34, 34);
            const label = this.add.text(50, 7, d.label, {
                fontSize: "14px", fontStyle: "bold", color: "#ffffff"
            }).setOrigin(0, 0);
            const timeText = this.add.text(w - 8, 7, "", {
                fontSize: "14px", fontStyle: "bold", color: "#ffe082"
            }).setOrigin(1, 0);

            const barBg = this.add.graphics();
            barBg.fillStyle(0xffffff, 0.18);
            barBg.fillRoundedRect(50, 32, 98, 8, 4);

            const bar = this.add.graphics();
            bar.fillStyle(0x69f0ae, 1);
            bar.fillRoundedRect(0, 0, 98, 8, 4);
            bar.x = 50;
            bar.y = 32;

            c.add([bg, icon, label, timeText, barBg, bar]);
            this.puHudItems[d.key] = { container: c, bar, timeText, label };
        }
    }

    updatePowerupHud() {
        const rows = [
            { key: "magnet",  on: this.puMagnet > 0,  t: this.puMagnet,  max: this.puDurations.magnet },
            { key: "shield",  on: this.shieldOn,      t: 1,              max: 1 },
            { key: "x2",      on: this.puX2 > 0,      t: this.puX2,      max: this.puDurations.x2 },
            { key: "scooter", on: this.puScooter > 0, t: this.puScooter, max: this.puDurations.scooter }
        ];

        let i = 0;
        for (const r of rows) {
            const item = this.puHudItems[r.key];
            if (!item) continue;
            item.container.setVisible(r.on);
            if (!r.on) continue;
            item.container.y = 148 + i * 56;
            i++;
            if (r.key === "scooter") {
                item.label.setText(this.flyLevel === 2 ? "BOARD HI" : "BOARD LO");
            }
            if (r.key === "shield") {
                item.bar.scaleX = 1;
                item.timeText.setText("1 HIT");
            } else {
                item.bar.scaleX = Phaser.Math.Clamp(r.t / r.max, 0, 1);
                item.timeText.setText(Math.ceil(r.t) + "s");
            }
        }
    }

    activatePowerup(kind) {
        if (this.registry.get("sfxOn") !== false && this.cache.audio.exists("coinSound")) this.sound.play("coinSound");
        this.powerupsTaken++;

        if (kind === "magnet") this.puMagnet = this.puDurations.magnet;
        else if (kind === "x2") this.puX2 = this.puDurations.x2;
        else if (kind === "shield") this.shieldOn = true;
        else if (kind === "scooter") {
            this.puScooter = this.puDurations.scooter;
            this.flyLevel = 1;
            this.boardSprite.setVisible(true);
        }

        this.scoreMul = this.puX2 > 0 ? 2 : 1;

        const colors = { magnet: 0xff5252, shield: 0x4fc3f7, x2: 0xffd54f, scooter: 0x69f0ae };
        const labels = { magnet: "MAGNET!", shield: "SHIELD!", x2: "SCORE x2!", scooter: "HOVERBOARD!" };
        const textColors = { magnet: "#ff8a80", shield: "#82d4ff", x2: "#ffd54f", scooter: "#69f0ae" };

        this.burstFx(this.player.x, this.player.y, colors[kind] || 0xffffff);

        const w = this.scale.width, h = this.scale.height;
        const t = this.add.text(w / 2, h * 0.40, labels[kind] || "", {
            fontSize: "34px", fontStyle: "bold", color: textColors[kind] || "#ffffff",
            stroke: "#000000", strokeThickness: 6
        }).setOrigin(0.5).setDepth(160);

        this.tweens.add({
            targets: t, y: h * 0.33, alpha: 0, duration: 950, ease: "Sine.easeOut",
            onComplete: () => t.destroy()
        });
    }

    // تغيير مستوى الطيران (1 = واطي، 2 = عالي)
    setFlyLevel(level) {
        if (this.flyLift <= 18) return;
        if (this.flyLevel === level) return;
        this.flyLevel = level;

        if (this.registry.get("sfxOn") !== false && this.cache.audio.exists("jump")) {
            this.sound.play("jump", { volume: 0.35 });
        }

        this.burstFx(this.player.x, this.player.y + this.player.displayHeight * 0.4,
            level === 2 ? 0x9bffe4 : 0x80d8ff);

        const label = this.add.text(this.player.x, this.player.y - this.player.displayHeight * 0.7,
            level === 2 ? "HIGHER" : "LOWER", {
                fontSize: "20px", fontStyle: "bold", color: level === 2 ? "#9bffe4" : "#bde3ff",
                stroke: "#000000", strokeThickness: 4
            }).setOrigin(0.5).setDepth(160);

        this.tweens.add({
            targets: label, y: label.y - 26, alpha: 0, duration: 620, ease: "Sine.easeOut",
            onComplete: () => label.destroy()
        });
    }

    updatePowerups(dt) {
        if (this.puMagnet > 0) this.puMagnet = Math.max(0, this.puMagnet - dt);
        if (this.puX2 > 0) this.puX2 = Math.max(0, this.puX2 - dt);

        if (this.puScooter > 0) {
            this.puScooter = Math.max(0, this.puScooter - dt);
            if (this.puScooter === 0) this.boardSprite.setVisible(false);
        }

        this.scoreMul = this.puX2 > 0 ? 2 : 1;
        this.speedMul = this.puScooter > 0 ? this.zScooterMul : 1;

        // الطيران: على السكوتر جوري بتطلع فوق الطريق
        const targetLift = this.puScooter > 0 ? this.scale.height * this.flyFracs[this.flyLevel] : 0;
        this.flyLift = Phaser.Math.Linear(this.flyLift, targetLift, 0.075);
        if (this.flyLift < 0.8) this.flyLift = 0;

        if (this.flyLift > 0) {
            this.player.y = this.baseY - this.flyLift + Math.sin(this.elapsedTime * 2.6) * 5;
        } else if (!this.isJumping && !this.isDucking) {
            this.player.y = this.baseY;
        }

        if (this.puScooter > 0) {
            this.boardSprite.setVisible(true);
            this.boardSprite.x = this.player.x;
            this.boardSprite.y = this.player.y + this.player.displayHeight * 0.42 + 8;
            this.boardSprite.setAlpha(Math.min(1, this.puScooter / 0.5));
        }

        this.drawPlayerFx();
        this.updatePowerupHud();
    }

    // هالة الدرع والمغناطيس والغبار حوالين اللاعب
    drawPlayerFx() {
        const g = this.playerFx;
        g.clear();

        const px = this.player.x;
        const py = this.player.y;
        const ph = this.player.displayHeight;

        if (this.shieldOn) {
            const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTime * 6);
            g.fillStyle(0x66d9ff, 0.10 + pulse * 0.06);
            g.fillEllipse(px, py, ph * 1.05, ph * 1.45);
            g.lineStyle(4, 0x9be7ff, 0.55 + pulse * 0.35);
            g.strokeEllipse(px, py, ph * 1.05, ph * 1.45);
        }

        if (this.puMagnet > 0) {
            const p2 = 0.5 + 0.5 * Math.sin(this.elapsedTime * 9);
            g.lineStyle(3, 0xff8a80, 0.30 + p2 * 0.35);
            g.strokeEllipse(px, this.groundY - 8, ph * 1.7 + p2 * 34, ph * 0.6 + p2 * 12);
        }

        // ظل على الأرض عشان يبان إنها طايرة
        if (this.flyLift > 5) {
            const k = Phaser.Math.Clamp(this.flyLift / (this.scale.height * this.flyFracs[2]), 0, 1);
            g.fillStyle(0x000000, 0.30 * (1 - k * 0.55));
            g.fillEllipse(px, this.groundY + 6, ph * (1.15 - k * 0.35), ph * (0.30 - k * 0.10));
        }

        if (this.puScooter > 0) {
            const feetY = py + ph * 0.42 + 10;
            for (let i = 0; i < 6; i++) {
                const t = (this.elapsedTime * 2.2 + i * 0.17) % 1;
                const dx = -26 - t * 78 + (i % 2 === 0 ? 8 : -8);
                g.fillStyle(0x9bffe4, (1 - t) * 0.34);
                g.fillCircle(px + dx, feetY - t * 16, 4 + t * 7);
            }
        }
    }

    burstFx(x, y, color) {
        const ring = this.add.image(x, y, "fxRing").setDepth(130).setTint(color).setAlpha(0.9);
        ring.setDisplaySize(70, 70);
        const s0 = ring.scaleX;
        this.tweens.add({
            targets: ring,
            scaleX: s0 * 3.2, scaleY: s0 * 3.2, alpha: 0,
            duration: 500, ease: "Sine.easeOut",
            onComplete: () => ring.destroy()
        });
    }

    breakShieldFx() {
        this.burstFx(this.player.x, this.player.y, 0x4fc3f7);
        this.cameras.main.shake(140, 0.006);
        this.player.setTint(0x9be7ff);
        this.time.delayedCall(220, () => this.player.clearTint());
    }

    // =========================
    // خطوط السرعة
    // =========================
    drawSpeedLines(dt, speedT) {
        const g = this.speedLines;
        g.clear();
        const cx = this.scale.width / 2;
        const cy = this.horizonY;
        const maxR = Math.max(this.scale.width, this.scale.height) * 0.95;
        g.lineStyle(2, 0xffffff, 0.06 + speedT * 0.34);
        for (const L of this.lineData) {
            L.r += dt * (0.30 + speedT * 0.85);
            if (L.r > 1) {
                L.r = 0;
                L.a = Phaser.Math.FloatBetween(Math.PI * 0.18, Math.PI * 0.82);
                L.len = Phaser.Math.FloatBetween(0.10, 0.22);
            }
            const dx = Math.cos(L.a);
            const dy = Math.sin(L.a) * 0.6;
            const r1 = L.r * maxR;
            const r2 = (L.r + L.len) * maxR;
            g.lineBetween(cx + dx * r1, cy + dy * r1, cx + dx * r2, cy + dy * r2);
        }
    }


    // =========================
    // المهمّات
    // =========================
    buildMissions() {
        this.missions = [
            { id: "coins", label: "COINS",     target: 20,  reward: "+1 LIFE", done: false, value: 0 },
            { id: "run",   label: "RUN",       target: 400, reward: "+500",    done: false, value: 0 },
            { id: "power", label: "POWER-UPS", target: 3,   reward: "SHIELD",  done: false, value: 0 }
        ];

        const w = 150, h = 28, gap = 6;
        const x = this.scale.width - w - 10;
        const top = 72;

        this.missionRows = [];

        this.missions.forEach((m, i) => {
            const c = this.add.container(x, top + i * (h + gap)).setDepth(101);

            const bg = this.add.graphics();
            bg.fillStyle(0x000000, 0.40);
            bg.fillRoundedRect(0, 0, w, h, 8);
            bg.lineStyle(2, 0xffffff, 0.18);
            bg.strokeRoundedRect(0, 0, w, h, 8);

            const label = this.add.text(8, 3, m.label, {
                fontSize: "11px", fontStyle: "bold", color: "#ffffff"
            }).setOrigin(0, 0);

            const prog = this.add.text(w - 8, 3, "", {
                fontSize: "11px", fontStyle: "bold", color: "#ffe082"
            }).setOrigin(1, 0);

            const barBg = this.add.graphics();
            barBg.fillStyle(0xffffff, 0.16);
            barBg.fillRoundedRect(8, 19, w - 16, 5, 3);

            const bar = this.add.graphics();
            bar.fillStyle(0x69f0ae, 1);
            bar.fillRoundedRect(0, 0, w - 16, 5, 3);
            bar.x = 8;
            bar.y = 19;

            c.add([bg, label, prog, barBg, bar]);
            this.missionRows.push({ m, container: c, prog, bar });
        });
    }

    updateMissions() {
        const vals = {
            coins: this.coinsCollected,
            run: Math.floor(this.distance),
            power: this.powerupsTaken
        };

        for (const row of this.missionRows) {
            const m = row.m;
            const v = vals[m.id] || 0;

            if (!m.done) {
                m.value = Math.min(v, m.target);
                row.prog.setText(m.value + "/" + m.target);
                row.bar.scaleX = Phaser.Math.Clamp(m.value / m.target, 0, 1);
                if (v >= m.target) this.completeMission(m, row);
            }
        }
    }

    completeMission(m, row) {
        m.done = true;
        m.value = m.target;

        // المكافأة
        if (m.id === "coins") {
            this.lives = Math.min(5, this.lives + 1);
            this.lifeText.setText("Lives : " + this.lives);
        } else if (m.id === "run") {
            this.score += 500;
        } else if (m.id === "power") {
            this.shieldOn = true;
        }

        // الشريط يبقى ذهبي ومكتمل
        row.bar.clear();
        row.bar.fillStyle(0xffd54f, 1);
        row.bar.fillRoundedRect(0, 0, 134, 5, 3);
        row.bar.scaleX = 1;
        row.prog.setText("DONE");
        row.prog.setColor("#ffd54f");

        // رسالة في النص
        const w = this.scale.width, h = this.scale.height;

        const t1 = this.add.text(w / 2, h * 0.29, "MISSION DONE!", {
            fontSize: "26px", fontStyle: "bold", color: "#ffd54f",
            stroke: "#000000", strokeThickness: 5
        }).setOrigin(0.5).setDepth(161);

        const t2 = this.add.text(w / 2, h * 0.29 + 30, m.label + "   " + m.reward, {
            fontSize: "19px", fontStyle: "bold", color: "#ffffff",
            stroke: "#000000", strokeThickness: 4
        }).setOrigin(0.5).setDepth(161);

        this.tweens.add({
            targets: [t1, t2], y: "-=34", alpha: 0, duration: 1300, ease: "Sine.easeOut",
            onComplete: () => { t1.destroy(); t2.destroy(); }
        });

        this.burstFx(row.container.x + 75, row.container.y + 14, 0xffd54f);

        if (this.registry.get("sfxOn") !== false && this.cache.audio.exists("coinSound")) {
            this.sound.play("coinSound");
        }
    }

    // =========================
    // إيقاف مؤقت
    // =========================

    togglePause() {
        if (this.gameOver) return;
        if (this.isPaused) { this.resumeGame(); return; }

        this.isPaused = true;
        this.tweens.pauseAll();
        this.time.paused = true;
        if (this.music) this.music.pause();

        const w = this.scale.width, h = this.scale.height;
        this.pauseOverlay = this.add.container(0, 0).setDepth(300);

        const bg = this.add.rectangle(w / 2, h / 2, w, h, 0x000000, 0.72);
        const title = this.add.text(w / 2, h * 0.36, "PAUSED", {
            fontSize: "42px", fontStyle: "bold", color: "#ffffff",
            stroke: "#000000", strokeThickness: 5
        }).setOrigin(0.5);

        const resume = this.add.text(w / 2, h * 0.54, "RESUME", {
            fontSize: "28px", fontStyle: "bold", backgroundColor: "#00C853",
            color: "#ffffff", padding: { left: 28, right: 28, top: 12, bottom: 12 }
        }).setOrigin(0.5).setInteractive({ useHandCursor: true });
        resume.on("pointerdown", () => this.resumeGame());

        const menu = this.add.text(w / 2, h * 0.67, "MAIN MENU", {
            fontSize: "20px", color: "#cccccc",
            stroke: "#000000", strokeThickness: 3
        }).setOrigin(0.5).setInteractive({ useHandCursor: true });
        menu.on("pointerdown", () => {
            if (this.music) this.music.stop();
            this.scene.start("MenuScene");
        });

        this.pauseOverlay.add([bg, title, resume, menu]);
    }

    resumeGame() {
        this.isPaused = false;
        this.tweens.resumeAll();
        this.time.paused = false;
        if (this.music && this.registry.get("musicOn") !== false) this.music.resume();
        if (this.pauseOverlay) {
            this.pauseOverlay.destroy(true);
            this.pauseOverlay = null;
        }
    }

    // =========================
    // Game Over Screen
    // ========================

    showGameOver() {
        this.gameOver = true;
        if (this.music) this.music.stop();

        const width = this.scale.width;
        const height = this.scale.height;

        if (this.hasAnim) this.player.stop();

        const finalScore = Math.floor(this.score);
        const previousBest = SaveManager.getBestScore();
        const isNewBest = finalScore > previousBest;
        SaveManager.setBestScore(finalScore);
        const bestNow = Math.max(finalScore, previousBest);

        // الخلفية المعتمة
        this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.72).setDepth(200);

        // =========================
        // كارت نهاية الجولة
        // =========================
        const cardW = Math.min(376, width - 40);
        const cardH = 468;
        const cx = width / 2;
        const cy = height / 2;
        const top = -cardH / 2;

        const card = this.add.container(cx, cy).setDepth(201);

        const shadow = this.add.graphics();
        shadow.fillStyle(0x000000, 0.35);
        shadow.fillRoundedRect(-cardW / 2 + 6, top + 10, cardW, cardH, 26);

        const panel = this.add.graphics();
        panel.fillStyle(0x101a3c, 0.97);
        panel.fillRoundedRect(-cardW / 2, top, cardW, cardH, 24);
        panel.lineStyle(3, 0xffd54f, 0.85);
        panel.strokeRoundedRect(-cardW / 2, top, cardW, cardH, 24);
        panel.fillStyle(0xffd54f, 0.9);
        panel.fillRoundedRect(-cardW / 2 + 34, top - 3, cardW - 68, 6, 3);

        const title = this.add.text(0, top + 52, "GAME OVER", {
            fontSize: "34px", fontStyle: "bold", color: "#ff4d4d",
            stroke: "#000000", strokeThickness: 5
        }).setOrigin(0.5);

        const scoreLabel = this.add.text(0, top + 104, "SCORE", {
            fontSize: "13px", fontStyle: "bold", color: "#8fa6d4"
        }).setOrigin(0.5);

        const scoreValue = this.add.text(0, top + 150, "0", {
            fontSize: "50px", fontStyle: "bold", color: "#ffffff",
            stroke: "#000000", strokeThickness: 5
        }).setOrigin(0.5);

        card.add([shadow, panel, title, scoreLabel, scoreValue]);

        // شارة أحسن نتيجة
        let badge = null;
        if (isNewBest) {
            const bw = 176, bh = 34, by = top + 202;
            const badgeBg = this.add.graphics();
            badgeBg.fillStyle(0xffd54f, 1);
            badgeBg.fillRoundedRect(-bw / 2, by - bh / 2, bw, bh, 17);
            const badgeText = this.add.text(0, by, "NEW BEST!", {
                fontSize: "17px", fontStyle: "bold", color: "#2a1f00"
            }).setOrigin(0.5);
            badge = this.add.container(0, 0, [badgeBg, badgeText]);
            card.add(badge);
        }

        const divider = this.add.graphics();
        divider.lineStyle(1, 0xffffff, 0.12);
        divider.lineBetween(-cardW / 2 + 40, top + 240, cardW / 2 - 40, top + 240);
        card.add(divider);

        // مربعين: أحسن نتيجة، وعملات الجولة
        const boxW = 158, boxH = 70, boxY = top + 292;
        const boxes = this.add.graphics();
        boxes.fillStyle(0x0a1330, 0.9);
        boxes.fillRoundedRect(-boxW - 6, boxY - boxH / 2, boxW, boxH, 14);
        boxes.fillRoundedRect(6, boxY - boxH / 2, boxW, boxH, 14);
        boxes.lineStyle(1, 0xffffff, 0.12);
        boxes.strokeRoundedRect(-boxW - 6, boxY - boxH / 2, boxW, boxH, 14);
        boxes.strokeRoundedRect(6, boxY - boxH / 2, boxW, boxH, 14);

        const bestLabel = this.add.text(-boxW / 2 - 6, boxY - 15, "BEST", {
            fontSize: "11px", fontStyle: "bold", color: "#8fa6d4"
        }).setOrigin(0.5);

        const bestValue = this.add.text(-boxW / 2 - 6, boxY + 13, String(bestNow), {
            fontSize: "24px", fontStyle: "bold", color: isNewBest ? "#ffd54f" : "#ffffff"
        }).setOrigin(0.5);

        const coinIcon = this.add.image(boxW / 2 - 34, boxY - 15, "coin").setDisplaySize(14, 14);

        const coinsLabel = this.add.text(boxW / 2 + 4, boxY - 15, "COINS", {
            fontSize: "11px", fontStyle: "bold", color: "#8fa6d4"
        }).setOrigin(0.5);

        const coinsValue = this.add.text(boxW / 2 + 6, boxY + 13, "0", {
            fontSize: "24px", fontStyle: "bold", color: "#ffd54f"
        }).setOrigin(0.5);

        card.add([boxes, bestLabel, bestValue, coinIcon, coinsLabel, coinsValue]);

        // الأزرار
        const playY = top + 376;
        const playBg = this.add.graphics();
        playBg.fillStyle(0x00c853, 1);
        playBg.fillRoundedRect(-120, playY - 28, 240, 56, 28);
        playBg.lineStyle(2, 0xffffff, 0.25);
        playBg.strokeRoundedRect(-120, playY - 28, 240, 56, 28);

        const playText = this.add.text(0, playY, "PLAY AGAIN", {
            fontSize: "24px", fontStyle: "bold", color: "#ffffff"
        }).setOrigin(0.5);

        const playHit = this.add.rectangle(0, playY, 240, 56, 0xffffff, 0.001)
            .setInteractive({ useHandCursor: true });
        playHit.on("pointerdown", () => this.scene.restart());

        const menuText = this.add.text(0, top + 442, "MAIN MENU", {
            fontSize: "18px", color: "#b9c6e0",
            stroke: "#000000", strokeThickness: 3
        }).setOrigin(0.5).setInteractive({ useHandCursor: true });
        menuText.on("pointerdown", () => this.scene.start("MenuScene"));

        card.add([playBg, playText, playHit, menuText]);

        // حركة الدخول والعدّ
        card.setScale(0.86);
        this.tweens.add({ targets: card, scale: 1, duration: 280, ease: "Back.easeOut" });

        const scoreCounter = { v: 0 };
        this.tweens.add({
            targets: scoreCounter, v: finalScore, duration: 700, ease: "Cubic.easeOut", delay: 120,
            onUpdate: () => { scoreValue.setText(String(Math.floor(scoreCounter.v))); }
        });

        const coinCounter = { v: 0 };
        this.tweens.add({
            targets: coinCounter, v: this.coinsCollected, duration: 700, ease: "Cubic.easeOut", delay: 240,
            onUpdate: () => { coinsValue.setText(String(Math.floor(coinCounter.v))); }
        });

        if (badge) {
            badge.setScale(0);
            this.tweens.add({ targets: badge, scale: 1, duration: 320, ease: "Back.easeOut", delay: 620 });
        }
    }

}