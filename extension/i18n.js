// Keep messages language-neutral when sharing a live search between the runner and its views.
const languages = ['ru','en','fr'];
export const messages = {
  name: ["Точный ход","Precise Move","Coup précis"],
  language: ["Язык","Language","Langue"],
  donate: ["Поддержать автора на Boosty","Support the creator on Boosty","Soutenir l’auteur sur Boosty"],
  background: ["Фоновый режим","Run in background","Mode arrière-plan"],
  openPanel: ["Открыть боковую панель","Open side panel","Ouvrir le panneau latéral"],
  whiteScore: ["За белых","For White","Pour les blancs"],
  depthText: ["Глубина","Depth","Profondeur"],
  variation: ["Вариант движка","Engine line","Variante du moteur"],
  searchLimit: ["Лимит расчёта","Search limit","Limite de calcul"],
  byTime: ["По времени","Time","Temps"],
  byDepth: ["По глубине","Depth","Profondeur"],
  arrows: ["Стрелка на доске","Show board arrow","Flèche sur l’échiquier"],
  shortcut: ["Ходы по Ctrl","Play with Ctrl","Jouer avec Ctrl"],
  looking: ["Поиск доски","Looking for board","Recherche de l’échiquier"],
  connecting: ["Подключаюсь к доске…","Connecting to the board…","Connexion à l’échiquier…"],
  panelError: ["Не удалось открыть боковую панель.","Could not open the side panel.","Impossible d’ouvrir le panneau latéral."],
  bridgeError: ["Фоновое подключение недоступно.","Background connection unavailable.","Connexion en arrière-plan indisponible."],
  fast: ["Быстро","Quick","Rapide"],
  normal: ["Обычный расчёт","Standard","Standard"],
  deep: ["Подробный анализ","Deep analysis","Analyse approfondie"],
  searchDepth: ["Глубина поиска","Search depth","Profondeur"],
  moveTime: ["Время на ход","Time per move","Temps par coup"],
  customDepth: ["Своя глубина","Custom depth","Autre profondeur"],
  customTime: ["Своё время","Custom time","Autre durée"],
  plies: ["Полуходы","Half-moves","Demi-coups"],
  seconds: ["Время, с","Time (s)","Temps (s)"],
  depthHelp: ["От 1 до 30 полуходов. До 60 с на позицию.","1–30 half-moves. Up to 60 s per position.","De 1 à 30 demi-coups. Jusqu’à 60 s par position."],
  timeHelp: ["От 0,01 до 120 с. Например, 0,35.","0.01 to 120 s. For example, 0.35.","De 0,01 à 120 s. Par exemple, 0,35."],
  depthInvalid: ["Введите целое число от 1 до 30.","Enter a whole number from 1 to 30.","Saisissez un nombre entier de 1 à 30."],
  timeInvalid: ["Введите от 0,01 до 120 с, до трёх знаков после запятой.","Enter 0.01 to 120 s with up to 3 decimal places.","Saisissez de 0,01 à 120 s, avec 3 décimales au maximum."],
  hintsOnly: ["Для этой позиции доступны только подсказки.","Only hints are available in this position.","Seuls les conseils sont disponibles dans cette position."],
  waitCtrl: ["Сейчас ход соперника. Ctrl сработает в ваш ход.","Your opponent is moving. Use Ctrl on your turn.","C’est à l’adversaire de jouer. Utilisez Ctrl à votre tour."],
  ctrlHelp: ["Ctrl для одного хода. Удерживайте для серии.","Press Ctrl for one move. Hold for a series.","Ctrl pour un coup. Maintenez Ctrl pour enchaîner."],
  needLegalMoves: ["Ход не подтверждён. Включите показ возможных ходов на Lichess.","Move not confirmed. Enable legal move hints on Lichess.","Coup non confirmé. Activez les coups possibles sur Lichess."],
  debuggerOff: ["Отладчик отключён. Включите ходы по Ctrl снова.","Debugger disconnected. Turn Ctrl moves back on.","Débogueur déconnecté. Réactivez les coups par Ctrl."],
  reconnect: ["При ходе по Ctrl отладчик подключится снова.","Ctrl will reconnect the debugger on the next move.","Ctrl reconnectera le débogueur au prochain coup."],
  inputFailed: ["Сбой ввода. Удерживайте Ctrl для повтора.","Input failed. Hold Ctrl to retry.","Échec de la saisie. Maintenez Ctrl pour réessayer."],
  waiting: ["Ожидание","Waiting","En attente"],
  variant: ["Другой вариант шахмат","Chess variant detected","Variante détectée"],
  standardOnly: ["Движок рассчитан на стандартные правила.","The engine supports standard chess only.","Le moteur prend en charge les règles classiques uniquement."],
  gameOver: ["Партия завершена","Game over","Partie terminée"],
  analyseGame: ["Перейдите на доску анализа, чтобы разобрать варианты.","Open the analysis board to explore variations.","Ouvrez l’échiquier d’analyse pour étudier les variantes."],
  inactive: ["Вкладка неактивна","Tab inactive","Onglet inactif"],
  noBoard: ["Доска не найдена","Board not found","Échiquier introuvable"],
  waitBoard: ["Жду появления доски на странице.","Waiting for the board to appear.","En attente de l’échiquier sur la page."],
  review: ["Просмотр партии","Game review","Relecture de la partie"],
  game: ["Партия","Game","Partie"],
  puzzle: ["Задача","Puzzle","Problème"],
  analysis: ["Доска анализа","Analysis board","Échiquier d’analyse"],
  unknownTurn: ["Не определена очередь хода","Side to move unknown","Trait indéterminé"],
  updating: ["Обновляю доску…","Updating board…","Mise à jour de l’échiquier…"],
  showMoves: ["Проверьте видимость списка ходов.","Make sure the move list is visible.","Vérifiez que la liste des coups est visible."],
  noPosition: ["Не вижу позицию","Position unavailable","Position indisponible"],
  openFen: ["Под доской откройте вкладку FEN / PGN.","Open the FEN / PGN tab below the board.","Ouvrez l’onglet FEN / PGN sous l’échiquier."],
  invalidPosition: ["Недопустимая позиция","Invalid position","Position invalide"],
  checkPosition: ["Проверьте фигуры, очередь хода и права на рокировку.","Check the pieces, side to move and castling rights.","Vérifiez les pièces, le trait et les droits de roque."],
  whiteTurn: ["Ход белых","White to move","Aux blancs de jouer"],
  blackTurn: ["Ход чёрных","Black to move","Aux noirs de jouer"],
  mate: ["Мат","Checkmate","Échec et mat"],
  stalemate: ["Пат","Stalemate","Pat"],
  material: ["Недостаточно материала для мата","Insufficient material for mate","Matériel insuffisant pour mater"],
  opponent: ["Ход соперника","Opponent’s turn","Au tour de l’adversaire"],
  afterReply: ["Расчёт начнётся после ответа.","Analysis will start after their reply.","L’analyse commencera après la réponse."],
  recalculating: ["Пересчитываю…","Recalculating…","Nouveau calcul…"],
  searching: ["Ищу лучший ход…","Finding the best move…","Recherche du meilleur coup…"],
  earlyStop: ["Расчёт завершён до заданной глубины.","Analysis stopped before reaching the target depth.","Analyse arrêtée avant la profondeur demandée."],
  approximate: ["Не удалось проверить рокировку и взятие на проходе. Они исключены.","Castling and en passant could not be verified and are excluded.","Roque et prise en passant non vérifiés et exclus."],
  analysisError: ["Ошибка анализа","Analysis error","Erreur d’analyse"],
  denied: ["Нет доступа к вкладке","No access to this tab","Accès à l’onglet refusé"],
  checkAccess: ["Проверьте доступ расширения к сайту в Chrome.","Check site access for the extension in Chrome.","Vérifiez l’accès de l’extension au site dans Chrome."],
  sites: ["Lichess или Chess.com","Lichess or Chess.com","Lichess ou Chess.com"],
  openGame: ["Откройте партию или доску анализа.","Open a game or an analysis board.","Ouvrez une partie ou un échiquier d’analyse."],
  queued: ["Сыграю один ход после расчёта. Нажмите Esc для отмены.","One move queued after analysis. Press Esc to cancel.","Un coup sera joué après le calcul. Échap pour annuler."],
  connectionFailed: ["Не удалось подключиться","Could not connect","Connexion impossible"],
  retryAccess: ["Проверьте доступ расширения к сайту и обновите вкладку с партией.","Check the extension’s site access and reload the game tab.","Vérifiez l’accès au site et rechargez l’onglet de la partie."],
  resume: ["Продолжить","Resume","Reprendre"],
  pause: ["Пауза","Pause","Pause"],
  backgroundOn: ["Фоновый режим включён.","Background mode is on.","Mode arrière-plan activé."],
  startError: ["Не удалось запустить анализ.","Could not start analysis.","Impossible de lancer l’analyse."],
  paused: ["Анализ приостановлен","Analysis paused","Analyse en pause"],
  resumeHelp: ["Нажмите «Продолжить», чтобы снова видеть подсказки.","Click Resume to see hints again.","Cliquez sur « Reprendre » pour revoir les conseils."],
  waitUpdate: ["Жду обновления позиции…","Waiting for the position to update…","En attente de la nouvelle position…"],
  retryMove: ["Доска не изменилась. Проверьте ход и нажмите Ctrl ещё раз.","Board unchanged. Check the move and press Ctrl again.","Position inchangée. Vérifiez le coup et appuyez à nouveau sur Ctrl."],
  confirmMove: ["Доска не изменилась. Проверьте подтверждение хода на сайте.","Board unchanged. Check if the site needs move confirmation.","Position inchangée. Vérifiez si le site attend une confirmation."],
  deselect: ["Снимите выделение фигуры и нажмите Ctrl.","Deselect the piece and press Ctrl.","Désélectionnez la pièce et appuyez sur Ctrl."],
  timeout: ["Движок не ответил вовремя. Повторите анализ.","The engine timed out. Try again.","Le moteur n’a pas répondu à temps. Relancez l’analyse."],
  engineFailed: ["Не удалось запустить Stockfish. Проверьте файлы расширения.","Stockfish could not start. Check the extension files.","Impossible de lancer Stockfish. Vérifiez les fichiers de l’extension."],
  illegalMove: ["Движок не вернул допустимый ход.","The engine did not return a legal move.","Le moteur n’a pas proposé de coup légal."],
};

export const languageOf = code => languages.includes(code) ? code : 'ru';

export function decimal(value, lang) {
  return lang === 'en' ? String(value).replace(',','.') : String(value).replace('.',',');
}

export function translate(lang, value) {
  if (Array.isArray(value)) return value.map(key => translate(lang,key)).join(' ');
  if (value && typeof value === 'object' && value.depth != null) {
    const target = value.target ? (lang === 'ru' ? ' из ' : ' / ') + value.target : '';
    return translate(lang,'depthText')+' '+value.depth+target+'  ·  '+
      translate(lang,'whiteScore')+' '+decimal(value.score, lang);
  }
  if (Object.hasOwn(messages,value)) return messages[value][languages.indexOf(languageOf(lang))];
  return String(value ?? '');
}
