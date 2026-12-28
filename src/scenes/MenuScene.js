import Phaser from "phaser";
import SaveManager from "../managers/SaveManager.js";
import { JORY_LOOKS, getSavedLookId, saveLookId, ensureLookThumb } from "./GameScene.js";

export default class MenuScene extends Phaser.Scene {

    constructor() {
        super("MenuScene");
    }

    create() {

        this.cameras.main.setBackgroundColor("#151933");

        this.add.text(
            this.scale.width / 2,
            140,
            "JORY MAHMOUD RUN",
            {
                fontFamily: "Arial",
                fontSize: "30px",
                fontStyle: "bold",
                color: "#ffffff",
                align: "center",
                wordWrap: { width: this.scale.width - 40 }
            }
        ).setOrigin(0.5);

        this.add.text(
            this.scale.width / 2,
            210,
            "Made with ❤️ by Mahmoud Amin",
            {
                fontFamily: "Arial",
                fontSize: "20px",
                color: "#FFD54F",
                align: "center",
                wordWrap: { width: this.scale.width - 40 }
            }
        ).setOrigin(0.5);

        this.add.text(
            this.scale.width / 2,
            280,
            "Collect Coins • Avoid Slimes • Reach The Finish",
            {
                fontFamily: "Arial",
                fontSize: "16px",
                color: "#DDDDDD",
                align: "center",
                wordWrap: { width: this.scale.width - 40 }
            }
        ).setOrigin(0.5);

        const best = SaveManager.getBestScore();
        if (best > 0) {
            this.add.text(
                this.scale.width / 2,
                325,
                "BEST SCORE : " + best,
                {
                    fontFamily: "Arial",
                    fontSize: "18px",
                    fontStyle: "bold",
                    color: "#9FD3FF"
                }
            ).setOrigin(0.5);
        }

        const playButton = this.add.text(
            this.scale.width / 2,
            390,
            "▶ PLAY",
            {
                fontFamily: "Arial",
                fontSize: "34px",
                fontStyle: "bold",
                backgroundColor: "#00C853",
                color: "#ffffff",
                padding: { left: 30, right: 30, top: 15, bottom: 15 }
            }
        ).setOrigin(0.5);

        playButton.setInteractive({ useHandCursor: true });

        playButton.on("pointerover", () => { playButton.setScale(1.08); });
        playButton.on("pointerout", () => { playButton.setScale(1); });
        playButton.on("pointerdown", () => { this.scene.start("GameScene"); });

        // =========================
        // Sound Controls
        // =========================

        // Music toggle button
        let musicOn = true;
        const musicBtn = this.add.text(
        130,
        455,
        "Music : ON",
    {
        fontFamily: "Arial",
        fontSize: "22px",
        color: "#ffffff",
        backgroundColor: "#333366",
        padding: { left: 20, right: 20, top: 10, bottom: 10 }
    }
        ).setOrigin(0.5).setInteractive();

        musicBtn.on("pointerdown", () => {
        musicOn = !musicOn;
        musicBtn.setText("Music : " + (musicOn ? "ON" : "OFF"));
        musicBtn.setColor(musicOn ? "#ffffff" : "#8888aa");
        this.registry.set("musicOn", musicOn);
});

        // SFX toggle button
        let sfxOn = true;
        const sfxBtn = this.add.text(
        350,
        455,
        "Sound : ON",
    {
        fontFamily: "Arial",
        fontSize: "22px",
        color: "#ffffff",
        backgroundColor: "#333366",
        padding: { left: 20, right: 20, top: 10, bottom: 10 }
    }
        ).setOrigin(0.5).setInteractive();

        sfxBtn.on("pointerdown", () => {
        sfxOn = !sfxOn;
        sfxBtn.setText("Sound : " + (sfxOn ? "ON" : "OFF"));
        sfxBtn.setColor(sfxOn ? "#ffffff" : "#8888aa");
        this.registry.set("sfxOn", sfxOn);
});

        // =========================
        // اختيار شكل جوري
        // =========================
        // =========================
        // الصعوبة: سهل / صعب
        // =========================
        this.buildDifficultyPicker();

        this.buildLookPicker();

        // Set defaults in registry
        this.registry.set("musicOn", true);
        this.registry.set("sfxOn", true);

    }

