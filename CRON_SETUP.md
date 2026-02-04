# Быстрая настройка автоматической синхронизации

## Шаг 1: Первый запуск (на Raspberry Pi)

```bash
# Перейти в папку проекта
cd ~/tg_downloader

# Установить зависимости
npm install
npm run build

# Первый запуск для авторизации в Telegram
npm run download
# Введите номер телефона и код
```

## Шаг 2: Настроить .env

```bash
nano .env
```

Убедитесь что есть:
```env
SYNC_MODE=true
CHANNEL=source_channel
TARGET_CHANNEL=@mychannel
DOWNLOAD_DIR=./downloads
```

## Шаг 3: Протестировать синхронизацию

```bash
# Сделать скрипт исполняемым
chmod +x sync.sh

# Запустить
./sync.sh

# Проверить логи
tail -50 logs/sync_*.log
```

## Шаг 4: Настроить Cron

```bash
# Открыть crontab
crontab -e

# Добавить строку (каждый день в 3:00)
0 3 * * * cd /home/pi/tg_downloader && ./sync.sh
```

Сохранить: `Ctrl+X`, затем `Y`, затем `Enter`

## Шаг 5: Проверить что работает

```bash
# Посмотреть задания cron
crontab -l

# Посмотреть логи (через день)
ls -lt logs/
tail -100 logs/sync_*.log
```

## Полезные команды

```bash
# Статус последней синхронизации
tail -20 logs/sync_*.log | grep -E "(Starting|completed|Failed)"

# Ручной запуск
./sync.sh

# Удалить все логи
rm -rf logs/*

# Удалить задание из cron
crontab -e
# Удалить строку и сохранить
```

## Расписания cron

| Команда | Когда запускается |
|---------|-------------------|
| `0 3 * * *` | Каждый день в 3:00 |
| `0 */6 * * *` | Каждые 6 часов |
| `0 2 * * 1` | Каждый понедельник в 2:00 |
| `*/30 * * * *` | Каждые 30 минут |

## Проблемы?

1. **Скрипт не запускается из cron:**
   ```bash
   # Добавить путь к Node.js в crontab
   which node npm  # Узнать пути

   # В crontab добавить:
   PATH=/usr/local/bin:/usr/bin:/bin
   0 3 * * * cd /home/pi/tg_downloader && ./sync.sh
   ```

2. **Ошибка "Session expired":**
   ```bash
   # Перезапустить вручную для обновления сессии
   npm run download
   ```

3. **Посмотреть ошибки cron:**
   ```bash
   grep CRON /var/log/syslog | tail -20
   ```
