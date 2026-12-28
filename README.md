# Точный ход · Precise Move · Coup précis

🇷🇺 [Русский](#русский)　·　🇬🇧 [English](#english)　·　🇫🇷 [Français](#français)

## Русский

[**Версия 2.2.5**](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5) · Google Chrome 116 или новее для компьютера

«Точный ход» помогает разбирать шахматные позиции на Lichess и Chess.com. Движок Stockfish 19 Lite работает на вашем компьютере. Зелёная стрелка показывает рекомендуемый ход, а в панели видны оценка позиции, глубина поиска и возможное продолжение.

[**Что изменилось в 2.2.5**](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5)

Кнопка **Скачать ZIP** в мини-окне и боковой панели теперь загружает архив нужной версии напрямую с GitHub. Это устраняет сбой при перенаправлении на сервер файлов релиза.

Если в версии 2.2.4 кнопка не работает, [скачайте ZIP версии 2.2.5 по прямой ссылке](https://codeload.github.com/6hemp/tochny-hod/zip/refs/tags/v2.2.5). После распаковки откройте `tochny-hod-2.2.5/extension`.

### Установка в Google Chrome

Движок уже входит в комплект. Для установки достаточно Chrome и распакованного архива. Git, Node.js и токен Lichess не нужны.

1. Откройте страницу релиза, найдите раздел **Assets** и скачайте установочный архив [`Tochny-Hod-Chrome-2.2.5.zip`](https://github.com/6hemp/tochny-hod/releases/download/v2.2.5/Tochny-Hod-Chrome-2.2.5.zip). [Релиз 2.2.5](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5) Если загрузка прерывается, [скачайте ZIP напрямую с GitHub](https://codeload.github.com/6hemp/tochny-hod/zip/refs/tags/v2.2.5). Папка `extension` находится внутри `tochny-hod-2.2.5`.
2. Распакуйте ZIP в постоянную папку, например в «Документы». В Windows нажмите на архив правой кнопкой мыши и выберите **Извлечь всё**. В macOS дважды щёлкните по архиву. В Linux воспользуйтесь архиватором.
3. Откройте распакованный проект. Найдите папку **`extension`** и убедитесь, что прямо внутри неё лежит файл `manifest.json`.
4. Вставьте `chrome://extensions/` в адресную строку Chrome и нажмите **Enter**.
5. В правом верхнем углу включите **Режим разработчика**. Слева вверху нажмите **Загрузить распакованное расширение**.
6. Выберите папку **`extension`** целиком. На странице расширений должна появиться включённая карточка **Точный ход** с версией [**2.2.5**](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5).
7. Нажмите значок пазла рядом с адресной строкой и закрепите расширение кнопкой с булавкой. На панели инструментов появится ладья. Оставьте папку на диске, чтобы Chrome мог загружать из неё файлы.

### Как пользоваться

1. Откройте [доску анализа Lichess](https://lichess.org/analysis) или [анализ Chess.com](https://www.chess.com/analysis). Оставьте вкладку с доской активной.
2. Нажмите ладью. Расчёт начнётся прямо в мини-окне. Для постоянного просмотра выберите **Открыть боковую панель**.
3. Дождитесь зелёной стрелки. Например, `g1 → f3` и `Nf3` обозначают один и тот же ход конём. Сделайте ход на доске анализа и посмотрите, какой ответ предлагает движок.
4. Оценка дана с точки зрения белых. Плюс означает перевес белых, минус — чёрных. Глубина измеряется в полуходах. Вариант движка показывает, как может продолжиться игра.

**Фоновый режим** позволяет закрыть оба окна и оставить стрелку на активной доске. После перезапуска Chrome снова откройте расширение. Чтобы временно остановить расчёт, нажмите **Пауза**.

**Язык.** Нажмите на флаг в мини-окне или боковой панели и выберите русский, английский или французский. Выбор сохраняется и действует в обоих окнах.

На Lichess доступны [задачи](https://lichess.org/training), студии и анализ за оба цвета. На странице с несколькими досками выбирается самая крупная видимая доска без миниатюр. В редакторе доступны только подсказки.

На Chess.com расширение ищет доску на открытой странице и показывает ход той стороны, чья очередь ходить. В партии стрелка может показывать ответ соперника.

### Настройки расчёта

В разделе **Лимит расчёта** выберите **По времени** или **По глубине**. Начните с 1 секунды. Для более долгого разбора выберите 4 или 10 секунд.

| Режим | Время на ход, с | Глубина, полуходы |
| --- | --- | --- |
| Быстро | 0,1 · 0,2 · 0,4 | 6 · 10 · 15 · 16 · 17 |
| Обычный расчёт | 0,75 · 1 · 1,5 | 19 · 20 · 21 |
| Подробный анализ | 2 · 4 · 10 | 22 · 23 · 28 |

Для точной настройки выберите **Своё время** (0,01–120 секунд) или **Своя глубина** (1–30 полуходов). Нажмите **Enter**, чтобы сохранить, или **Esc**, чтобы отменить изменение. Скорость достижения одной и той же глубины зависит от позиции и компьютера. Переключатель **Стрелка на доске** скрывает подсказку на доске без остановки расчёта.

Лимит времени задаёт длительность поиска Stockfish. На первый запуск движка, отрисовку доски и ввод хода может потребоваться дополнительное время.

### Ввод ходов и правила сайтов

> [Правила Lichess](https://lichess.org/page/fair-play) запрещают программный ввод ходов через интерфейс, в том числе против встроенного компьютера. Для разбора оставьте Ctrl выключенным и перемещайте фигуры вручную. Не используйте подсказки в играх с людьми. Учитывайте также [правила Chess.com](https://support.chess.com/en/articles/8568369-what-do-i-need-to-know-about-fair-play-on-chess-com).

**Ходы по Ctrl** выключены по умолчанию. Короткое нажатие запрашивает один ход для текущей позиции. Удержание от 0,3 секунды запускает серию. Отпустите Ctrl, чтобы остановить серию. **Esc** отменяет ожидающий запрос. Расширение кликает по начальной и конечной клеткам. При превращении пешки дополнительный клик выбирает фигуру.

На Chess.com в партии Ctrl действует за вашу сторону, в анализе — за оба цвета. Если ход не принят, проверьте, не выделена ли фигура и не ждёт ли сайт подтверждения хода.

**Для ходов по Ctrl в партии на Lichess** откройте [настройки отображения](https://lichess.org/account/preferences/game-display) и включите **Показывать допустимые ходы**. При выборе фигуры Lichess должен отмечать клетки, на которые она может пойти. Убедитесь также, что в настройках игры разрешены ходы нажатием на две клетки. Для просмотра стрелки расширения эти настройки не нужны.

Если Lichess не принял ход, продолжайте удерживать Ctrl. Расширение заново проверит позицию и очередь хода. Если выделение снято, первая повторная попытка начнётся через 0,5 секунды. При дальнейших сбоях пауза увеличивается до 4 секунд. Отпустите Ctrl, чтобы прекратить повторы.

В анализе Lichess серия продолжается за белых и чёрных по очереди. Если Lichess сам открывает следующую задачу на той же странице, удержание сохраняется. После полной перезагрузки требуется новое нажатие.

При обрыве связи отладчик подключается заново по запросу. Пока Ctrl удерживается, попытки повторяются с паузами. При коротком нажатии предусмотрены две повторные попытки. После ручной отмены в Chrome нужно снова включить **Ходы по Ctrl**.

### Обновление и решение проблем

**Проверка обновлений.** Расширение проверяет последний стабильный релиз на GitHub при первом запуске и затем раз в сутки. Если доступна новая версия, на значке ладьи появится ↑. Откройте мини-окно или боковую панель и нажмите **Обновить до…**, чтобы посмотреть релиз и скачать ZIP. Нажмите номер версии и выберите **Проверить сейчас**, чтобы запустить проверку вручную.

Для проверки Chrome использует `alarms` и `storage`. Расширение запрашивает у GitHub только сведения о релизе, без шахматных позиций и адресов вкладок. Результат хранится локально. Если GitHub недоступен, расширение повторит проверку позже. Установка обновления из ZIP выполняется вручную.

**Обновление.** Распакуйте ZIP и найдите папку `extension` с файлом `manifest.json`. Скопируйте её содержимое в прежнюю папку `extension` с заменой файлов. Сохраните путь к папке. Откройте `chrome://extensions/`, нажмите круглую стрелку на карточке расширения, проверьте номер версии и обновите вкладки с досками. [Релиз 2.2.5](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5)

| Проблема | Что проверить |
| --- | --- |
| Chrome не видит манифест | Распакуйте ZIP до конца. Выберите папку, в которой сразу виден `manifest.json`. |
| Нет кнопки загрузки | Откройте страницу расширений в настольном Chrome и включите режим разработчика. |
| Нет подсказки | Откройте раздел FEN / PGN под доской анализа Lichess. В партии включите 2D-доску и список ходов. Проверьте, что расчёт не на паузе. |
| На Lichess появилась надпись «Ход не подтверждён» | Проверьте, что при выборе фигуры Lichess подсвечивает допустимые клетки. Если сайт запрашивает подтверждение хода, завершите его вручную. |
| Появилось предупреждение о рокировке | Доступных данных недостаточно для проверки рокировки и взятия на проходе. Покажите полную запись партии или откройте точную позицию FEN. |

### Данные и разрешения

Расширение читает доску в активной вкладке на Lichess или Chess.com. Движок считает локально. Параметры расчёта и отображения хранятся в Chrome. Для фонового расчёта используется служебный документ Chrome (`offscreen`).

Разрешение **Отладчик** (`debugger`) даёт широкий доступ к вкладкам. Расширение подключается к активной вкладке для ввода хода, и Chrome показывает предупреждение. Подключение сохраняется между ходами. Чтобы отключить его, выключите **Ходы по Ctrl**.

Для разработчиков — `npm test` запускает модульные тесты из корня проекта. [Сведения о движке и исходниках](extension/vendor/about.txt) · [Stockfish.js, GPL-3.0](extension/vendor/GPL-3.0.txt) · [chess.js, BSD-2-Clause](extension/vendor/chess-LICENSE.txt).

[Поддержать автора на Boosty](https://boosty.to/bhemp/donate)

---

## English

[**Precise Move 2.2.5**](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5) · Google Chrome 116 or later for desktop

Precise Move helps you study chess positions on Lichess and Chess.com. Stockfish 19 Lite runs on your computer. A green arrow shows the recommended move. The panel displays an evaluation, search depth, and a possible continuation.

[**What changed in 2.2.5**](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5)

**Download ZIP** in the popup and side panel now downloads the selected version directly from GitHub. This avoids a redirect that could interrupt the download.

If the button fails in version 2.2.4, [download the 2.2.5 ZIP directly](https://codeload.github.com/6hemp/tochny-hod/zip/refs/tags/v2.2.5). Extract the archive and open `tochny-hod-2.2.5/extension`.

### Install in Google Chrome

The ZIP includes the engine. You can install the extension without Git, Node.js, or a Lichess token.

1. Open the release page, expand **Assets**, and download [`Tochny-Hod-Chrome-2.2.5.zip`](https://github.com/6hemp/tochny-hod/releases/download/v2.2.5/Tochny-Hod-Chrome-2.2.5.zip). [Release 2.2.5](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5) If the download fails, [download the ZIP directly from GitHub](https://codeload.github.com/6hemp/tochny-hod/zip/refs/tags/v2.2.5). Find `extension` inside `tochny-hod-2.2.5`.
2. Extract the ZIP to a permanent location such as Documents. On Windows, right-click the ZIP and choose **Extract All**. On macOS, double-click the ZIP. On Linux, use your archive manager.
3. Find the **`extension`** folder in the extracted project. Check that you can see `manifest.json` directly inside it.
4. Paste `chrome://extensions/` into Chrome’s address bar and press **Enter**.
5. Turn on **Developer mode** at the top right. Click **Load unpacked** at the top left.
6. Select the **`extension`** folder itself. Check that the **Precise Move** card shows version [**2.2.5**](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5) and is enabled. The name on the card follows Chrome’s language.
7. Click the puzzle-piece icon beside the address bar and pin the extension. Look for the rook icon in the toolbar. Keep the extracted folder in place so Chrome can load it.

### Try your first position

1. Open the [Lichess analysis board](https://lichess.org/analysis) or [Chess.com analysis board](https://www.chess.com/analysis) and keep that tab active.
2. Click the rook. Analysis starts in the popup. Click the flag and choose **English**. Your choice applies to both the popup and the side panel.
3. Wait for the green arrow. For example, `g1 → f3` and `Nf3` describe the same knight move. Play a move on the analysis board to see the suggested reply.
4. Positive scores favor White and negative scores favor Black. Depth counts half-moves. The engine line shows one possible continuation.

Use **Open side panel** to keep the results visible. Turn on **Run in background** to keep the arrow after closing both views. After restarting Chrome, open the extension once to restart background analysis. Click **Pause** to suspend calculation.

On Lichess, you can also open [puzzles](https://lichess.org/training) and studies. The extension selects the largest visible board, skips thumbnails, and analyzes both colors. The board editor supports hints only.

On Chess.com, the extension looks for a board on the active page. It can show the best reply for either side, including your opponent.

### Search settings

Under **Search limit**, choose **Time** or **Depth**. Try one second for a first look or four to ten seconds for a longer search.

| Preset | Seconds per move | Depth in half-moves |
| --- | --- | --- |
| Quick | 0.1 · 0.2 · 0.4 | 6 · 10 · 15 · 16 · 17 |
| Standard | 0.75 · 1 · 1.5 | 19 · 20 · 21 |
| Deep analysis | 2 · 4 · 10 | 22 · 23 · 28 |

Choose **Custom time** (0.01–120 seconds) or **Custom depth** (1–30 half-moves). Press **Enter** to save or **Esc** to cancel. The time needed to reach a depth depends on the position and your computer. Turn off **Show board arrow** to keep the analysis in the panel only.

The time limit applies to the Stockfish search. Engine startup, board rendering, and move input can take additional time.

### Move input and site rules

> [Lichess fair play rules](https://lichess.org/page/fair-play) prohibit programmatic moves through the site interface, including against the built-in computer. Leave Ctrl input off and move the pieces yourself. Keep engine assistance off in games against other people. See also the [Chess.com fair play guidelines](https://support.chess.com/en/articles/8568369-what-do-i-need-to-know-about-fair-play-on-chess-com).

**Play with Ctrl** is off by default. A tap requests one move in the current position. Holding Ctrl for 0.3 seconds starts a sequence. Release Ctrl to stop or press **Esc** to cancel a pending request. The extension clicks the starting and destination squares, then selects the promotion piece if needed.

On Chess.com, Ctrl acts for your side in a game and either color in analysis. If the board rejects a move, check for a selected piece or a pending move confirmation.

**For Ctrl moves in a Lichess game**, open [Display preferences](https://lichess.org/account/preferences/game-display) and enable **Piece destinations**. When you select a piece, Lichess should mark its legal moves. Also make sure your game settings allow moves by clicking two squares. You can view the extension’s arrow without these settings.

If Lichess misses a move, keep holding Ctrl. The extension checks the position and turn again. If the piece is no longer selected, the first retry starts after 0.5 seconds. The delay increases to a maximum of 4 seconds after repeated failures. Release Ctrl to stop retries.

In Lichess analysis, a sequence alternates between White and Black. Holding Ctrl also carries over when Lichess loads the next puzzle on the same page. A full reload requires a new key press.

After an unexpected disconnect, the debugger reconnects on demand. A held key allows repeated attempts with pauses. A single tap allows two retries. If you manually cancel the debugger in Chrome, turn **Play with Ctrl** back on to use it again.

### Updates and troubleshooting

**Checking for updates.** The extension checks for the latest stable GitHub release on first use and once a day after that. An arrow (↑) on the rook icon indicates an available update. Open the popup or side panel and select **Update to…** to view the release and download the ZIP. To check manually, click the version number and select **Check now**.

Chrome uses `alarms` and `storage` for these checks. The extension requests only release information from GitHub and sends no positions or tab URLs. It saves the result locally and retries later if GitHub is unavailable. Installing the ZIP update is a manual step.

**Updating.** Extract the ZIP and find the `extension` folder containing `manifest.json`. Copy its contents into your existing `extension` folder, replacing the files at the same path. Open `chrome://extensions/`, click **Reload** on the extension card, check the version, and refresh the board tabs. [Release 2.2.5](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5)

| Problem | What to check |
| --- | --- |
| Chrome cannot find the manifest | Fully extract the ZIP and select the folder that directly contains `manifest.json`. |
| **Load unpacked** is missing | Use desktop Chrome and enable Developer mode on the extensions page. |
| No suggestion appears | Open FEN / PGN below the Lichess analysis board. In a game, use a 2D board with the move list visible. Check that analysis is running. |
| The extension shows “Move not confirmed” on Lichess | Check that Lichess highlights legal destinations when you select a piece. If the site asks you to confirm a move, confirm it manually. |
| A warning mentions castling | The extension could not verify castling or en passant rights. Show the full move history or open the exact position using FEN. |

### Data and permissions

The extension reads the active Lichess or Chess.com board. Stockfish runs locally. Chrome stores your settings and uses an offscreen document for background analysis. The **debugger** permission grants broad access to tabs. The extension connects to the active tab for move input. Chrome shows a warning while connected. Turn off **Play with Ctrl** to disconnect.

Developers can run `npm test` from the repository root. [Engine credits and source links](extension/vendor/about.txt) · [Stockfish.js, GPL-3.0](extension/vendor/GPL-3.0.txt) · [chess.js, BSD-2-Clause](extension/vendor/chess-LICENSE.txt).

[Support the author on Boosty](https://boosty.to/bhemp/donate)

---

## Français

[**Coup précis 2.2.5**](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5) · Google Chrome 116 ou version ultérieure sur ordinateur

Coup précis vous aide à étudier des positions sur Lichess et Chess.com. Stockfish 19 Lite fonctionne sur votre ordinateur. Une flèche verte indique le coup recommandé. Le panneau affiche l’évaluation, la profondeur de calcul et une suite possible.

[**Nouveautés de la version 2.2.5**](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5)

Dans la fenêtre de l’extension et le panneau latéral, le bouton **Télécharger le ZIP** récupère désormais la version indiquée directement depuis GitHub. Cela évite une redirection qui pouvait interrompre le téléchargement.

Si le bouton ne fonctionne pas dans la version 2.2.4, [téléchargez directement le ZIP de la version 2.2.5](https://codeload.github.com/6hemp/tochny-hod/zip/refs/tags/v2.2.5). Extrayez l’archive, puis ouvrez `tochny-hod-2.2.5/extension`.

### Installation dans Google Chrome

Le moteur est inclus dans l’archive. Vous pouvez installer l’extension sans Git, Node.js ni jeton Lichess.

1. Ouvrez la page de publication, dépliez la section **Assets** et téléchargez [`Tochny-Hod-Chrome-2.2.5.zip`](https://github.com/6hemp/tochny-hod/releases/download/v2.2.5/Tochny-Hod-Chrome-2.2.5.zip). [Version 2.2.5](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5) Si le téléchargement échoue, [téléchargez le ZIP directement depuis GitHub](https://codeload.github.com/6hemp/tochny-hod/zip/refs/tags/v2.2.5). Le dossier `extension` se trouve dans `tochny-hod-2.2.5`.
2. Extrayez le ZIP dans un emplacement permanent, par exemple dans Documents. Sous Windows, faites un clic droit sur le ZIP et choisissez **Extraire tout**. Sous macOS, double-cliquez sur le fichier. Sous Linux, utilisez votre gestionnaire d’archives.
3. Repérez le dossier **`extension`** dans le projet extrait. Il doit contenir directement le fichier `manifest.json`.
4. Collez `chrome://extensions/` dans la barre d’adresse de Chrome et appuyez sur **Entrée**.
5. Activez le **Mode développeur** en haut à droite. Cliquez sur **Charger l’extension non empaquetée** en haut à gauche.
6. Sélectionnez le dossier **`extension`**. Vérifiez que la fiche de **Coup précis** affiche la version [**2.2.5**](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5) et que l’extension est activée. Le nom sur la fiche dépend de la langue de Chrome.
7. Cliquez sur la pièce de puzzle à côté de la barre d’adresse et épinglez l’extension. Une tour apparaît dans la barre d’outils. Conservez le dossier extrait à cet emplacement pour que Chrome puisse charger les fichiers.

### Première analyse

1. Ouvrez l’échiquier d’analyse de [Lichess](https://lichess.org/analysis) ou de [Chess.com](https://www.chess.com/analysis) et gardez cet onglet actif.
2. Cliquez sur la tour. Le calcul démarre dans la fenêtre de l’extension. Cliquez sur le drapeau et choisissez **Français**. La langue choisie s’applique aussi au panneau latéral.
3. Attendez la flèche verte. Par exemple, `g1 → f3` et `Nf3` désignent le même déplacement du cavalier. Jouez un coup sur l’échiquier d’analyse pour voir la réponse proposée.
4. Une évaluation positive favorise les Blancs, une évaluation négative les Noirs. La profondeur se mesure en demi-coups. La variante du moteur présente une suite possible.

Cliquez sur **Ouvrir le panneau latéral** pour garder les résultats à l’écran. Activez **Mode arrière-plan** pour conserver la flèche après la fermeture des deux fenêtres. Après un redémarrage de Chrome, ouvrez une fois l’extension pour relancer le calcul en arrière-plan. Cliquez sur **Pause** pour le suspendre.

Sur Lichess, vous pouvez également ouvrir des [exercices](https://lichess.org/training) et des études. L’extension sélectionne le plus grand échiquier visible, ignore les miniatures et analyse les deux camps. Dans l’éditeur, seuls les conseils sont disponibles.

Sur Chess.com, l’extension recherche un échiquier sur la page active. Elle peut suggérer un coup pour chaque camp, y compris pour l’adversaire.

### Réglages du moteur

Dans **Limite de calcul**, choisissez **Temps** ou **Profondeur**. Essayez une seconde pour une première estimation, puis quatre à dix secondes pour approfondir l’analyse.

| Mode | Secondes par coup | Profondeur en demi-coups |
| --- | --- | --- |
| Rapide | 0,1 · 0,2 · 0,4 | 6 · 10 · 15 · 16 · 17 |
| Standard | 0,75 · 1 · 1,5 | 19 · 20 · 21 |
| Analyse approfondie | 2 · 4 · 10 | 22 · 23 · 28 |

Sélectionnez **Autre durée** (0,01 à 120 secondes) ou **Autre profondeur** (1 à 30 demi-coups). Validez avec **Entrée** ou annulez avec **Échap**. Le temps nécessaire pour atteindre une profondeur dépend de la position et de votre ordinateur. Désactivez **Flèche sur l’échiquier** pour limiter l’affichage au panneau.

La limite de temps s’applique au calcul de Stockfish. Le démarrage du moteur, l’affichage de la position et la saisie du coup peuvent prendre un peu plus de temps.

### Saisie des coups et règles des sites

> Les [règles de Lichess](https://lichess.org/page/fair-play) interdisent de jouer des coups par programmation via l’interface, même contre l’ordinateur intégré. Laissez la saisie par Ctrl désactivée et déplacez les pièces vous-même. N’utilisez pas le moteur contre des joueurs humains. Consultez aussi les [règles de Chess.com](https://support.chess.com/en/articles/8568369-what-do-i-need-to-know-about-fair-play-on-chess-com).

**Jouer avec Ctrl** est désactivé par défaut. Un appui bref demande un seul coup pour la position en cours. Maintenir Ctrl pendant 0,3 seconde lance une série. Relâchez Ctrl pour arrêter la série ou appuyez sur **Échap** pour annuler une demande en attente. L’extension clique sur les cases de départ et d’arrivée, puis choisit la pièce en cas de promotion.

Sur Chess.com, Ctrl agit pour votre camp en partie et pour les deux camps en analyse. Si un coup est refusé, vérifiez si une pièce est sélectionnée ou si le site attend une confirmation.

**Pour jouer avec Ctrl pendant une partie sur Lichess**, ouvrez les [préférences d’affichage](https://lichess.org/account/preferences/game-display) et activez l’affichage des coups possibles. Lorsque vous sélectionnez une pièce, Lichess doit indiquer les cases où elle peut aller. Vérifiez aussi que les réglages du jeu permettent de jouer en cliquant sur deux cases. Ces réglages ne sont pas nécessaires pour voir la flèche de l’extension.

Si Lichess ignore un coup, maintenez Ctrl enfoncée. L’extension vérifie à nouveau la position et le trait. Si la pièce n’est plus sélectionnée, la première tentative de reprise a lieu après 0,5 seconde. En cas d’échecs répétés, le délai augmente jusqu’à 4 secondes. Relâchez Ctrl pour arrêter les tentatives.

En analyse sur Lichess, la série alterne entre les Blancs et les Noirs. Maintenir Ctrl permet aussi de passer à l’exercice suivant si Lichess le charge sur la même page. Après un rechargement complet, appuyez de nouveau sur Ctrl.

Après une déconnexion imprévue, le débogueur se reconnecte à la demande. Tant que Ctrl reste enfoncé, les tentatives se répètent à intervalles espacés. Un appui bref permet deux nouvelles tentatives. Si vous annulez la connexion manuellement dans Chrome, réactivez **Jouer avec Ctrl** pour la rétablir.

### Mise à jour et dépannage

**Recherche de mises à jour.** L’extension vérifie la dernière version stable sur GitHub au premier démarrage, puis une fois par jour. Une flèche ↑ sur l’icône de la tour signale une mise à jour. Dans la fenêtre de l’extension ou dans le panneau latéral, cliquez sur **Mise à jour…** pour consulter la publication et télécharger le ZIP. Pour vérifier manuellement, cliquez sur le numéro de version puis sur **Vérifier maintenant**.

Chrome utilise `alarms` et `storage` pour ces vérifications. L’extension demande à GitHub uniquement les informations sur la version, sans transmettre les positions ni les adresses des onglets. Elle conserve le résultat localement et réessaie plus tard si GitHub est indisponible. L’installation de la mise à jour depuis le ZIP reste manuelle.

**Mise à jour.** Extrayez le ZIP et repérez le dossier `extension` qui contient `manifest.json`. Copiez son contenu dans le dossier `extension` existant en remplaçant les fichiers au même emplacement. Ouvrez `chrome://extensions/`, cliquez sur la flèche circulaire de la fiche, vérifiez la version et actualisez les onglets contenant un échiquier. [Version 2.2.5](https://github.com/6hemp/tochny-hod/releases/tag/v2.2.5)

| Problème | Vérification |
| --- | --- |
| Chrome ne trouve pas le manifeste | Extrayez complètement le ZIP et sélectionnez le dossier contenant directement `manifest.json`. |
| Le bouton de chargement est absent | Utilisez Chrome sur ordinateur et activez le mode développeur sur la page des extensions. |
| Aucun coup proposé | Ouvrez la section FEN / PGN sous l’échiquier d’analyse de Lichess. En partie, affichez l’échiquier en 2D et la liste des coups. Vérifiez que le calcul est actif. |
| L’extension affiche « Coup non confirmé » sur Lichess | Vérifiez que Lichess indique les cases accessibles quand vous sélectionnez une pièce. Si le site demande de confirmer le coup, faites-le manuellement. |
| Un avertissement mentionne le roque | L’extension n’a pas pu vérifier les droits au roque et la prise en passant. Affichez l’historique complet ou ouvrez la position exacte au format FEN. |

### Données et autorisations

L’extension lit l’échiquier de l’onglet actif sur Lichess ou Chess.com. Stockfish fonctionne localement. Chrome conserve vos réglages et utilise un document hors écran pour le calcul en arrière-plan. L’autorisation **debugger** donne un accès étendu aux onglets. L’extension se connecte à l’onglet actif pour saisir les coups. Chrome affiche un avertissement pendant la connexion. Désactivez **Jouer avec Ctrl** pour déconnecter le débogueur.

Pour lancer les tests unitaires, exécutez `npm test` à la racine du projet. [Crédits et sources du moteur](extension/vendor/about.txt) · [Stockfish.js, GPL-3.0](extension/vendor/GPL-3.0.txt) · [chess.js, BSD-2-Clause](extension/vendor/chess-LICENSE.txt).

[Soutenir l’auteur sur Boosty](https://boosty.to/bhemp/donate)
