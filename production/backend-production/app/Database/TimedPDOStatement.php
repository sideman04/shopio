<?php

declare(strict_types=1);

namespace Shopio\Database;

use Closure;
use PDOStatement;

final class TimedPDOStatement extends PDOStatement
{
    /** @param Closure(int):void $recordDuration */
    protected function __construct(private readonly Closure $recordDuration)
    {
    }

    public function execute(?array $params = null): bool
    {
        $startedAt = hrtime(true);
        try {
            return parent::execute($params);
        } finally {
            ($this->recordDuration)(hrtime(true) - $startedAt);
        }
    }
}
