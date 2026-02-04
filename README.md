# Telegram Downloader & Uploader

Скачивание всех файлов из Telegram канала с сохранением структуры постов и последующая загрузка в другой канал.

## Быстрый старт

```bash
# 1. Скачать файлы из канала
npm run download

# 2. Загрузить файлы в ваш канал
npm run upload

# 3. Синхронизировать новые посты
SYNC_MODE=true npm run download
```

## Возможности

- 📥 **Скачивание** всех файлов из канала с группировкой по постам
- 📤 **Загрузка** файлов обратно в ваш канал с сохранением структуры
- 📸 **Медиа-группы** - фотографии из одного альбома группируются вместе
- 📝 **Метаданные** - сохранение текста постов, дат, типов файлов
- ⚡ **Параллельная загрузка** - настраиваемое количество одновременных скачиваний
- 🔄 **Продолжение** - пропуск уже скачанных файлов
- 🎯 **Фильтрация** - пропуск постов только с фото (без документов)
- 📊 **Статистика** - подсчет размера и проверка свободного места
- 🚫 **Стикеры** - автоматически пропускаются

## Установка

```bash
npm install
```

## Настройка

1. Получите API credentials на https://my.telegram.org/apps

2. Создайте `.env` файл (скопируйте `.env.example`):

```bash
cp .env.example .env
```

3. Заполните `.env`:

```env
# Telegram API credentials
API_ID=your_api_id
API_HASH=your_api_hash

# Канал для СКАЧИВАНИЯ (username или ID)
CHANNEL=channel_username

# Канал для ЗАГРУЗКИ (username или ID)
TARGET_CHANNEL=@mychannel

# Папка для загрузок
DOWNLOAD_DIR=./downloads

# Количество параллельных загрузок
PARALLEL_DOWNLOADS=5

# Задержка между загрузками в канал (мс)
UPLOAD_DELAY=2000
```

## Использование

### Доступные команды

| Команда | Описание |
|---------|----------|
| `npm run download` | Скачать файлы из канала (dev mode) |
| `npm run download:build` | Скачать файлы (production build) |
| `npm run upload` | Загрузить файлы в канал (dev mode) |
| `npm run upload:build` | Загрузить файлы (production build) |
| `npm run build` | Скомпилировать TypeScript |

### 1. Скачивание файлов из канала

```bash
npm run download
```

**Результат:**

```
downloads/
├── post_12345/
│   ├── photo_12345.jpg
│   └── document.pdf
├── group_6741234567890/     # Медиа-группа (альбом)
│   ├── photo_12346.jpg
│   ├── photo_12347.jpg
│   └── file.zip
└── metadata.json
```

### 2. Загрузка файлов в ваш канал

```bash
npm run upload
```

или скомпилированная версия:

```bash
npm run upload:build
```

Скрипт прочитает `metadata.json` и загрузит все файлы в ваш канал, сохраняя:
- Группировку фотографий (альбомы)
- Текст постов
- Порядок файлов

## Структура metadata.json

```json
[
  {
    "messageIds": [12345],
    "groupId": "post_12345",
    "date": "2024-01-15T10:30:00.000Z",
    "text": "Текст поста",
    "files": [
      {
        "type": "photo",
        "filename": "photo_12345.jpg",
        "size": 0,
        "messageId": 12345
      },
      {
        "type": "document",
        "filename": "document.pdf",
        "size": 1024000,
        "messageId": 12345
      }
    ]
  }
]
```

## Типы файлов

- `photo` - фотографии
- `document` - документы
- `video` - видео
- `audio` - аудио
- `sticker` - стикеры
- `animation` - анимации/GIF

## Параметры

### PARALLEL_DOWNLOADS

Количество одновременных скачиваний (по умолчанию: 5)

- Больше = быстрее, но может вызвать ограничения Telegram
- Рекомендуется: 5-10

### UPLOAD_DELAY

Задержка между загрузками в миллисекундах (по умолчанию: 2000)

- Увеличьте если получаете ошибки "flood wait"
- Рекомендуется: 2000-5000

### UPLOAD_BATCH_SIZE

Количество постов для загрузки перед перерывом (по умолчанию: 50)

- После каждой пачки делается перерыв
- Помогает избежать блокировок Telegram
- Рекомендуется: 30-100

### UPLOAD_BREAK_TIME

Время перерыва между пачками в секундах (по умолчанию: 600 = 10 минут)

- Используется для остывания перед следующей пачкой
- Рекомендуется: 300-900 (5-15 минут)

**Пример для большого канала:**
```env
UPLOAD_BATCH_SIZE=30        # 30 постов за раз
UPLOAD_BREAK_TIME=900       # 15 минут отдыха
```

### SKIP_PHOTO_ONLY_POSTS

Пропускать посты которые содержат только фотографии (по умолчанию: false)

- `SKIP_PHOTO_ONLY_POSTS=true` - скачивать только посты с документами/видео/аудио
- `SKIP_PHOTO_ONLY_POSTS=false` - скачивать все посты
- Полезно если вам нужны только файлы, а не фотографии

**Пример:**
```env
SKIP_PHOTO_ONLY_POSTS=true
```

Вывод при скачивании:
```
Skipped 15 photo-only posts (SKIP_PHOTO_ONLY_POSTS=true)
```

### SYNC_MODE

Режим инкрементальной синхронизации - скачивает только новые посты (по умолчанию: false)

