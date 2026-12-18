<?php

declare(strict_types=1);

namespace Shopio\Services;

use Shopio\Http\Request;

/**
 * Conservative indicators for triage only. A match is not proof of an exploit.
 */
final class SecurityThreatDetector
{
    /**
     * @return list<array{code:string,category:string,severity:string,confidence:int,description:string}>
     */
    public function detect(Request $request): array
    {
        $body = $request->contentLength() > 65_536 || $request->isMultipart()
            ? ''
            : substr($request->rawBody(), 0, 65_536);
        $input = $this->flatten($request->queryAll()) . "\n" . $body . "\n" . implode("\n", $this->fileNames($request->files()));
        $userAgent = $request->userAgent() ?? '';

        $rules = [
            [
                'code' => 'sql_injection_indicator',
                'category' => 'injection',
                'severity' => 'HIGH',
                'confidence' => 88,
                'description' => 'Request contains a pattern commonly associated with SQL injection.',
                'pattern' => '/(?:\\bunion\\s+(?:all\\s+)?select\\b|\\b(?:sleep|benchmark)\\s*\\(|(?:\\bor\\b|\\band\\b)\\s+\\d+\\s*=\\s*\\d+|\\bselect\\b.{0,60}\\bfrom\\b.{0,60}\\bwhere\\b.{0,60}(?:=|\\blike\\b|\\bin\\s*\\())/is',
            ],
            [
                'code' => 'cross_site_scripting_indicator',
                'category' => 'injection',
                'severity' => 'HIGH',
                'confidence' => 86,
                'description' => 'Request contains markup or a URL scheme commonly associated with cross-site scripting.',
                'pattern' => '/(?:<\\s*script\\b|<\\s*iframe\\b|javascript\\s*:|on(?:error|load|click)\\s*=\\s*["\'])/i',
            ],
            [
                'code' => 'path_traversal_indicator',
                'category' => 'path_traversal',
                'severity' => 'HIGH',
                'confidence' => 91,
                'description' => 'Request contains path traversal or sensitive-file access indicators.',
                'pattern' => '/(?:\\.\\.[\\\\\\/]|%2e%2e(?:%2f|%5c)|\\/(?:etc\\/passwd|proc\\/self\\/environ))/i',
            ],
            [
                'code' => 'command_injection_indicator',
                'category' => 'command_injection',
                'severity' => 'HIGH',
                'confidence' => 84,
                'description' => 'Request contains shell-control syntax followed by a common command.',
                'pattern' => '/(?:[;&|`]\\s*(?:cat|curl|wget|bash|sh|nc|python|powershell)\\b|\\$\\([^)]{1,100}\\))/i',
            ],
            [
                'code' => 'server_side_request_forgery_indicator',
                'category' => 'ssrf',
                'severity' => 'HIGH',
                'confidence' => 80,
                'description' => 'Request includes a URL targeting a loopback, private, or cloud metadata address.',
                'pattern' => '/\\b(?:https?|file|gopher):\\/\\/(?:localhost|127(?:\\.\\d{1,3}){3}|169\\.254\\.169\\.254|10(?:\\.\\d{1,3}){3}|192\\.168(?:\\.\\d{1,3}){2}|172\\.(?:1[6-9]|2\\d|3[01])(?:\\.\\d{1,3}){2})(?:[:\\/?#]|$)/i',
            ],
            [
                'code' => 'xml_external_entity_indicator',
                'category' => 'xxe',
                'severity' => 'HIGH',
                'confidence' => 90,
                'description' => 'Request includes XML external entity or local-file reference syntax.',
                'pattern' => '/(?:<!DOCTYPE\\s+[^>]+\\[[\\s\\S]{0,500}<!ENTITY\\b|\\bSYSTEM\\s+[\'"]file:\\/\\/)/i',
            ],
        ];

        $detected = [];
        foreach ($rules as $rule) {
            if (preg_match($rule['pattern'], $input) === 1) {
                unset($rule['pattern']);
                $detected[] = $rule;
            }
        }

        if ($userAgent !== '' && preg_match('/(?:sqlmap|nikto|masscan|nessus|acunetix|zgrab)/i', $userAgent) === 1) {
            $detected[] = [
                'code' => 'automated_scanner_user_agent',
                'category' => 'scanner',
                'severity' => 'LOW',
                'confidence' => 45,
                'description' => 'User-Agent identifies a commonly used security scanner.',
            ];
        }
        if (preg_match('/\\.(?:php\\d?|phtml|phar|asp|aspx|jsp|cgi|sh)(?:\\.|$)/i', implode(' ', $this->fileNames($request->files()))) === 1) {
            $detected[] = [
                'code' => 'executable_upload_filename',
                'category' => 'upload',
                'severity' => 'MEDIUM',
                'confidence' => 70,
                'description' => 'Uploaded filename uses a server-executable script extension.',
            ];
        }

        return $detected;
    }

    /**
     * @param array<string,mixed> $values
     */
    private function flatten(array $values): string
    {
        $parts = [];
        $append = static function (mixed $value) use (&$append, &$parts): void {
            if (is_array($value)) {
                foreach ($value as $item) {
                    $append($item);
                }
            } elseif (is_scalar($value)) {
                $parts[] = (string) $value;
            }
        };
        $append($values);

        return implode("\n", $parts);
    }

    /**
     * @param array<string,mixed> $files
     * @return list<string>
     */
    private function fileNames(array $files): array
    {
        $names = [];
        foreach ($files as $key => $value) {
            if ($key === 'name') {
                $this->appendNames($value, $names);
            } elseif (is_array($value)) {
                $names = array_merge($names, $this->fileNames($value));
            }
        }

        return $names;
    }

    /**
     * @param list<string> $names
     */
    private function appendNames(mixed $value, array &$names): void
    {
        if (is_array($value)) {
            foreach ($value as $item) {
                $this->appendNames($item, $names);
            }
        } elseif (is_string($value)) {
            $names[] = mb_substr($value, 0, 255);
        }
    }
}
