import type { MessageBundle } from '../index';

// Area: controller / orchestrator / focusEnvironment / sync / calendarSync texts and notifications
// Key prefix: `runtime.` (reuse `common.*` for shared words; do not edit common.ts).
//
// Not translated on purpose: anything written to Notion or Obsidian (column names, note
// properties, record titles) and the raw error text that comes back from the OS or from Notion.
// The macOS / Notion menu names inside messages follow the language of that app's own menus:
// Russian has them in Russian; for Uzbek (no macOS or Notion translation) they stay as the user sees them.
const messages: MessageBundle = {
  en: {
    // Focus environment: the label in front of "label: <system message>" warnings
    'runtime.focus.silenceNotAllowed': 'allow it in Settings first',
    'runtime.focus.dnd': 'Do Not Disturb',
    'runtime.focus.dndOff': 'Do Not Disturb off',
    'runtime.focus.pauseMusic': 'Pause music',
    'runtime.focus.muteSound': 'Mute sound',
    'runtime.focus.restoreSound': 'Restore sound',
    'runtime.focus.bgSounds': 'Background Sounds',
    'runtime.focus.bgSoundsOff': 'Background Sounds off',
    'runtime.focus.music': 'Focus music',
    'runtime.focus.ambience': 'Focus sound',
    'runtime.focus.musicOff': 'Focus music off',
    'runtime.focus.hideApps': 'Hide apps',
    'runtime.focus.badMusicLink': 'add a valid YouTube link in Settings',

    // Controller
    'runtime.firmBreak': 'Firm break mode is on: finish this break first. You can change the mode in Settings.',
    'runtime.music.notYoutube': 'That is not a YouTube video or playlist link.',
    'runtime.profile.needName': 'Give your profile a name.',
    'runtime.notion.needProfile': 'Create a profile first.',
    'runtime.notion.badLink': 'That does not look like a Notion page link. Open the page in Notion → Share → Copy link.',
    'runtime.notion.needToken': 'Paste your Notion integration token (it starts with "ntn_" or "secret_").',
    'runtime.vault.noFolder': 'No folder chosen.',
    'runtime.vault.badFolder': 'That folder cannot be used.',
    'runtime.pickVault': 'Choose your Obsidian vault folder',

    // Sync (Notion)
    'runtime.sync.failed': 'Sync failed',
    'runtime.sync.notConnected': 'Notion is not connected yet.',
    'runtime.sync.offline': 'No internet connection. Changes are saved and will sync later.',
    'runtime.sync.auth': 'Notion rejected the token. Check it in Settings → Notion.',
    'runtime.sync.notShared': 'Notion cannot see this page. In Notion: ••• → Connections → add your FocusFlow integration.',
    'runtime.sync.requestFailed': 'Notion request failed ({status}).',
    'runtime.sync.unknown': 'Unknown sync error',

    // Sync (Obsidian)
    'runtime.obsidian.failedShort': 'Obsidian sync failed',
    'runtime.obsidian.failed': 'Obsidian sync failed.',
    'runtime.obsidian.chooseVault': 'Choose your Obsidian vault folder first.',
    'runtime.obsidian.vaultMissing': 'The vault folder was not found. Is the drive or sync folder available?',
    'runtime.obsidian.noPermission':
      'FocusFlow is not allowed to write to the vault folder. Check macOS permissions (System Settings → Privacy & Security → Files and Folders).',

    // Calendar
    'runtime.calendar.notAllowedYet': 'Calendar access has not been allowed yet.',
    'runtime.calendar.denied':
      'Calendar access is off for FocusFlow. Open System Settings → Privacy & Security → Calendars and turn FocusFlow on.',
    'runtime.calendar.writeOnly':
      'FocusFlow needs full calendar access to show your next event. In System Settings → Privacy & Security → Calendars choose Full Access.',
    'runtime.calendar.unavailable': 'Calendars are not available on this device.',
    'runtime.calendar.notAllowed': 'Calendar access was not allowed.',
    'runtime.calendar.addFailed': 'Could not add a focus block to your calendar: {error}',

    // Notifications, phone live countdown, spoken announcements
    'runtime.notice.pausedTitle': '{label} · paused',
    'runtime.notice.timeLeft': 'Time left',
    'runtime.notice.clockLeft': '{time} left',
    'runtime.alert.focusDone.title': 'Focus session complete',
    'runtime.alert.focusDone.body': 'Time for a break.',
    'runtime.alert.focusDone.shortBody': 'Time for a short break.',
    'runtime.alert.focusDone.longBody': 'Time for a long break.',
    'runtime.alert.breakDone.title': 'Break is over',
    'runtime.alert.breakDone.body': 'Ready for the next focus session?',
    'runtime.speech.focusDone': 'Focus complete. Time for a break.',
    'runtime.speech.focusDoneShort': 'Focus complete. Time for a short break.',
    'runtime.speech.focusDoneLong': 'Focus complete. Time for a long break.',
    'runtime.speech.breakDone': 'Break over. Time to focus.',
    'runtime.breakScreenFailed': 'Break screen: {error}',

    // Android notification channel
    'runtime.android.channelName': 'Timer alerts',
    'runtime.android.channelDescription': 'Sound when a focus block or break ends',
  },
  ru: {
    'runtime.focus.silenceNotAllowed': 'сначала разрешите это в настройках',
    'runtime.focus.dnd': 'Не беспокоить',
    'runtime.focus.dndOff': 'Выключение режима «Не беспокоить»',
    'runtime.focus.pauseMusic': 'Пауза музыки',
    'runtime.focus.muteSound': 'Отключение звука',
    'runtime.focus.restoreSound': 'Восстановление звука',
    'runtime.focus.bgSounds': 'Фоновые звуки',
    'runtime.focus.bgSoundsOff': 'Выключение фоновых звуков',
    'runtime.focus.music': 'Музыка для фокуса',
    'runtime.focus.ambience': 'Звук для фокуса',
    'runtime.focus.musicOff': 'Выключение музыки для фокуса',
    'runtime.focus.hideApps': 'Скрытие приложений',
    'runtime.focus.badMusicLink': 'укажите корректную ссылку YouTube в настройках',

    'runtime.firmBreak': 'Включён строгий перерыв: сначала завершите этот перерыв. Режим можно изменить в настройках.',
    'runtime.music.notYoutube': 'Это не ссылка на видео или плейлист YouTube.',
    'runtime.profile.needName': 'Введите название профиля.',
    'runtime.notion.needProfile': 'Сначала создайте профиль.',
    'runtime.notion.badLink': 'Это не похоже на ссылку на страницу Notion. Откройте страницу в Notion → Поделиться → Копировать ссылку.',
    'runtime.notion.needToken': 'Вставьте токен интеграции Notion (он начинается с «ntn_» или «secret_»).',
    'runtime.vault.noFolder': 'Папка не выбрана.',
    'runtime.vault.badFolder': 'Эту папку нельзя использовать.',
    'runtime.pickVault': 'Выберите папку хранилища Obsidian',

    'runtime.sync.failed': 'Не удалось выполнить синхронизацию',
    'runtime.sync.notConnected': 'Notion ещё не подключён.',
    'runtime.sync.offline': 'Нет подключения к интернету. Изменения сохранены и будут синхронизированы позже.',
    'runtime.sync.auth': 'Notion отклонил токен. Проверьте его в разделе «Настройки» → Notion.',
    'runtime.sync.notShared': 'Notion не видит эту страницу. В Notion: ••• → Подключения → добавьте интеграцию FocusFlow.',
    'runtime.sync.requestFailed': 'Запрос к Notion не выполнен ({status}).',
    'runtime.sync.unknown': 'Неизвестная ошибка синхронизации',

    'runtime.obsidian.failedShort': 'Не удалось синхронизировать Obsidian',
    'runtime.obsidian.failed': 'Не удалось синхронизировать Obsidian.',
    'runtime.obsidian.chooseVault': 'Сначала выберите папку хранилища Obsidian.',
    'runtime.obsidian.vaultMissing': 'Папка хранилища не найдена. Проверьте, доступны ли диск или папка синхронизации.',
    'runtime.obsidian.noPermission':
      'У FocusFlow нет разрешения на запись в папку хранилища. Проверьте разрешения macOS (Системные настройки → Конфиденциальность и безопасность → Файлы и папки).',

    'runtime.calendar.notAllowedYet': 'Доступ к календарю ещё не разрешён.',
    'runtime.calendar.denied':
      'Доступ к календарю для FocusFlow выключен. Откройте Системные настройки → Конфиденциальность и безопасность → Календари и включите FocusFlow.',
    'runtime.calendar.writeOnly':
      'Чтобы показывать следующее событие, FocusFlow нужен полный доступ к календарю. Откройте Системные настройки → Конфиденциальность и безопасность → Календари и выберите «Полный доступ».',
    'runtime.calendar.unavailable': 'Календари недоступны на этом устройстве.',
    'runtime.calendar.notAllowed': 'Доступ к календарю не разрешён.',
    'runtime.calendar.addFailed': 'Не удалось добавить блок фокуса в календарь: {error}',

    'runtime.notice.pausedTitle': '{label} · на паузе',
    'runtime.notice.timeLeft': 'Осталось',
    'runtime.notice.clockLeft': 'Осталось {time}',
    'runtime.alert.focusDone.title': 'Сессия фокуса завершена',
    'runtime.alert.focusDone.body': 'Время для перерыва.',
    'runtime.alert.focusDone.shortBody': 'Время для короткого перерыва.',
    'runtime.alert.focusDone.longBody': 'Время для длинного перерыва.',
    'runtime.alert.breakDone.title': 'Перерыв закончился',
    'runtime.alert.breakDone.body': 'Готовы к следующей сессии фокуса?',
    'runtime.speech.focusDone': 'Фокус завершён. Время для перерыва.',
    'runtime.speech.focusDoneShort': 'Фокус завершён. Время для короткого перерыва.',
    'runtime.speech.focusDoneLong': 'Фокус завершён. Время для длинного перерыва.',
    'runtime.speech.breakDone': 'Перерыв закончился. Пора сосредоточиться.',
    'runtime.breakScreenFailed': 'Экран перерыва: {error}',

    'runtime.android.channelName': 'Сигналы таймера',
    'runtime.android.channelDescription': 'Звук при окончании блока фокуса или перерыва',
  },
  uz: {
    'runtime.focus.silenceNotAllowed': 'avval sozlamalarda ruxsat bering',
    'runtime.focus.dnd': 'Bezovta qilmang',
    'runtime.focus.dndOff': 'Bezovta qilmang rejimini oʻchirish',
    'runtime.focus.pauseMusic': 'Musiqani pauza qilish',
    'runtime.focus.muteSound': 'Tovushni oʻchirish',
    'runtime.focus.restoreSound': 'Tovushni tiklash',
    'runtime.focus.bgSounds': 'Fon tovushlari',
    'runtime.focus.bgSoundsOff': 'Fon tovushlarini oʻchirish',
    'runtime.focus.music': 'Fokus musiqasi',
    'runtime.focus.ambience': 'Fokus ovozi',
    'runtime.focus.musicOff': 'Fokus musiqasini oʻchirish',
    'runtime.focus.hideApps': 'Ilovalarni yashirish',
    'runtime.focus.badMusicLink': 'sozlamalarda YouTube havolasini toʻgʻri kiriting',

    'runtime.firmBreak': 'Qatʼiy tanaffus rejimi yoqilgan: avval shu tanaffusni yakunlang. Rejimni sozlamalarda oʻzgartirishingiz mumkin.',
    'runtime.music.notYoutube': 'Bu YouTube video yoki pleylist havolasi emas.',
    'runtime.profile.needName': 'Profilga nom bering.',
    'runtime.notion.needProfile': 'Avval profil yarating.',
    'runtime.notion.badLink': 'Bu Notion sahifasi havolasiga oʻxshamaydi. Sahifani Notionda oching → Share → Copy link.',
    'runtime.notion.needToken': 'Notion integratsiya tokenini kiriting (u "ntn_" yoki "secret_" bilan boshlanadi).',
    'runtime.vault.noFolder': 'Papka tanlanmadi.',
    'runtime.vault.badFolder': 'Bu papkadan foydalanib boʻlmaydi.',
    'runtime.pickVault': 'Obsidian xazinasi (vault) papkasini tanlang',

    'runtime.sync.failed': 'Sinxronlash amalga oshmadi',
    'runtime.sync.notConnected': 'Notion hali ulanmagan.',
    'runtime.sync.offline': 'Internet aloqasi yoʻq. Oʻzgarishlar saqlandi va keyinroq sinxronlanadi.',
    'runtime.sync.auth': 'Notion tokenni rad etdi. Uni Sozlamalar → Notion boʻlimida tekshiring.',
    'runtime.sync.notShared': 'Notion bu sahifani koʻra olmayapti. Notionda: ••• → Connections → FocusFlow integratsiyasini qoʻshing.',
    'runtime.sync.requestFailed': 'Notion soʻrovi bajarilmadi ({status}).',
    'runtime.sync.unknown': 'Nomaʼlum sinxronlash xatosi',

    'runtime.obsidian.failedShort': 'Obsidian bilan sinxronlash amalga oshmadi',
    'runtime.obsidian.failed': 'Obsidian bilan sinxronlash amalga oshmadi.',
    'runtime.obsidian.chooseVault': 'Avval Obsidian xazinasi (vault) papkasini tanlang.',
    'runtime.obsidian.vaultMissing': 'Xazina papkasi topilmadi. Disk yoki sinxronlash papkasi mavjudmi?',
    'runtime.obsidian.noPermission':
      'FocusFlow xazina papkasiga yozishga ruxsat yoʻq. macOS ruxsatlarini tekshiring (System Settings → Privacy & Security → Files and Folders).',

    'runtime.calendar.notAllowedYet': 'Taqvimga kirishga hali ruxsat berilmagan.',
    'runtime.calendar.denied':
      'FocusFlow uchun taqvimga kirish oʻchirilgan. System Settings → Privacy & Security → Calendars boʻlimini oching va FocusFlow ni yoqing.',
    'runtime.calendar.writeOnly':
      'Keyingi tadbirni koʻrsatish uchun FocusFlow taqvimga toʻliq kirish huquqini talab qiladi. System Settings → Privacy & Security → Calendars boʻlimida Full Access ni tanlang.',
    'runtime.calendar.unavailable': 'Taqvimlar bu qurilmada mavjud emas.',
    'runtime.calendar.notAllowed': 'Taqvimga kirishga ruxsat berilmadi.',
    'runtime.calendar.addFailed': 'Fokus blokini taqvimga qoʻshib boʻlmadi: {error}',

    'runtime.notice.pausedTitle': '{label} · pauzada',
    'runtime.notice.timeLeft': 'Qolgan vaqt',
    'runtime.notice.clockLeft': '{time} qoldi',
    'runtime.alert.focusDone.title': 'Fokus seansi yakunlandi',
    'runtime.alert.focusDone.body': 'Tanaffus vaqti.',
    'runtime.alert.focusDone.shortBody': 'Qisqa tanaffus vaqti.',
    'runtime.alert.focusDone.longBody': 'Uzoq tanaffus vaqti.',
    'runtime.alert.breakDone.title': 'Tanaffus tugadi',
    'runtime.alert.breakDone.body': 'Keyingi fokus seansiga tayyormisiz?',
    'runtime.speech.focusDone': 'Fokus yakunlandi. Tanaffus vaqti.',
    'runtime.speech.focusDoneShort': 'Fokus yakunlandi. Qisqa tanaffus vaqti.',
    'runtime.speech.focusDoneLong': 'Fokus yakunlandi. Uzoq tanaffus vaqti.',
    'runtime.speech.breakDone': 'Tanaffus tugadi. Diqqatni jamlash vaqti.',
    'runtime.breakScreenFailed': 'Tanaffus ekrani: {error}',

    'runtime.android.channelName': 'Taymer signallari',
    'runtime.android.channelDescription': 'Fokus bloki yoki tanaffus tugaganda tovush',
  },
};

export default messages;
