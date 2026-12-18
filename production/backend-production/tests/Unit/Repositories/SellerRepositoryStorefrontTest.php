<?php

declare(strict_types=1);

namespace Shopio\Tests\Unit\Repositories;

use PDO;
use PDOStatement;
use PHPUnit\Framework\TestCase;
use ReflectionProperty;
use Shopio\Database\Database;
use Shopio\Repositories\SellerRepository;

final class SellerRepositoryStorefrontTest extends TestCase
{
    public function testSellerCanReadAnotherSellersPublicStorefront(): void
    {
        $pdo = new SellerRepositoryRecordingPdo();
        $repository = $this->repository($pdo);

        $repository->findStorefrontBySlug('seller-b', 12);

        self::assertStringContainsString("s.status = 'active' AND s.verification_status = 'approved'", $pdo->query);
        self::assertStringContainsString('OR (s.id = :owner_seller_id AND s.status <> \'closed\')', $pdo->query);
        self::assertStringContainsString("owner.status = 'active' AND owner.deleted_at IS NULL", $pdo->query);
        self::assertSame(['slug' => 'seller-b', 'owner_seller_id' => 12], $pdo->bindings);
    }

    public function testGuestCanOnlyReadPublicStorefronts(): void
    {
        $pdo = new SellerRepositoryRecordingPdo();
        $repository = $this->repository($pdo);

        $repository->findStorefrontBySlug('seller-b');

        self::assertStringContainsString("s.status = 'active' AND s.verification_status = 'approved'", $pdo->query);
        self::assertStringNotContainsString('owner_seller_id', $pdo->query);
        self::assertSame(['slug' => 'seller-b'], $pdo->bindings);
    }

    private function repository(SellerRepositoryRecordingPdo $pdo): SellerRepository
    {
        $database = new Database();
        (new ReflectionProperty(Database::class, 'pdo'))->setValue($database, $pdo);

        return new SellerRepository($database);
    }
}

final class SellerRepositoryRecordingPdo extends PDO
{
    public string $query = '';

    /** @var array<string|int,mixed> */
    public array $bindings = [];

    public function __construct()
    {
    }

    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        $this->query = $query;

        return new SellerRepositoryRecordingStatement($this);
    }
}

final class SellerRepositoryRecordingStatement extends PDOStatement
{
    public function __construct(private readonly SellerRepositoryRecordingPdo $pdo)
    {
    }

    public function bindValue(string|int $param, mixed $value, int $type = PDO::PARAM_STR): bool
    {
        $this->pdo->bindings[$param] = $value;

        return true;
    }

    public function execute(?array $params = null): bool
    {
        return true;
    }

    public function fetch(
        int $mode = PDO::FETCH_DEFAULT,
        int $cursorOrientation = PDO::FETCH_ORI_NEXT,
        int $cursorOffset = 0,
    ): mixed {
        return false;
    }
}
