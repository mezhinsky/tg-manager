# Telegram Downloader & Uploader

Скачивание всех файлов из Telegram канала с сохранением структуры постов и последующая загрузка в другой канал.

## Быстрый старт

```bash
# 1. Скачать файлы из канала
npm run download

# 2. Загрузить файлы в ваш канал
npm run upload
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
