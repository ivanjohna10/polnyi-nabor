#!/bin/sh
# Собирает папку для GitHub: только то, что можно показывать.
set -eu
cd "$(dirname "$0")/.."
OUT="Для GitHub"
mkdir -p "$OUT"
rsync -a --delete --exclude '.git' --exclude '.DS_Store' \
  app tests "Отчёты — примеры" "$OUT/"
cp README.md "$OUT/"
cp "Исследование — отчётность фондов.md" "$OUT/"
mkdir -p "$OUT/Скриншоты"
rsync -a --delete --exclude 'Виджет*' --exclude 'Вариант*' \
  Скриншоты/ "$OUT/Скриншоты/"
printf '.DS_Store\n*.log\n' > "$OUT/.gitignore"
