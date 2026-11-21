import { createClient } from '@supabase/supabase-js';

const ref = 'vgnwzcziskytsozuducy';
export const supabase = createClient(
  'https://' + ref + '.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnbnd6Y3ppc2t5dHNvenVkdWN5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3MzIxNzUzNjQsImV4cCI6MjA0Nzc1MTM2NH0.o7a10DNqOTf2GBcZNG8R4Ep_JLN_BEQUsjR5Qwe7QUs'
);
