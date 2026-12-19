import { createClient } from '@supabase/supabase-js';
export const source='https://eqhmitxvysklellagjuv.supabase.co';
export const apiKey='sb_publishable_624OTdkbXnkJvujL5wERmQ_USfNt82m';
export const supabase=createClient(source,apiKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});
