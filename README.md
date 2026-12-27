# Tochny Hod · Точный ход

**A Google Chrome extension for studying standard chess on Lichess.** Stockfish 19 Lite runs locally in a Web Worker. The side panel shows the recommended move, its evaluation, search depth, and a possible continuation.

**Version 1.0.0** · Chrome 116 or later · Russian interface

| Mode | Where to use it | What happens |
| --- | --- | --- |
| Hints · Подсказки | [Analysis board](https://lichess.org/analysis) or [practice against the built-in computer](https://lichess.org/setup/ai) | A green arrow shows the suggested move. You move the pieces. |
| Bot play · Автоигра | An ongoing game involving your own Lichess BOT account | The extension submits moves through the [Lichess Bot API](https://lichess.org/api#tag/Bot). |

Use hints only for analysis and practice against the built-in computer. Keep engine assistance off when playing other accounts, including accounts marked BOT. See the [Lichess fair play guidelines](https://lichess.org/page/fair-play).

## Install in Chrome

1. Download the repository with **Code → Download ZIP** and extract it, or clone it with `git clone https://github.com/6hemp/tochny-hod.git`.
2. Open `chrome://extensions/` and turn on **Developer mode**.
3. Click **Load unpacked** and select the [`extension/`](extension/) folder containing `manifest.json`. Keep that folder on disk.
4. Reload any open Lichess tabs. Click the rook icon in Chrome’s Extensions menu to open **Точный ход**.

The extension includes the chess engine and its WebAssembly module. You can use it without Node.js or a build step.

## Read a suggestion

Open the analysis board, select **Подсказки**, and try a position. For example, **g1 → f3** with **Nf3** means the knight moves from g1 to f3.

- **За белых** shows the score from White’s perspective. Positive values favor White and negative values favor Black. **M3** indicates mate in three.
- **Глубина** is the search depth in half-moves. **Вариант движка** shows the line Stockfish expects after the suggested move.
- **Время на расчёт** sets the search time per position to 0.4, 1.5, 4, or 10 seconds. Use **Стрелка на доске** to hide the arrow or **Пауза** to pause analysis.

If the panel cannot read the position, open **FEN / PGN** below the analysis board. In a practice game, use a 2D board, show the move list, and return to the latest move. The extension withholds hints when the move record and visible pieces disagree.

## Run your own Lichess bot

1. Start a standard chess game with an existing Lichess **BOT** account. This extension does not create games or accept challenges.
2. On that account, [create a personal access token](https://lichess.org/account/oauth/token/create) with the `bot:play` scope. Keep it private.
3. In **Автоигра**, enter the game URL or eight-character game ID and the token. Click **Запустить автоигру**.
4. Keep the panel open. The extension verifies that the account is a BOT participating in the selected game, then adjusts its search time to the remaining clock.

Click **Остановить автоигру** to stop sending moves. The game clock may keep running. Restart the session if the connection drops.

## Data and permissions

The extension uses Chrome’s side panel and reads the board on `https://lichess.org/`. It saves the search time and arrow preference locally. If the page does not identify the opponent, the extension can request the public game export from Lichess. Bot tokens are sent only to Lichess and are never saved in extension storage.

## Development

From the repository root, run the unit tests with Node.js and npm.

```sh
npm ci --ignore-scripts
npm test
```

The tests cover move validation, position matching, bot account checks, streamed game events, and the bundled engine files. The optional `npm run test:browser` suite uses a temporary Chrome profile and intercepted Lichess requests.

## Third-party components

| Component | Purpose | License |
| --- | --- | --- |
| [Stockfish.js 19 Lite Single 19.0.2](https://www.npmjs.com/package/stockfish/v/19.0.2) | Local chess analysis | [GPL-3.0](extension/vendor/GPL-3.0.txt) |
| [chess.js 1.4.0](https://github.com/jhlywa/chess.js/tree/v1.4.0) | Legal moves and notation | [BSD-2-Clause](extension/vendor/chess-LICENSE.txt) |

See [engine credits and source links](extension/vendor/about.txt) for build information and acknowledgments. Tochny Hod is an independent project unaffiliated with Lichess.
