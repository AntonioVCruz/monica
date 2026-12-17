<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Monica contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

use App\Actions\CreateAccount;
use App\Models\User;
use App\Models\Vault;
use Illuminate\Contracts\Console\Kernel;

require '/var/www/html/vendor/autoload.php';
$app = require '/var/www/html/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (! $app->environment('local') || parse_url(config('app.url'), PHP_URL_HOST) !== '127.0.0.1' || config('mail.default') !== 'log') {
    throw new RuntimeException('This setup requires the isolated local E2E profile and the log mailer.');
}

$email = 'pam.exploration@example.test';
$path = storage_path('e2e-variables.json');

if (User::query()->where('email', $email)->exists()) {
    if (! is_file($path)) {
        throw new RuntimeException('The account exists without its owned credentials. No changes made.');
    }

    echo "The owned account is already prepared.\n";
    exit;
}

$password = bin2hex(random_bytes(24));
$user = new CreateAccount(
    firstName: 'Pam',
    lastName: 'Beesly',
    email: $email,
    password: $password,
    timezone: 'UTC',
    locale: 'en',
)->execute();
$user->forceFill(['email_verified_at' => now()])->save();
$vault = Vault::query()->where('account_id', $user->account_id)->sole();
$vault->update(['name' => 'E2E Exploration']);

file_put_contents($path, json_encode([
    'username' => $email,
    'password' => $password,
    'vaultName' => $vault->name,
    'futureDate' => '15/01/2030',
], JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR));
chmod($path, 0600);
echo "The owned account is prepared. Credentials remain in storage/e2e-variables.json.\n";
