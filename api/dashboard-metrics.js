import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    if (!url || !serviceKey) {
      throw new Error('Missing Supabase metrics configuration');
    }

    const supabase = createClient(url, serviceKey);
    // This public endpoint exposes aggregate data only.
    const { data, error } = await supabase
      .from('calls')
      .select('qualified, outcome, objection_type, duration_seconds');

    if (error) throw new Error(error.message);

    const total = data.length;
    const qualifiedCount = data.filter((row) => row.qualified === true).length;
    const bookedCount = data.filter((row) => row.outcome === 'booked').length;
    const durations = data
      .map((row) => row.duration_seconds)
      .filter((duration) => typeof duration === 'number' && duration > 0);
    const avgDuration = durations.length
      ? Math.round(durations.reduce((sum, duration) => sum + duration, 0) / durations.length)
      : null;

    const outcomeBreakdown = Object.create(null);
    const objectionBreakdown = Object.create(null);
    for (const row of data) {
      const outcome = row.outcome || 'unknown';
      outcomeBreakdown[outcome] = (outcomeBreakdown[outcome] || 0) + 1;
      if (row.objection_type) {
        objectionBreakdown[row.objection_type] = (objectionBreakdown[row.objection_type] || 0) + 1;
      }
    }

    res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=20');
    return res.status(200).json({
      total_calls: total,
      qualified_rate: total ? qualifiedCount / total : 0,
      booking_rate: total ? bookedCount / total : 0,
      avg_duration_seconds: avgDuration,
      outcome_breakdown: outcomeBreakdown,
      objection_breakdown: objectionBreakdown,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Dashboard metrics unavailable:', error.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'Live metrics are temporarily unavailable.' });
  }
}
