# Todi: a dice drinking game for Android and iPhone

![Game board with the letters T, O, D and I, a number under each one and a 3D die on the side](docs/board.jpg)

## Hi, I'm Nickolas 👋

I'm a systems engineer. I build websites, web systems and applications.

This project is a party game that I made to play Todi with friends, on one phone or with everyone on their own.

**Play on iPhone or in any browser:** [nickolas543.github.io/todi](https://nickolas543.github.io/todi/). In Safari, tap **Share** and then **Add to Home Screen** to install it.

**Download for Android:** [latest APK](https://github.com/nickolas543/todi/releases/latest) (Android 8 or later)

---

## About the project

Todi is played with one die. The group places a different number under each letter of the word TODI, then everyone rolls in turns. The letter that matches the roll decides who drinks.

The goal was a game that anyone understands at a glance and that needs no account. Players only type a name, and a five-character code brings them into the same room.

The interface is in Spanish. The game is for adults only.

### Rules

| Letter | What happens |
| --- | --- |
| **T** | The player who rolled drinks |
| **O** | The player who rolled chooses who drinks |
| **D** | The player on the right drinks |
| **I** | The player on the left drinks |
| No letter | Two numbers are left without a letter. If one comes up, nobody drinks |

In multiplayer, "right" is the next player in the turn order and "left" is the previous one.

### Screens

| Screen | What it does |
| --- | --- |
| Home | Choose one phone or multiplayer, and read the rules |
| Room | Shows the code to share and who has joined |
| Numbers | Place a number under each letter, without repeating |
| Order | Shuffle the turns or set them by hand |
| Board | Shows whose turn it is. Only that player can roll |

| Home | Room | Result |
| --- | --- | --- |
| ![Home screen with the two game modes](docs/home.jpg) | ![Room with its code and three players](docs/room.jpg) | ![Full-screen result that says who drinks](docs/result.jpg) |

## Features

- **One phone or many:** pass a single phone around, or play with up to 12 people, each on their own.
- **Android and iPhone together:** both versions share the same rooms.
- **No sign-up:** a name and a room code are enough, and an invitation link fills in the code.
- **Same board for everyone:** numbers, turns, rolls and results appear on every phone.
- **Animated from start to end:** the die rolls in 3D, numbers fly to their letter and the result fills the screen with the color of the letter.
- **Handles real life:** if a phone loses the connection, that player can return to the room and the others can skip the turn. If the host leaves, another player takes over.
- **Made for a table:** landscape layout, large letters, vibration and a screen that stays on.

## Technical highlights

- **No backend of its own:** phones talk through three public MQTT brokers at the same time. If one is blocked or down, the room continues on the others.
- **Encrypted messages:** every message uses AES-GCM. The key and the channel name are derived from the room code with PBKDF2, and the code itself is never sent.
- **No central referee:** each change carries a version number, and every phone applies the same rule to choose the newest one, so all of them reach the same state.
- **Survives Android:** the system cuts the connection of apps in the background. Rooms are kept on the brokers, connections are checked and rebuilt when the player comes back, and a room is restored even if Android closed the app.
- **Fair die:** rolls come from the system's secure random generator, without bias.
- **Installable web version:** a service worker stores the whole game, so it opens at once and one-phone mode works offline. The multiplayer code loads apart to keep the first visit light.
- **Small app:** the APK weighs under 400 KB. It is a native Android shell in Java around a web interface bundled inside.

The public brokers are free services with no uptime guarantee. To use your own, change `BROKERS` in `src/net.ts`.

## Tech stack

- **Interface:** React 19, TypeScript 7, Vite 8 and Motion
- **Multiplayer:** MQTT.js over secure WebSockets, Web Crypto API
- **Android:** Java, Android WebView, Gradle
- **Web:** Service Worker, Web App Manifest, GitHub Actions and GitHub Pages
- **Tests:** Node.js test runner and Playwright, on Chromium and WebKit

## Project structure

```
src/
  game.ts      Rules and turns, as pure functions
  net.ts       Rooms, encryption and reconnection
  App.tsx      Screens
  play.tsx     Number placement, board and result
  ui.tsx       Letters, die, glass and shared pieces
android/       Native shell that packs the game into an APK
web/           Icons, manifest and service worker of the web version
tests/         Rules, full games and network failures
docs/          Screenshots
```

## Run it locally

You need Node.js 24 or later. To build the APK you also need JDK 17 and the Android SDK.

```bash
npm install
npm run dev      # open the game in the browser
npm test         # test the rules
```

The end-to-end tests play full games over the internet, with three players and with blocked servers:

```bash
npx playwright install chromium webkit
npm run e2e
```

To build the web version into `dist/`:

```bash
npm run web
```

Every push to `main` publishes it on GitHub Pages.

To build the APK on Windows:

```bash
npm run apk
```

The result is in `android/app/build/outputs/apk/release/`. To sign it, create a keystore and an `android/keystore.properties` file with `storeFile`, `storePassword` and `keyAlias`. Without it, the APK is built unsigned.
