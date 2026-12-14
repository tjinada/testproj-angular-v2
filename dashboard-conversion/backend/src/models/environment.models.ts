export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export interface EnvironmentConfig {
  isam_env: string;
  sit_env: string;
  env_allocation: string;
  url: string;
  ui_config: string;
  bos_config: string;
  application_logs: string;
  ui_build_job: string;
  bos_build_job: string;
  ui_deployment_job: string;
  bos_deployment_job: string;
  deployment_times: string;
  bos_version: string;
  bos_build_number: string;
  ui_version: string;
  ui_build_number: string;
  bos_deployment_status: string;
  bos_deployment_timestamp: string;
  ui_deployment_status: string;
  ui_deployment_timestamp: string;
  bos_deployment_branch: string;
  ui_deployment_branch: string;
  launchdarkly_flags?: LaunchDarklyFlagsResult;
}

export interface LaunchDarklyFlag {
  name: string;
  key: string;
  state: string;
  maintainer: string;
  createdAt: string;
  tags: string[];
}
export type LaunchDarklyFlagsResult =
  | { status: 'success'; flags: LaunchDarklyFlag[] }
  | { status: 'error'; message: string }
  | { status: 'not_configured' };

export interface DashboardEnvironments {
  qa_environments: string[];
  environments: Record<string, EnvironmentConfig>;
}