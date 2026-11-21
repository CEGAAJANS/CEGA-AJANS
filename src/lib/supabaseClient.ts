import { createClient } from '@supabase/supabase-js';

const ref = 'vgnwzczkskytuozuducz';
export const supabase = createClient(
  'https://' + ref + '.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnbnd6Y3prc2t5dHVvenVkdWN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyNDQ0MzgsImV4cCI6MjExMDgyMDQzOH0.oTa1ODNgDTfT2GBcZNgBR4Ep_d_N_BEQUq5RQws7QUo'
);
