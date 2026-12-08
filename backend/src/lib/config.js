// อ่านค่าตั้งค่าจาก environment ครั้งเดียว
export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT) || 4000,
    supabaseUrl: env.SUPABASE_URL || '',
    supabaseServiceKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
    lineChannelSecret: env.LINE_CHANNEL_SECRET || '',
    lineAccessToken: env.LINE_CHANNEL_ACCESS_TOKEN || '',
    voicebotApiKey: env.VOICEBOT_API_KEY || '',
    frontendOrigins: (env.FRONTEND_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),
  };
}
