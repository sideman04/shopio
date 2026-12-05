<?php

declare(strict_types=1);

use Shopio\Config\Config;
use Shopio\Kernel;
use Shopio\Services\AnnouncementService;
use Shopio\Support\Logger;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$root = dirname(__DIR__);
require $root . '/vendor/autoload.php';

try {
    $kernel = Kernel::boot($root);
    $announcements = $kernel->container()->get(AnnouncementService::class);
    $lockPath = $root . '/storage/announcement-worker.lock';
    $lock = fopen($lockPath, 'c');
    if ($lock === false) {
        throw new RuntimeException('Unable to open the announcement worker lock file.');
    }

    $locked = false;
    for ($attempt = 0; $attempt < 20; $attempt++) {
        if (flock($lock, LOCK_EX | LOCK_NB)) {
            $locked = true;
            break;
        }
        usleep(250_000);
    }

    if (!$locked) {
        fclose($lock);
        exit(0);
    }

    try {
        $idlePasses = 0;
        while (true) {
            $result = $announcements->processBatch(
                Config::int('ANNOUNCEMENT_BATCH_SIZE', 5),
                Config::int('ANNOUNCEMENT_SEND_DELAY_MS', 1000),
            );
            fwrite(STDOUT, json_encode(['announcements' => $result], JSON_THROW_ON_ERROR) . PHP_EOL);

            if ($result['claimed'] > 0) {
                $idlePasses = 0;
                continue;
            }

            $delay = $announcements->secondsUntilNextPending();
            if ($delay !== null) {
                sleep(max(1, min(60, $delay)));
                continue;
            }

            if ($idlePasses++ < 1) {
                sleep(1);
                continue;
            }

            break;
        }
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
} catch (\Throwable $exception) {
    Logger::instance()->error('Announcement CLI worker failed', [
        'exception_type' => $exception::class,
    ]);
    fwrite(STDERR, "Announcement worker failed; check the backend application log.\n");
    exit(1);
}
