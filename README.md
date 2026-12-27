# Tochny Hod · Точный ход

Tochny Hod is a Chrome extension for studying standard chess on Lichess. It runs Stockfish 19 Lite on your computer, draws a green arrow for the recommended move, and shows the evaluation and a possible continuation in Chrome’s side panel.

**Version 1.1.0** · Google Chrome 116 or newer on desktop · Russian interface

[Download ZIP](https://github.com/6hemp/tochny-hod/archive/refs/heads/main.zip) · [Installation](#install-in-google-chrome) · [First analysis](#try-your-first-analysis) · [Troubleshooting](#troubleshooting)

## Install in Google Chrome

The download includes the chess engine. You can install the extension without Git, Node.js, a build step, or a Lichess API token.

### 1. Download and extract the project

1. Open the [repository](https://github.com/6hemp/tochny-hod) and choose **Code → Download ZIP**. You can also use the **Download ZIP** link above.
2. Find `tochny-hod-main.zip` in your Downloads folder. On Windows, right-click it and choose **Extract All**. On macOS, double-click it. On Linux, use your archive manager’s **Extract** option.
3. Move the extracted folder to a permanent location, such as your Documents folder. Chrome will read the extension files from this location each time it starts.
4. Open the extracted project and locate the **`extension`** folder. Check that it contains `manifest.json`.

```text
tochny-hod-main/
├── extension/           ← Select this folder in Chrome
│   ├── manifest.json
│   ├── panel.html
│   ├── icons/
│   └── vendor/
├── tests/
└── README.md
```

### 2. Load the extension

1. In a new Chrome tab, paste `chrome://extensions/` into the address bar and press **Enter**.
2. Turn on **Developer mode** in the upper-right corner.
3. Click **Load unpacked** near the top of the page.
4. Navigate to the extracted project, select the **`extension`** folder itself, and click **Select Folder** or **Open**.
5. Look for **Точный ход • шахматный тренер** on the extensions page. Check that the card shows version **1.1.0** and the extension is enabled.

### 3. Pin the rook icon

1. Click the **Extensions** puzzle-piece icon beside Chrome’s address bar.
2. Find **Точный ход** and click the pin next to it.
3. Open a Lichess board and click the rook icon to open the side panel. Keep the panel open while studying.

For screenshots of Chrome’s installation controls, see [Chrome’s guide to loading an unpacked extension](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).

## Try your first analysis

1. Open the [Lichess analysis board](https://lichess.org/analysis) and select **FEN & PGN** below the board so the extension can read the position.
2. Click the rook icon. After the search finishes, a green arrow should appear on the board and the recommended move should appear in the panel.
3. Play a move on the analysis board. The panel should update for the other side. For example, **g1 → f3** and **Nf3** both describe a knight moving from g1 to f3.

You can also [practice against the built-in Lichess computer](https://lichess.org/setup/ai). Choose standard chess and a 2D board. The panel suggests a move when it is your turn.

| Panel label | Meaning |
| --- | --- |
| За белых | Evaluation from White’s perspective. Positive scores favor White. Negative scores favor Black. |
| Глубина | Search depth in half-moves. |
| Вариант движка | The continuation Stockfish expects after the suggested move. |
| Время на расчёт | Search time per position. Choose 0.4, 1.5, 4, or 10 seconds. |
| Стрелка на доске | Show or hide the green arrow. |
| Пауза | Pause analysis. |

## Changes in 1.1.0

- The extension reads the active Lichess tab when you open the panel, including games already open in Chrome.
- Local board detection replaces the Bot API workflow. The bot account and access token fields have been removed.
- The optional **Ход по Ctrl** control enters one suggested move through the keyboard input field in a recognized computer game. It is off by default.

> [!IMPORTANT]
> [Lichess fair play rules](https://lichess.org/page/fair-play) prohibit programmatic moves through the site interface, including against the built-in computer. Leave **Ход по Ctrl** off and move the pieces yourself. Keep engine assistance off in games against other accounts, including BOT accounts.

## Update an existing installation

1. Download and extract the new ZIP. Replace the contents of the previously installed `extension` folder with the new version, keeping the folder path the same.
2. Open `chrome://extensions/` and click the circular **Reload** icon on the **Точный ход** card. Check the version number and review any new permission request.
3. Refresh open Lichess tabs and reopen the side panel.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Chrome cannot find the manifest | Extract the ZIP completely. Select the folder where you can see `manifest.json` directly inside it. |
| **Load unpacked** is missing | Check that you are using desktop Chrome and **Developer mode** is on. A managed browser may restrict local extensions. |
| The rook icon is missing | Open Chrome’s **Extensions** menu, find **Точный ход**, and pin it. |
| The panel cannot find a position | Make the Lichess tab active. On the analysis board, open the FEN/PGN section. In a computer game, show the move list and return to the latest move. |
| The panel shows a move without an arrow | Enable **Стрелка на доске** and keep the side panel open. |

## Data and permissions

The extension uses Chrome’s side panel and scripting permissions to read the active board on `https://lichess.org/` and draw the arrow. Stockfish runs locally. The extension stores the search time, arrow visibility, and Ctrl preference locally.

## Development

To run the unit tests from the project root, use Node.js and npm.

```sh
npm ci --ignore-scripts
npm test
```

The optional `npm run test:browser` suite uses a temporary Chrome profile and simulated Lichess pages.

## Third-party components

| Component | Purpose | License |
| --- | --- | --- |
| [Stockfish.js 19 Lite Single 19.0.2](https://www.npmjs.com/package/stockfish/v/19.0.2) | Local chess analysis | [GPL-3.0](extension/vendor/GPL-3.0.txt) |
| [chess.js 1.4.0](https://github.com/jhlywa/chess.js/tree/v1.4.0) | Legal moves and notation | [BSD-2-Clause](extension/vendor/chess-LICENSE.txt) |

See [engine credits and source links](extension/vendor/about.txt) for build information and acknowledgments. Tochny Hod is an independent project unaffiliated with Lichess.
