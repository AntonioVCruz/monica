#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Monica contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
set -euo pipefail
test -n "${APP_KEY:-}"
touch /var/www/html/storage/database.sqlite
php artisan monica:setup --force --no-interaction
exec apache2-foreground
