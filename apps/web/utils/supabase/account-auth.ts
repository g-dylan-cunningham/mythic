import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseConfig } from './config';

// A fresh, non-persistent client for each setup/change attempt. No service-role
// key and no browser cookie session; only an email token or verified password.
export function createAccountAuthClient() {
  const {url,publishableKey}=getSupabaseConfig();
  return createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
