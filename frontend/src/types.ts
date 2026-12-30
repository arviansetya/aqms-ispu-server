export interface KlhkDataPayload {
  id_stasiun: string;
  waktu: string;
  pm10: number;
  pm25: number;
  so2: number;
  co: number;
  o3: number;
  no2: number;
  hc: number;
  ws: number;
  wd: number;
  stat_pm10: number;
  stat_pm25: number;
  stat_so2: number;
  stat_co: number;
  stat_o3: number;
  stat_no2: number;
  stat_hc: number;
  humidity: number;
  temperature: number;
  pressure: number;
  sr: number;
  rain_intensity: number;
}

export interface Credential {
  username: string;
  password: string;
  label: string;
}

export interface Settings {
  auth_strict_credentials: boolean;
  credentials: Credential[];
  token_mode: 'static' | 'dynamic';
  static_token: string;
  token_ttl_minutes: number;
  validation_mode: 'lenient' | 'strict';
  duplicate_mode: 'allow' | 'warn' | 'reject';
  delay_ms: number;
  force_next_data_expired: boolean;
  auth_simulation_mode: 'normal' | 'invalid_credentials' | 'server_error';
  data_simulation_mode:
    | 'normal'
    | 'expired_token'
    | 'invalid_token'
    | 'rate_limit'
    | 'server_error'
    | 'soft_fail';
  max_logs_to_keep: number;
  max_data_records_to_keep: number;
}

export interface ValidationIssue {
  field: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface RequestLog {
  id: string;
  timestamp: string;
  method: string;
  endpoint: string;
  client_ip: string;
  headers: Record<string, string>;
  request_body: string;
  response_body: string;
  http_status: number;
  api_status: number;
  message: string;
  id_stasiun?: string;
  waktu?: string;
  username?: string;
  latency_ms: number;
  simulated: boolean;
  sim_reason?: string;
  issues?: ValidationIssue[];
}

export interface AQMSRecord {
  id: string;
  received_at: string;
  id_stasiun: string;
  waktu: string;
  payload: KlhkDataPayload;
  raw_json: string;
  is_duplicate: boolean;
  token_id?: string;
  client_ip: string;
  issues?: ValidationIssue[];
}

export interface StationSummary {
  id_stasiun: string;
  total_records: number;
  duplicates: number;
  last_seen: string;
  last_waktu: string;
  latest: KlhkDataPayload;
}

export interface TokenRecord {
  id: string;
  token: string;
  username: string;
  mode: 'static' | 'dynamic';
  status: 'active' | 'expired' | 'revoked';
  issued_at: string;
  expires_at: string;
  last_used?: string;
  hit_count: number;
}

export interface HourlyBucket {
  label: string;
  success: number;
  errors: number;
  auth: number;
  data: number;
}

export interface OverviewStats {
  total_requests: number;
  auth_requests: number;
  data_requests: number;
  success_count: number;
  error_count: number;
  success_rate: number;
  total_records: number;
  duplicate_count: number;
  active_stations: number;
  active_tokens: number;
  avg_latency_ms: number;
  traffic_buckets: HourlyBucket[];
  recent_logs: RequestLog[];
  stations: StationSummary[];
  settings: Settings;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}
