<?php
defined('MOODLE_INTERNAL') || die();
$messageproviders = [
    'internship' => ['defaults' => ['popup' => MESSAGE_PERMITTED + MESSAGE_DEFAULT_ENABLED,
        'email' => MESSAGE_DISALLOWED]],
    'clockout' => ['defaults'=>['popup'=>MESSAGE_FORCED + MESSAGE_DEFAULT_ENABLED,'email'=>MESSAGE_DISALLOWED]],
    'clockin' => [
        'defaults' => [
            'popup' => MESSAGE_FORCED + MESSAGE_DEFAULT_ENABLED,
            'email' => MESSAGE_DISALLOWED,
        ],
    ],
];
