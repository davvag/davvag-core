<?php

class SavedAgentWorkflow {
    public static function run($input) {
        if (!defined("TENANT_RESOURCE_LOCATION")) {
            throw new Exception("The active tenant could not be resolved.");
        }
        require_once((defined("PLUGIN_PATH_LOCAL") ? PLUGIN_PATH_LOCAL : TENANT_RESOURCE_LOCATION . "/plugins") . "/AIAgent/AIAgent.php");
        $result = AIAgent::Run($input);
        if (!$result || !isset($result->success) || !$result->success) {
            $message = $result && isset($result->message) ? $result->message : "The saved AI agent failed.";
            throw new Exception($message);
        }
        return $result;
    }
}
