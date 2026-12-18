<?php
defined('MOODLE_INTERNAL') || die();
$capabilities = [
    'local/ssi:clock' => ['captype' => 'write', 'contextlevel' => CONTEXT_SYSTEM,
        'archetypes' => ['user' => CAP_ALLOW]],
    'local/ssi:viewreports' => ['captype' => 'read', 'contextlevel' => CONTEXT_SYSTEM,
        'riskbitmask' => RISK_PERSONAL, 'archetypes' => ['manager' => CAP_ALLOW]],
];
