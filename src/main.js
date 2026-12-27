import Phaser from "phaser";

import BootScene from "./scenes/BootScene.js";
import MenuScene from "./scenes/MenuScene.js";
import GameScene from "./scenes/GameScene.js";

const BASE_WIDTH = 480;
const gameEl = document.getElementById("game");
const viewportW = (gameEl && gameEl.clientWidth) || window.innerWidth || 412;
const viewportH = (gameEl && gameEl.clientHeight) || window.innerHeight || 915;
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
        mode: Phaser.Scale.ENVELOP,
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
