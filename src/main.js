import Phaser from "phaser";

import BootScene from "./scenes/BootScene.js";
import MenuScene from "./scenes/MenuScene.js";
import GameScene from "./scenes/GameScene.js";

const BASE_WIDTH = 480;
const viewportW = window.innerWidth || 412;
const viewportH = window.innerHeight || 915;
const BASE_HEIGHT = Phaser.Math.Clamp(
    Math.round(BASE_WIDTH * (viewportH / viewportW)),
    760,
    1240
);

const config = {
    type: Phaser.AUTO,

    parent: "game",

    backgroundColor: "#151933",

    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: BASE_WIDTH,
        height: BASE_HEIGHT
    },

    physics: {
        default: "arcade",
        arcade: {
            gravity: { y: 0 },
            debug: false
        }
    },

    scene: [
        BootScene,
        MenuScene,
        GameScene
    ]
};

new Phaser.Game(config);
