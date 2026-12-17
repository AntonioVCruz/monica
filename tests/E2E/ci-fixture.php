<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Monica contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

use App\Actions\CreateAccount;
use App\Actions\MarkUserAsWelcomed;
use App\Models\Account;
use App\Models\Contact;
use App\Models\LifeEvent;
use App\Models\Relationship;
use App\Models\Reminder;
use App\Models\User;
use App\Models\Vault;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Hash;

require '/var/www/html/vendor/autoload.php';
$app = require '/var/www/html/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

$owner = getenv('MONICA_E2E_JOB');
if (! is_string($owner) || ! preg_match('/\Amonica-e2e-ci-[0-9]+-[0-9]+\z/', $owner)) {
    throw new RuntimeException('The CI fixture owner is invalid.');
}

if (! $app->environment('local') || config('mail.default') !== 'log' || config('database.default') !== 'sqlite') {
    throw new RuntimeException('The isolated local SQLite profile is required.');
}

$marker = storage_path('e2e-ci-owner');
$mode = $argv[1] ?? '';

if ($mode === 'seed') {
    $data = json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
    if (! is_array($data) || ! is_string($data['username'] ?? null) || ! str_ends_with($data['username'], '@example.test') || ! is_string($data['password'] ?? null) || strlen($data['password']) < 16 || ($data['vaultName'] ?? null) !== 'E2E Exploration') {
        throw new RuntimeException('The owned synthetic fixture values are invalid.');
    }

    if (is_file($marker)) {
        if (file_get_contents($marker) !== $owner) {
            throw new RuntimeException('This fixture belongs to another job.');
        }

        $user = User::query()->where('email', $data['username'])->sole();
        if (User::query()->count() !== 1 || ! Hash::check($data['password'], $user->password)) {
            throw new RuntimeException('The existing fixture differs from its owner.');
        }
    } else {
        if (User::query()->exists() || Vault::query()->exists()) {
            throw new RuntimeException('Refusing to adopt existing application data.');
        }

        $user = new CreateAccount(
            firstName: 'Pam',
            lastName: 'Beesly',
            email: $data['username'],
            password: $data['password'],
            timezone: 'UTC',
            locale: 'en',
        )->execute();

        $user->forceFill(['email_verified_at' => now()])->save();
        $vault = Vault::query()->where('account_id', $user->account_id)->sole();
        $vault->update(['name' => $data['vaultName']]);
        file_put_contents($marker, $owner, LOCK_EX);
        chmod($marker, 0600);
    }

    new MarkUserAsWelcomed(user: $user)->execute();
}

if (! in_array($mode, ['seed', 'check'], true) || ! is_file($marker) || file_get_contents($marker) !== $owner) {
    throw new RuntimeException('No owned CI fixture is available.');
}

$user = User::query()->sole();
$vault = Vault::query()->where('account_id', $user->account_id)->sole();
$counts = [];
foreach ([Contact::class, Relationship::class, LifeEvent::class, Reminder::class] as $model) {
    $counts[class_basename($model)] = $model::withTrashed()->where('vault_id', $vault->id)->count();
}

echo json_encode([
    'owner' => $owner,
    'accounts' => Account::query()->count(),
    'users' => User::query()->count(),
    'vaults' => Vault::query()->count(),
    'vaultName' => $vault->name,
    'locale' => $user->locale,
    'timezone' => $user->timezone,
    'welcomed' => $user->welcomed_at !== null,
    'counts' => $counts,
], JSON_THROW_ON_ERROR).PHP_EOL;