- `SYNC_MODE=true` - скачивать только новые посты с последнего запуска
- `SYNC_MODE=false` - скачивать все посты заново
- Автоматически определяет последний скачанный пост из `metadata.json`
- Объединяет новые посты со старыми в metadata

**Использование:**

```bash
# Первый запуск - скачать все
npm run download

# Позже, когда в канале появились новые посты
SYNC_MODE=true npm run download
```

**Или в .env:**
```env
SYNC_MODE=true
```

**Вывод при синхронизации:**
```
📁 Sync mode: Found existing metadata with 120 posts
📌 Last message ID: 54321
🔄 Scanning for new messages...

📊 New content: Found 15 files in 5 posts.

📝 Merged metadata: 120 existing + 5 new = 125 total posts
```

**Когда использовать:**
- ✅ В канале регулярно появляются новые посты
- ✅ Хотите экономить время и не скачивать всё заново
- ✅ Нужна периодическая синхронизация (раз в день/неделю)

**Важно:** Sync mode НЕ обнаруживает удаленные или отредактированные посты, только новые.

## Автоматизация с Cron

### Автоматическая синхронизация каждый день

Скрипт `sync.sh` автоматически:
1. Скачивает новые посты (sync mode)
2. Загружает их в ваш канал
3. Ведет логи

#### Подготовка:

**1. Первый запуск (для сохранения сессии):**
```bash
# На Raspberry Pi
cd ~/tg_downloader

# Установить зависимости
npm install
npm run build

# Первый запуск для сохранения сессии Telegram
npm run download
# Введите номер телефона и код подтверждения

# Первый раз загрузите в канал
npm run upload
```

**2. Настроить переменные в .env:**
```bash
nano .env
```

Убедитесь что указаны:
```env
SYNC_MODE=true
TARGET_CHANNEL=@mychannel
DOWNLOAD_DIR=./downloads
```

**3. Протестировать скрипт синхронизации:**
```bash
./sync.sh
```

Проверьте логи:
```bash
cat logs/sync_*.log | tail -50
```

#### Настройка Crontab:

**1. Открыть crontab:**
```bash
crontab -e
```

**2. Добавить задания:**

```bash
# Синхронизация каждый день в 3:00 ночи
0 3 * * * cd /home/pi/tg_downloader && ./sync.sh

# Или каждые 6 часов
0 */6 * * * cd /home/pi/tg_downloader && ./sync.sh

# Или каждую ночь в 2:00 с перенаправлением вывода
0 2 * * * cd /home/pi/tg_downloader && ./sync.sh >> /home/pi/tg_downloader/logs/cron.log 2>&1
```

**Примеры расписаний:**

| Расписание | Описание |
|------------|----------|
| `0 3 * * *` | Каждый день в 3:00 |
| `0 */6 * * *` | Каждые 6 часов |
| `0 2 * * 1` | Каждый понедельник в 2:00 |
| `*/30 * * * *` | Каждые 30 минут |

**3. Проверить что cron работает:**
```bash
# Посмотреть текущие задания
crontab -l

# Посмотреть логи cron
grep CRON /var/log/syslog | tail -20

# Посмотреть логи синхронизации
ls -lt logs/sync_*.log | head -5
tail -f logs/sync_*.log
```

#### Структура логов:

```
logs/
├── sync_20240115_030001.log
├── sync_20240116_030001.log
├── sync_20240117_030001.log
└── cron.log
```

Старые логи автоматически удаляются через 30 дней.

#### Мониторинг:

**Создать простой дашборд:**
```bash
# Создать скрипт status.sh
cat > status.sh << 'EOF'
#!/bin/bash
echo "=== Telegram Sync Status ==="
echo "Last 3 syncs:"
ls -lt logs/sync_*.log | head -3 | awk '{print $6, $7, $8, $9}'
echo ""
echo "Last sync result:"
tail -20 logs/sync_*.log | grep -E "(Starting|completed|Failed|New posts)"
EOF

chmod +x status.sh
./status.sh
```

**Отправка уведомлений при ошибках (опционально):**

Установить почту:
```bash
sudo apt install mailutils
```

Изменить crontab:
```bash
MAILTO=your@email.com
0 3 * * * cd /home/pi/tg_downloader && ./sync.sh || echo "Sync failed!" | mail -s "TG Sync Error" your@email.com
```

### Использование с tmux (для ручного запуска):

```bash
# Создать сессию для мониторинга
tmux new -s tg-monitor

# Запустить sync в цикле с задержкой
while true; do
    ./sync.sh
    echo "Sleeping for 6 hours..."
    sleep 21600  # 6 hours
done

# Отключиться: Ctrl+B, затем D
# Подключиться: tmux attach -t tg-monitor
```

## Troubleshooting

### "Flood wait" при загрузке

Увеличьте `UPLOAD_DELAY` в `.env`:

```env
UPLOAD_DELAY=5000
```

### Не может найти канал

Убедитесь что:
- Вы подписаны на канал (для скачивания)
- Вы администратор канала (для загрузки)
- Username указан правильно: `@mychannel` или `-1001234567890`

### Сессия не сохраняется

Проверьте права на запись в файл `.session`

## Технологии

- [GramJS](https://github.com/gram-js/gramjs) - Telegram MTProto API
- TypeScript
- Node.js

## License

MIT
