// อ่านค่าตั้งค่าจาก environment ครั้งเดียว
export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT) || 4000,
    supabaseUrl: env.SUPABASE_URL || '',
    supabaseServiceKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
    lineChannelSecret: env.LINE_CHANNEL_SECRET || '',
    lineAccessToken: env.LINE_CHANNEL_ACCESS_TOKEN || '',
    lineDefaultProjectId: (env.LINE_DEFAULT_PROJECT_ID || 'default').trim() || 'default',
    lineDefaultChannelKey: (env.LINE_DEFAULT_CHANNEL_KEY || 'default').trim() || 'default',
    voicebotApiKey: env.VOICEBOT_API_KEY || '',
    frontendOrigins: (env.FRONTEND_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),
    llmApiUrl: env.LLM_API_URL || 'https://api.openai.com/v1/chat/completions',
    llmApiKey: env.LLM_API_KEY || '',
    llmModel: env.LLM_MODEL || 'gpt-4o-mini',
  };
}
