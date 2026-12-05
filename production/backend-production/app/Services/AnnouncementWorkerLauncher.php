<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Config\Config;
use RuntimeException;

final class AnnouncementWorkerLauncher
{
    public static function start(): void
    {
        if (!function_exists('exec')) {
            throw new RuntimeException('PHP exec() is unavailable.');
        }

        $phpBinary = trim((string) Config::get(
            'ANNOUNCEMENT_PHP_BINARY',
            PHP_BINDIR . '/php',
        ));
        $script = Config::rootDir() . '/bin/process-announcements.php';
        if (!is_executable($phpBinary) || !is_file($script)) {
            throw new RuntimeException('The PHP CLI binary or announcement worker script is unavailable.');
        }

        $command = escapeshellarg($phpBinary)
            . ' ' . escapeshellarg($script)
            . ' </dev/null >/dev/null 2>&1 & echo $!';
        exec($command, $output, $exitCode);

        if (
            $exitCode !== 0
            || !isset($output[0])
            || preg_match('/^[1-9][0-9]*$/', trim($output[0])) !== 1
        ) {
            throw new RuntimeException('The announcement worker process did not start.');
        }
    }
}
