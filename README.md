# Parking_App · лабораторная работа №8

[Полное руководство по ЛР8 и подготовке к защите](README8.md)

Ветка `lab28` контейнеризирует Parking_App после лабораторной №7. В Compose три сервиса.

| Сервис | Назначение | Адрес с хоста |
|---|---|---|
| `frontend` | Nginx раздаёт сборку React и проксирует REST и Socket.IO | http://localhost |
| `backend` | Node.js 24, Express и Socket.IO | http://localhost:5000 |
| `db` | MongoDB 7 с томом `mongo_data` | Доступна внутри сети `data` |

## Запуск

Нужны Docker Engine с Compose v2 или Docker Desktop. В корне проекта создайте `.env` по примеру `.env.docker.example`. Если `.env` уже есть, добавьте параметры из примера в существующий файл. Для `MONGO_PASSWORD` и `JWT_SECRET` используйте разные случайные значения, сгенерированные командой `openssl rand -hex 24`. Шестнадцатеричный пароль MongoDB можно непосредственно подставить в URI.

```bash
docker compose config --quiet
docker compose up --build
```

Для локальной демонстрации выполните `docker compose exec backend npm run seed`. Команда добавит недостающие демонстрационные записи, сохранив существующие брони. Демо-вход водителя — `user@parking.local` / `User123!`, администратора — `admin@parking.local` / `Admin123!`.

## Демонстрация ЛР7 внутри ЛР8

Покажите путь от сообщения водителя о проблеме до ответа диспетчера. [Сценарий защиты и устройство чата](FLOOR_CHAT.md).

Поиск, бронирование и учебная оплата продолжают обновляться в реальном времени. Для проверки готовности выполните `docker compose ps` и `curl http://localhost:5000/health`. Nginx передаёт HTTP и WebSocket через один адрес, а том MongoDB сохраняет данные при пересоздании контейнера. Для штатной остановки выполните `docker compose down`.

На отдельном стенде с демонстрационными данными можно выполнить `DEMO_URL=http://localhost node tests/demo.cjs`. Скрипт проверяет обновление мест, гонку за лимит и повторную оплату.
