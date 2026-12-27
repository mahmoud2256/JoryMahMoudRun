import Phaser from "phaser";
import SaveManager from "../managers/SaveManager.js";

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

        this.dollyPhase = 0;
        this.dollyDistance = 320;
        this.dollyAmount = 0.12;

        this.currentLane = 1;

        // =========================
        // الشخصية
        // =========================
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
            hasAnim ? "playerRunAnim" : "playerRun"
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
        if (this.hasAnim) this.player.play("run");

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
        // العوائق والعملات
        // =========================
        this.entities = [];

        // =========================
        // السرعة والسكور
        // =========================
        this.zBaseSpeed = 16;
        this.zMaxSpeed = 55;
        this.zSpeed = this.zBaseSpeed;
        this.zRampRate = 0.4;
        this.elapsedTime = 0;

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
        this.nextSpawnIn = 1500;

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
    updateDolly(dt) {
        // بنفس سرعة العوائق والأسفلت
        const speed = Phaser.Math.Clamp(this.zSpeed, this.zBaseSpeed, this.zBaseSpeed * 2);
        this.dollyPhase += (speed * dt) / this.dollyDistance;
        if (this.dollyPhase >= 1) this.dollyPhase -= 1;
        this.bgZoom = 1 + this.dollyAmount * this.dollyPhase;
        this.background.setScale(this.bgBaseScale * this.bgZoom);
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

    updateEntityVisual(ent) {
        const depthT = this.depthTForZ(ent.z);
        const sx = this.laneXAtDepth(ent.lane, depthT);
        const rel = this.relativeScaleForDepth(depthT);

        ent.sprite.setDepth(10 + (1 - depthT) * 40);
        ent.sprite.setDisplaySize(ent.nearWidth * rel, ent.nearHeight * rel);

        if (ent.type === "coin") {
            ent.sprite.setPosition(sx, this.screenGroundYForDepth(depthT) - ent.nearHeight * rel * 1.15);
        } else {
            ent.sprite.setPosition(sx, this.screenGroundYForDepth(depthT));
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
                if (this.hasAnim) this.player.play("run");
                else this.player.setTexture("playerRun");
            }
        });
    }

    beginDuck() {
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
        if (this.hasAnim) this.player.play("run");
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

        // إحساس الحركة: الكاميرا بتتحرك ناحية الحارة اللي فيها اللاعب وبتتنفس مع الجري
        const swayTarget = (this.currentLane - 1) * 10;
        this.camSway = Phaser.Math.Linear(this.camSway, swayTarget, 0.05);
        const speedT = Phaser.Math.Clamp((this.zSpeed - this.zBaseSpeed) / (this.zMaxSpeed - this.zBaseSpeed), 0, 1);
        this.cameras.main.scrollX = this.camSway;
        this.cameras.main.scrollY = 0;
        this.drawSpeedLines(dt, speedT);

        // الكاميرا بتتقدم لقدام
        this.updateDolly(dt);

        // الأسفلت بيتحرك ناحية اللاعب
        this.updateRoadScroll(dt);

        // دورة الليل والنهار
        this.updateDayCycle();

        // انيميشن الجري
        if (!this.isJumping && !this.isDucking) {
            if (this.hasAnim && !this.player.anims.isPlaying) this.player.play("run");
            else if (!this.hasAnim) this.player.setTexture("playerRun");
        }

        // السكور
        this.score += dt * 12;
        this.scoreText.setText("Score : " + Math.floor(this.score));

        // تحريك العوائق والعملات
        for (let i = this.entities.length - 1; i >= 0; i--) {
            const ent = this.entities[i];
            ent.z -= this.zSpeed * dt;
            this.updateEntityVisual(ent);

            if (!ent.resolved && ent.lane === this.currentLane && ent.z <= this.HIT_Z) {
                ent.resolved = true;
                this.resolveEntity(ent, i);
            }

            if (ent.z <= this.CLEANUP_Z) {
                if (ent.sprite && ent.sprite.active) ent.sprite.destroy();
                this.entities.splice(i, 1);
            }
        }

        // spawn
        this.spawnTimer += delta;
        if (this.spawnTimer >= this.nextSpawnIn) {
            this.spawnTimer = 0;
            this.nextSpawnIn = Phaser.Math.Between(1100, 1700) * (this.zBaseSpeed / this.zSpeed);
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
            gate:  { tex: "gateTex", w: 124, h: this.standHeight * 0.85 },
            coin:  { tex: "coin", w: 40, h: 40 }
        };
        const def = defs[type] || defs.slime;

        const sprite = this.add.image(0, 0, def.tex);
        sprite.setOrigin(0.5, 1);

        const ent = {
            type, lane,
            z: this.SPAWN_Z + (zOffset || 0),
            sprite, resolved: false,
            nearWidth: def.w,
            nearHeight: def.h,
            dodge: type === "gate" ? "slide" : (type === "coin" ? null : "jump")
        };
        this.updateEntityVisual(ent);
        this.entities.push(ent);
        return ent;
    }

    spawnWave() {
        const roll = Math.random();
        const lane = Phaser.Math.Between(0, 2);
        if (roll < 0.20) {
            this.spawnEntity("slime", lane, 0);
        } else if (roll < 0.34) {
            this.spawnEntity("cone", lane, 0);
        } else if (roll < 0.46) {
            this.spawnEntity("crate", lane, 0);
        } else if (roll < 0.66) {
            this.spawnEntity("gate", lane, 0);
        } else {
            for (let i = 0; i < 4; i++) this.spawnEntity("coin", lane, i * 5);
        }
        if (Math.random() < 0.3) {
            this.spawnEntity("coin", Phaser.Math.Between(0, 2), 12);
        }
    }

    // =========================
    // Collisions
    // =========================

    resolveEntity(ent, index) {
        if (ent.type === "coin") {
            ent.sprite.destroy();
            this.entities.splice(index, 1);
            if (this.registry.get("sfxOn") !== false && this.cache.audio.exists("coinSound")) this.sound.play("coinSound");
            this.score += 15;
            this.coinsCollected++;
            this.coinsText.setText("Coins : " + this.coinsCollected);
            return;
        }
        if (ent.dodge === "jump" && this.isJumping) return;
        if (ent.dodge === "slide" && this.isDucking) return;
        this.applyHit();
    }

    applyHit() {
        if (this.invincible) return;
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
    updateRoadScroll(dt) {
        const g = this.roadGfx;
        g.clear();

        for (const d of this.roadDashes) {
            d.z -= this.zSpeed * dt;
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
        if (this.textures.exists("gateTex")) return;
        const g = this.make.graphics({ x: 0, y: 0, add: false });

        // ---- بوابة تتزحلق تحتها ----
        g.clear();
        // القوائم
        g.fillStyle(0x2b2f36, 1);
        g.fillRect(6, 40, 26, 160);
        g.fillRect(168, 40, 26, 160);
        g.fillStyle(0x4a5058, 1);
        g.fillRect(6, 40, 8, 160);
        g.fillRect(168, 40, 8, 160);
        // العارضة
        g.fillStyle(0xf2c200, 1);
        g.fillRect(0, 0, 200, 44);
        g.fillStyle(0x1a1a1a, 1);
        for (let i = 0; i < 10; i++) g.fillRect(i * 22, 0, 11, 44);
        g.fillStyle(0xffe066, 1);
        g.fillRect(0, 0, 200, 5);
        g.fillStyle(0x000000, 0.3);
        g.fillRect(0, 40, 200, 4);
        g.generateTexture("gateTex", 200, 200);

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

        this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.75).setDepth(200);

        this.add.text(width / 2, height * 0.32, "GAME OVER", {
            fontSize: "48px", fontStyle: "bold",
            color: "#ff3333", stroke: "#000000", strokeThickness: 6
        }).setOrigin(0.5).setDepth(201);

        const finalScore = Math.floor(this.score);
        const previousBest = SaveManager.getBestScore();
        const isNewBest = finalScore > previousBest;
        SaveManager.setBestScore(finalScore);
        const bestNow = Math.max(finalScore, previousBest);

        this.add.text(width / 2, height * 0.45, "Score : " + finalScore, {
            fontSize: "28px", color: "#ffffff",
            stroke: "#000000", strokeThickness: 4
        }).setOrigin(0.5).setDepth(201);

        this.add.text(width / 2, height * 0.52, "BEST : " + bestNow, {
            fontSize: "24px", color: isNewBest ? "#ffd54f" : "#9fd3ff",
            stroke: "#000000", strokeThickness: 3
        }).setOrigin(0.5).setDepth(201);

        if (isNewBest) {
            this.add.text(width / 2, height * 0.585, "NEW RECORD!", {
                fontSize: "22px", fontStyle: "bold", color: "#00E676",
                stroke: "#000000", strokeThickness: 4
            }).setOrigin(0.5).setDepth(201);
        }

        this.add.text(width / 2, height * 0.645, "Coins : " + this.coinsCollected, {
            fontSize: "24px", color: "#ffd54f",
            stroke: "#000000", strokeThickness: 3
        }).setOrigin(0.5).setDepth(201);

        const retryBtn = this.add.text(width / 2, height * 0.75, "PLAY AGAIN", {
            fontSize: "30px", fontStyle: "bold",
            backgroundColor: "#00C853", color: "#ffffff",
            padding: { left: 28, right: 28, top: 14, bottom: 14 }
        }).setOrigin(0.5).setDepth(201).setInteractive();

        retryBtn.on("pointerdown", () => this.scene.restart());

        const menuBtn = this.add.text(width / 2, height * 0.86, "MAIN MENU", {
            fontSize: "22px", color: "#cccccc",
            stroke: "#000000", strokeThickness: 3
        }).setOrigin(0.5).setDepth(201).setInteractive();

        menuBtn.on("pointerdown", () => this.scene.start("MenuScene"));
    }

}