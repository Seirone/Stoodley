import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

/**
 * The typed Supabase client every query function takes. Each app creates its own client
 * (with its own storage adapter and env vars) and passes it in; core never reads env.
 */
export type StoodleyClient = SupabaseClient<Database>;
