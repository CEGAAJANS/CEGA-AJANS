import { createClient } from '@supabase/supabase-js';

const projectRef = 'vgnwzcziskytsozuducy';
export const supabase = createClient(
  'https://' + projectRef + '.supabase.co',
  'sb_publishable_uAE7Lu8hUmhJGtzYkrcYpw_7hOs7A0Y'
);
