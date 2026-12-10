import { supabase } from './supabase.js';

export async function readCallHistory({ from, until, customerId, signal } = {}) {
  const rows = [];
  const pageSize = 250;
  for (let offset = 0; ; offset += pageSize) {
    signal?.throwIfAborted();
    let query = supabase.from('calls').select('*');
    if (from) query = query.gte('started_at', from);
    if (until) query = query.lt('started_at', until);
    if (customerId) query = query.eq('customer_id', customerId);
    query = query.order('started_at', { ascending: false }).order('id').range(offset, offset + pageSize - 1);
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}