    // =========================
    // أشكال جوري: ٤ أشكال، الاختيار بيتحفظ ويفضل في اللعبة
    // =========================
    buildLookPicker() {

        const width = this.scale.width;
        const height = this.scale.height;

        const thumbW = 62;
        const thumbH = 124;
        const gap = 12;

        const rowY = Math.round((556 + height) / 2);
        const totalW = JORY_LOOKS.length * thumbW + (JORY_LOOKS.length - 1) * gap;
        const startX = width / 2 - totalW / 2 + thumbW / 2;

        this.add.text(width / 2, rowY - thumbH / 2 - 24, "JORY'S LOOK", {
            fontFamily: "Arial",
            fontSize: "16px",
            fontStyle: "bold",
            color: "#ffffff"
        }).setOrigin(0.5).setAlpha(0.9);

        this.lookName = this.add.text(width / 2, rowY + thumbH / 2 + 26, "", {
            fontFamily: "Arial",
            fontSize: "18px",
            fontStyle: "bold",
            color: "#FFD54F"
        }).setOrigin(0.5);

        this.lookCards = [];

        JORY_LOOKS.forEach((look, index) => {

            const x = startX + index * (thumbW + gap);

            const bg = this.add.rectangle(x, rowY, thumbW + 10, thumbH + 10, 0x000000, 0.35);

            const thumb = ensureLookThumb(this, look.id);
            const img = this.add.image(x, rowY, thumb.key, thumb.frame)
                .setDisplaySize(thumbW, thumbH);

            const hit = this.add.rectangle(x, rowY, thumbW + 16, thumbH + 16, 0xffffff, 0.001)
                .setInteractive({ useHandCursor: true });

            hit.on("pointerdown", () => this.selectLook(index));

            this.lookCards.push({ bg: bg, img: img, w: thumbW, h: thumbH });
        });

        const saved = getSavedLookId();
        let selected = 0;
        JORY_LOOKS.forEach((look, i) => { if (look.id === saved) selected = i; });
        this.selectLook(selected);
    }

    selectLook(index) {

        const look = JORY_LOOKS[index] || JORY_LOOKS[0];

        saveLookId(look.id);
        this.registry.set("joryLook", look.id);

        this.lookCards.forEach((card, i) => {
            const on = i === index;
            card.bg.setStrokeStyle(on ? 3 : 1, on ? 0xffd54f : 0xffffff, on ? 1 : 0.18);
            card.img.setAlpha(on ? 1 : 0.8);
            card.img.setDisplaySize(card.w * (on ? 1 : 0.92), card.h * (on ? 1 : 0.92));
        });

        if (this.lookName) this.lookName.setText(look.name);
    }

    // =========================
    // الصعوبة: سهل / صعب
    // سهل: السرعة تزيد بالراحة والعوائق أقل • صعب: السرعة تزيد بسرعة والعوائق أكتر وأقرب
    // =========================
    buildDifficultyPicker() {

        const width = this.scale.width;

        this.add.text(width / 2, 505, "DIFFICULTY", {
            fontFamily: "Arial",
            fontSize: "14px",
            fontStyle: "bold",
            color: "#ffffff"
        }).setOrigin(0.5).setAlpha(0.75);

        const defs = [
            { id: "easy", label: "EASY" },
            { id: "hard", label: "HARD" }
        ];
        const btnW = 104;
        const gap = 18;
        const totalW = defs.length * btnW + (defs.length - 1) * gap;
        const startX = width / 2 - totalW / 2 + btnW / 2;

        this.diffButtons = [];

        defs.forEach((def, i) => {

            const x = startX + i * (btnW + gap);

            const btn = this.add.text(x, 545, def.label, {
                fontFamily: "Arial",
                fontSize: "22px",
                fontStyle: "bold",
                color: "#ffffff",
                backgroundColor: "#333366",
                padding: { left: 22, right: 22, top: 9, bottom: 9 }
            }).setOrigin(0.5).setInteractive({ useHandCursor: true });

            btn.on("pointerdown", () => this.selectDifficulty(def.id));

            this.diffButtons.push({ id: def.id, btn: btn });
        });

        let saved = "easy";
        try { saved = localStorage.getItem("joryDifficulty") || "easy"; } catch (e) {}
        this.selectDifficulty(saved === "hard" ? "hard" : "easy");
    }

    selectDifficulty(id) {

        this.registry.set("difficulty", id);
        try { localStorage.setItem("joryDifficulty", id); } catch (e) {}

        this.diffButtons.forEach((item) => {
            const on = item.id === id;
            item.btn.setBackgroundColor(on ? "#FFD54F" : "#333366");
            item.btn.setColor(on ? "#151933" : "#ffffff");
            item.btn.setAlpha(on ? 1 : 0.85);
        });
    }

}
